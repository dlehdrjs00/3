/**
 * 두 좌석(과거·미래)을 실제 WebSocket 으로 붙여 한 방을 굴리는 무모델 봇.
 *
 * 규칙
 *  - 행동은 각 좌석이 **자기 소켓으로 받은 view.actions**(서버 listActions 투영)에서만 고른다. payload 를 지어내지 않는다.
 *  - 예외: draftPaper 는 UI 가 payload 를 만든다(DESIGN §12) — 템플릿 행동을 채우되,
 *    증거 ID 는 미래 뷰(FutureView.evidence)에서 key 로 찾는다(미래가 볼 수 있는 것만).
 *  - 일부러 규칙 위반을 시험할 때만 send()/expectReject() 로 원시 명령을 보낸다.
 *  - 커밋된 명령 뒤에는 상대 좌석이 같은 버전의 방송 뷰를 받을 때까지 기다린다(결정론적 진행).
 *  - 엔진·서버 내부 상태(secrets 등)를 들여다보지 않는다. 판단은 오직 각 좌석 뷰로 한다.
 */
import { expect } from 'vitest';
import type { ActionView, FutureView, Meaning, PastView, Role } from '@cage/game';
import { startServer, type RunningServer } from '../../apps/server/src/server.ts';
import { WsSeat, uid, type CmdOutcome } from './wsSeat.ts';

export type View = PastView | FutureView;

type Match = Record<string, unknown> | ((payload: Record<string, unknown>, a: ActionView) => boolean);

function matches(a: ActionView, m: Match | undefined): boolean {
  if (!m) return true;
  if (typeof m === 'function') return m(a.payload, a);
  return Object.entries(m).every(([k, v]) => a.payload[k] === v);
}

export async function bootServer(): Promise<RunningServer> {
  return startServer({ port: 0, host: '127.0.0.1', dbPath: ':memory:', quiet: true });
}

export interface SentLog {
  role: Role;
  type: string;
  payload: Record<string, unknown>;
  status: string;
  code?: string;
  version: number;
}

export class Duo {
  /** 역할별로 지금까지 붙었던 모든 소켓(재접속 포함) — 누출 검사 때 전부 본다 */
  readonly sockets: Record<Role, WsSeat<View>[]>;
  readonly log: SentLog[] = [];

  private constructor(
    public past: WsSeat<View>,
    public future: WsSeat<View>,
    public readonly roomId: string,
    public readonly roomCode: string,
  ) {
    this.sockets = { past: [past], future: [future] };
  }

  /** 과거 소켓이 방을 만들고 과거로 앉는다 → 미래 소켓이 방 코드로 미래에 앉는다 */
  static async start(server: RunningServer, opts: { practice?: boolean } = {}): Promise<Duo> {
    const past = await WsSeat.open<View>(server.wsUrl);
    const future = await WsSeat.open<View>(server.wsUrl);
    const room = await past.create(opts.practice ? { practice: true } : {});
    const pj = await past.join(room.roomCode, 'past');
    const fj = await future.join(room.roomCode, 'future');
    expect(pj.roomId).toBe(room.roomId);
    expect(fj.roomId).toBe(room.roomId);
    expect(pj.seatId).toBe('past');
    expect(fj.seatId).toBe('future');
    expect(pj.reconnectKey).not.toBe(fj.reconnectKey);
    return new Duo(past, future, room.roomId, room.roomCode);
  }

  seat(role: Role): WsSeat<View> {
    return role === 'past' ? this.past : this.future;
  }
  other(role: Role): WsSeat<View> {
    return role === 'past' ? this.future : this.past;
  }

  pv(): PastView {
    const v = this.past.view as PastView;
    expect(v.role).toBe('past');
    return v;
  }
  fv(): FutureView {
    const v = this.future.view as FutureView;
    expect(v.role).toBe('future');
    return v;
  }
  view(role: Role): View {
    return role === 'past' ? this.pv() : this.fv();
  }
  phase(role: Role = 'past'): string {
    return this.view(role).common.chapter.phase;
  }
  chapter(role: Role = 'past'): string {
    return this.view(role).common.chapter.id;
  }
  version(): number {
    return this.past.version;
  }
  rawOf(role: Role): string[] {
    return this.sockets[role].flatMap((s) => s.raw);
  }
  rawCount(role: Role): number {
    return this.sockets[role].reduce((n, s) => n + s.raw.length, 0);
  }

  actions(role: Role): ActionView[] {
    return this.view(role).actions;
  }
  find(role: Role, type: string, m?: Match): ActionView | undefined {
    return this.actions(role).find((a) => a.type === type && matches(a, m));
  }
  findAll(role: Role, type: string, m?: Match): ActionView[] {
    return this.actions(role).filter((a) => a.type === type && matches(a, m));
  }
  describeActions(role: Role): string {
    return this.actions(role)
      .map((x) => `${x.type}${JSON.stringify(x.payload)}${x.enabled ? '' : `(x:${x.reason ?? ''})`}`)
      .join(', ');
  }

  /** 원시 전송. 커밋되면 상대 좌석이 같은 버전 뷰를 받을 때까지 기다린다 */
  async send(
    role: Role,
    type: string,
    payload: Record<string, unknown> = {},
    opts: { commandId?: string; expectedVersion?: number } = {},
  ): Promise<CmdOutcome<View>> {
    const out = await this.seat(role).cmd(type, payload, opts);
    const entry: SentLog = { role, type, payload, status: out.receipt.status, version: out.version };
    if (out.receipt.error) entry.code = out.receipt.error.code;
    this.log.push(entry);
    if (out.receipt.status === 'committed' && !out.receipt.duplicate) {
      await this.other(role).waitVersion(out.version);
      expect(this.other(role).version).toBe(out.version);
    }
    return out;
  }

  /** 받은 view.actions 에서 찾아 그대로 보낸다 — 반드시 enabled, 반드시 커밋 */
  async act(role: Role, type: string, m?: Match): Promise<CmdOutcome<View>> {
    const a = this.find(role, type, m);
    if (!a) {
      throw new Error(`행동 없음: ${role} ${type} ${typeof m === 'function' ? '(fn)' : JSON.stringify(m)} — 가능: ${this.describeActions(role)}`);
    }
    if (!a.enabled) throw new Error(`비활성 행동: ${role} ${type} ${JSON.stringify(a.payload)} — ${a.reason}`);
    const before = this.seat(role).version;
    const out = await this.send(role, a.type, structuredClone(a.payload));
    if (out.receipt.status !== 'committed') {
      throw new Error(`행동 실패: ${role} ${a.type} ${JSON.stringify(a.payload)} → ${out.receipt.status} ${out.receipt.error?.code} ${out.receipt.error?.message}`);
    }
    expect(out.version).toBe(before + 1);
    return out;
  }

  /** 거부를 기대: 영수증 rejected + 코드 + 버전 불변(상대 좌석에 방송 없음). 메시지를 돌려준다 */
  async expectReject(role: Role, type: string, payload: Record<string, unknown>, code: string): Promise<string> {
    const before = this.version();
    const otherRaw = this.other(role).raw.length;
    const out = await this.send(role, type, payload);
    expect(out.receipt.status, `${role} ${type} ${JSON.stringify(payload)} → ${out.receipt.error?.message}`).toBe('rejected');
    expect(out.receipt.error?.code, `${type} ${JSON.stringify(payload)} → ${out.receipt.error?.message}`).toBe(code);
    expect(out.version).toBe(before);
    // 상대 좌석이 새 뷰를 받지 않았는지: 핑 왕복으로 순서를 맞춘 뒤 확인
    await this.other(role).ping();
    const fresh = this.other(role).messages.slice(otherRaw).filter((m) => m.t === 'view');
    expect(fresh.length, '거부된 명령은 상대에게 뷰를 발행하지 않는다').toBe(0);
    return out.receipt.error?.message ?? '';
  }

  /** 행동 목록에 있지만 비활성인지 확인하고 이유를 돌려준다 */
  disabledReason(role: Role, type: string, m?: Match): string {
    const a = this.find(role, type, m);
    if (!a) throw new Error(`행동 없음: ${type} — 가능: ${this.describeActions(role)}`);
    expect(a.enabled, `${type} ${JSON.stringify(a.payload)} 는 비활성이어야 한다`).toBe(false);
    return a.reason ?? '';
  }

  // ── 과거 ────────────────────────────────────────────────

  /** 과거 지도에서 BFS 로 길을 찾아 move 행동만으로 걸어간다 */
  async walkTo(target: string): Promise<void> {
    const map = this.pv().map;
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
    for (const step of path) await this.act('past', 'move', { to: step });
    expect(this.pv().map.position).toBe(target);
  }

  async useFn(op: string, target?: string): Promise<CmdOutcome<View>> {
    return this.act('past', 'useFunction', target === undefined ? { op } : { op, target });
  }

  /** 과거 뷰의 그릇 내용물 양 */
  contents(kind: string): number {
    const pv = this.pv();
    const fnArt = pv.grant?.artifactId;
    const art = pv.hand.find((h) => (fnArt ? h.id === fnArt : true));
    return art?.contents.find((c) => c.kind === kind)?.amount ?? 0;
  }
  resource(id: string): number | undefined {
    return this.pv().resources.find((r) => r.id === id)?.amount;
  }
  revealed(kind: 'mark' | 'latch' | 'pattern') {
    return this.pv().revealed.find((r) => r.kind === kind);
  }
  node(id: string) {
    const n = this.pv().map.nodes.find((x) => x.id === id);
    if (!n) throw new Error(`칸 없음: ${id}`);
    return n;
  }

  // ── 미래 ────────────────────────────────────────────────

  async investigate(artifactId: string, partId: string): Promise<CmdOutcome<View>> {
    return this.act('future', 'investigate', { artifactId, partId });
  }

  /** 출토된 유물의 모든 부위를 조사(미래 행동 목록에 있는 것만) */
  async investigateAll(artifactId: string): Promise<void> {
    const list = this.findAll('future', 'investigate', { artifactId });
    expect(list.length, `${artifactId} 조사 행동이 있어야 한다`).toBeGreaterThan(0);
    for (const a of list) await this.investigate(artifactId, String(a.payload.partId));
  }

  /** 미래 뷰에서 key 로 조사한(현존) 증거 ID 찾기 — 같은 key 가 여럿이면 가장 최근 것 */
  evidenceIds(keys: string[]): string[] {
    const ev = this.fv().evidence.filter((e) => e.present);
    return keys.map((k) => {
      const found = ev.filter((e) => e.key === k);
      if (found.length === 0) throw new Error(`조사한 증거 중 ${k} 없음 — 보이는 것: ${ev.map((e) => e.key).join(', ')}`);
      return found[found.length - 1]!.id;
    });
  }

  paper(paperId: string) {
    const p = this.fv().papers.find((x) => x.id === paperId);
    if (!p) throw new Error(`미래 뷰에 논문 없음: ${paperId}`);
    return p;
  }

  /**
   * draftPaper 템플릿을 채워 보낸다. 새 논문 ID 를 돌려준다.
   * ids 를 주면 keys 대신 그 증거 ID 목록을 그대로 인용한다(중복 인용 시험용).
   */
  async draft(opts: {
    rawText?: string;
    title?: string;
    meaning?: Meaning | null;
    meaningSource?: 'tiles' | 'candidate';
    keys?: string[];
    ids?: string[];
    paperId?: string;
  }): Promise<string> {
    const tpl = this.find('future', 'draftPaper');
    if (!tpl || !tpl.enabled) throw new Error(`draftPaper 불가: ${tpl?.reason}`);
    const before = new Set(this.fv().papers.map((p) => p.id));
    const payload: Record<string, unknown> = {
      ...structuredClone(tpl.payload),
      rawText: opts.rawText ?? '',
      title: opts.title ?? '',
      meaning: opts.meaning ?? null,
      citedEvidenceIds: opts.ids ?? this.evidenceIds(opts.keys ?? []),
    };
    if (opts.meaning) payload.meaningSource = opts.meaningSource ?? 'tiles';
    if (opts.paperId) payload.paperId = opts.paperId;
    const out = await this.send('future', 'draftPaper', payload);
    if (out.receipt.status !== 'committed') {
      throw new Error(`draftPaper 실패: ${out.receipt.error?.code} ${out.receipt.error?.message}`);
    }
    if (opts.paperId) return opts.paperId;
    const added = this.fv().papers.filter((p) => !before.has(p.id));
    expect(added.length).toBe(1);
    return added[0]!.id;
  }

  async review(paperId: string) {
    await this.act('future', 'reviewPaper', { paperId });
    return this.paper(paperId);
  }
  async submit(paperId: string) {
    await this.act('future', 'submitPaper', { paperId });
  }
  /** 심사 → 승인 확인 → 제출 → 시험 시작 확인 */
  async reviewAndSubmit(paperId: string) {
    const p = await this.review(paperId);
    if (p.review?.verdict !== 'approved') {
      throw new Error(`심사 기각: ${JSON.stringify(p.review?.reasons)} / missing ${JSON.stringify(p.review?.missing)}`);
    }
    await this.submit(paperId);
    expect(this.phase('past')).toBe('trial');
    expect(this.phase('future')).toBe('trial');
    return this.paper(paperId);
  }

  // ── 연결 ────────────────────────────────────────────────

  /** 그 좌석 소켓을 끊고 새 소켓으로 서버 발급 재접속 키를 써서 복귀한다 */
  async reconnect(role: Role, server: RunningServer) {
    const old = this.seat(role);
    const ticket = old.ticket!;
    await old.close();
    const fresh = await WsSeat.open<View>(server.wsUrl);
    const r = await fresh.resume(ticket);
    this.sockets[role].push(fresh);
    if (role === 'past') this.past = fresh;
    else this.future = fresh;
    return r;
  }

  async close() {
    for (const list of Object.values(this.sockets)) for (const s of list) await s.close();
  }
}

export { uid };
