/**
 * 무모델 리플레이 봇 — listActions 가 내놓은 명령만 골라 보낸다(직접 payload 를 지어내지 않는다).
 * 예외: draftPaper 는 템플릿 payload 를 채운다(DESIGN §12 — UI 가 payload 를 만든다).
 * 증거 ID 는 미래 뷰(FutureView.evidence)에서 key 로 찾는다 — 미래 플레이어가 보는 것만 쓴다.
 */
import { expect } from 'vitest';
import {
  applyCommand,
  createInitialState,
  listActions,
  projectView,
  type ActionView,
  type ApplyResult,
  type ArtifactId,
  type FutureView,
  type GameCommand,
  type GameState,
  type Meaning,
  type PastView,
  type Role,
  type RuleErrorCode,
  type ViewMeta,
} from '../../src/index.ts';

export function meta(role: Role, version = 0): ViewMeta {
  return { roomId: 'room-test', roomCode: 'TEST', version, seatId: role, presence: {} };
}

export interface LoggedCommand {
  role: Role;
  cmd: { type: string; payload: Record<string, unknown> };
}

type Match = Record<string, unknown> | ((payload: Record<string, unknown>, a: ActionView) => boolean);

function matches(a: ActionView, m: Match | undefined): boolean {
  if (!m) return true;
  if (typeof m === 'function') return m(a.payload, a);
  return Object.entries(m).every(([k, v]) => a.payload[k] === v);
}

export class Bot {
  state: GameState;
  log: LoggedCommand[] = [];

  constructor(
    public seed: number,
    practice = false,
  ) {
    this.state = createInitialState({ seed, practice });
  }

  past(): PastView {
    return projectView(this.state, 'past', meta('past')) as PastView;
  }
  future(): FutureView {
    return projectView(this.state, 'future', meta('future')) as FutureView;
  }
  actions(role: Role): ActionView[] {
    return listActions(this.state, role);
  }

  /** 원시 전송: 성공하면 상태 갱신 */
  send(role: Role, type: string, payload: Record<string, unknown> = {}): ApplyResult {
    const cmd = { type, payload };
    const r = applyCommand(this.state, role, cmd as GameCommand);
    if (r.ok) {
      expect(r.state.tick).toBe(this.state.tick + 1);
      this.state = r.state;
      this.log.push({ role, cmd: structuredClone(cmd) });
    }
    return r;
  }

  /** 실패를 기대: 코드 확인 + 상태 불변 */
  expectFail(role: Role, type: string, payload: Record<string, unknown>, code: RuleErrorCode): string {
    const before = JSON.stringify(this.state);
    const r = applyCommand(this.state, role, { type, payload } as GameCommand);
    if (r.ok) throw new Error(`성공하면 안 되는 명령이 성공했다: ${role} ${type} ${JSON.stringify(payload)}`);
    expect(r.code, `${type} ${JSON.stringify(payload)} → ${r.message}`).toBe(code);
    expect(JSON.stringify(this.state)).toBe(before);
    return r.message;
  }

  find(role: Role, type: string, m?: Match): ActionView | undefined {
    return this.actions(role).find((a) => a.type === type && matches(a, m));
  }

  /** listActions 에서 찾아 그대로 보낸다. 반드시 enabled 여야 한다. */
  act(role: Role, type: string, m?: Match): ApplyResult & { ok: true } {
    const a = this.find(role, type, m);
    if (!a) {
      const avail = this.actions(role)
        .map((x) => `${x.type}${JSON.stringify(x.payload)}${x.enabled ? '' : '(x)'}`)
        .join(', ');
      throw new Error(`행동 없음: ${role} ${type} ${typeof m === 'function' ? '(fn)' : JSON.stringify(m)} — 가능: ${avail}`);
    }
    if (!a.enabled) throw new Error(`비활성 행동: ${role} ${type} ${JSON.stringify(a.payload)} — ${a.reason}`);
    const r = this.send(role, a.type, structuredClone(a.payload));
    if (!r.ok) throw new Error(`행동 실패: ${role} ${a.type} ${JSON.stringify(a.payload)} → ${r.code} ${r.message}`);
    return r;
  }

  /** listActions 에 있지만 비활성인지 확인하고 이유를 돌려준다 */
  disabledReason(role: Role, type: string, m?: Match): string {
    const a = this.find(role, type, m);
    if (!a) throw new Error(`행동 없음: ${type}`);
    expect(a.enabled, `${type} ${JSON.stringify(a.payload)} 는 비활성이어야 한다`).toBe(false);
    return a.reason ?? '';
  }

  /** 과거 지도에서 BFS 로 길을 찾아 move 행동만으로 걸어간다 */
  walkTo(target: string): void {
    const map = this.past().map;
    const start = map.position;
    if (start === target) return;
    const prev = new Map<string, string>();
    const q = [start];
    const seen = new Set([start]);
    while (q.length) {
      const cur = q.shift()!;
      if (cur === target) break;
      const node = map.nodes.find((n) => n.id === cur)!;
      for (const nb of node.neighbors) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        prev.set(nb, cur);
        q.push(nb);
      }
    }
    if (!seen.has(target)) throw new Error(`길 없음: ${start} → ${target}`);
    const path: string[] = [];
    for (let c = target; c !== start; c = prev.get(c)!) path.unshift(c);
    for (const step of path) this.act('past', 'move', { to: step });
    expect(this.state.chapter.world.position).toBe(target);
  }

  /** 출토된 유물의 모든 부위를 조사 */
  investigateAll(artifactId: ArtifactId): void {
    const list = this.actions('future').filter((a) => a.type === 'investigate' && a.payload.artifactId === artifactId);
    expect(list.length).toBeGreaterThan(0);
    for (const a of list) this.act('future', 'investigate', { artifactId, partId: a.payload.partId });
  }

  /** 미래 뷰에서 key 로 조사한(현존) 증거 ID 찾기 */
  evidenceIds(keys: string[]): string[] {
    const ev = this.future().evidence.filter((e) => e.present);
    return keys.map((k) => {
      const found = ev.filter((e) => e.key === k);
      if (found.length === 0) throw new Error(`조사한 증거 중 ${k} 없음`);
      return found[found.length - 1]!.id;
    });
  }

  /** draftPaper 템플릿을 채워 보낸다. 새 논문 ID 를 돌려준다 */
  draft(opts: { rawText?: string; title?: string; meaning?: Meaning | null; keys: string[]; paperId?: string }): string {
    const tpl = this.find('future', 'draftPaper');
    if (!tpl || !tpl.enabled) throw new Error(`draftPaper 불가: ${tpl?.reason}`);
    const payload: Record<string, unknown> = {
      ...structuredClone(tpl.payload),
      rawText: opts.rawText ?? '',
      title: opts.title ?? '',
      meaning: opts.meaning ?? null,
      citedEvidenceIds: this.evidenceIds(opts.keys),
    };
    if (opts.meaning) payload.meaningSource = 'tiles';
    if (opts.paperId) payload.paperId = opts.paperId;
    const r = this.send('future', 'draftPaper', payload);
    if (!r.ok) throw new Error(`draftPaper 실패: ${r.code} ${r.message}`);
    const papers = this.state.chapter.papers;
    return opts.paperId ?? papers[papers.length - 1]!.id;
  }

  review(paperId: string): void {
    this.act('future', 'reviewPaper', { paperId });
  }
  submit(paperId: string): void {
    this.act('future', 'submitPaper', { paperId });
  }
  /** 심사 → 승인 확인 → 제출 */
  reviewAndSubmit(paperId: string): void {
    this.review(paperId);
    const p = this.state.chapter.papers.find((x) => x.id === paperId)!;
    if (p.review?.verdict !== 'approved') {
      throw new Error(`심사 기각: ${JSON.stringify(p.review?.reasons)} / missing ${JSON.stringify(p.review?.missing)}`);
    }
    this.submit(paperId);
    expect(this.state.phase).toBe('trial');
  }

  useFn(op: string, target?: string): void {
    this.act('past', 'useFunction', target === undefined ? { op } : { op, target });
  }
}

/** 원하는 비밀 조합이 나오는 시드를 결정론적으로 찾는다 */
export function seedWhere(pred: (s: GameState['secrets']) => boolean, from = 1): number {
  for (let seed = from; seed < from + 5000; seed++) {
    if (pred(createInitialState({ seed, practice: false }).secrets)) return seed;
  }
  throw new Error('조건에 맞는 시드 없음');
}

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}
