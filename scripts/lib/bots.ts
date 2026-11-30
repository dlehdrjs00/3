/**
 * 무모델 좌석 봇 — 각 봇은 **자기 좌석 소켓이 받은 뷰만** 본다. [담당: 리플레이 작업자]
 *
 *  - PastBot 은 WsSeat<PastView> 하나만 가진다. 미래 뷰·서버 상태·엔진 함수에 접근하지 않는다.
 *  - FutureBot 은 WsSeat<FutureView> 하나만 가진다. 과거 지도·드러난 값·자원량을 알 길이 없다.
 *  - 명령은 view.actions 에 있는 항목을 골라 payload 그대로 보낸다.
 *    예외: draftPaper 는 UI 처럼 payload 를 만든다 — 클라이언트의 buildDraftPayload(draft.ts)를 그대로 쓰고,
 *    인용 증거 ID 는 미래 뷰(evidence)에서 key 로 찾는다.
 *  - '대본'(어느 경로·어느 문장·어느 칸)은 사람이 대화로 정하는 몫이라 routes.ts 에 고정한다.
 *    비밀에 따라 달라지는 선택(발판·레버·기둥·벽돌 면)은 각자 화면에 드러난 글자·기호로만 고른다.
 */
import type {
  ActionView,
  ArtifactId,
  FutureEvidenceView,
  FutureView,
  Meaning,
  PaperView,
  PastNodeView,
  PastView,
} from '@cage/game';
import {
  buildDraftPayload,
  emptyDraft,
  paperArtifacts,
  safeParse,
  type DraftState,
  type MeaningChoice,
} from '../../apps/client/src/screens/future/draft.ts';
import { ReplayError, type CommandOutcome, type WsSeat } from './wsSeat.ts';

type Match = Record<string, unknown> | ((payload: Record<string, unknown>) => boolean);

function matches(a: ActionView, m: Match | undefined): boolean {
  if (!m) return true;
  if (typeof m === 'function') return m(a.payload);
  return Object.entries(m).every(([k, v]) => a.payload[k] === v);
}

function describe(actions: ActionView[]): string {
  return actions.map((x) => `${x.type}${JSON.stringify(x.payload)}${x.enabled ? '' : '(×)'}`).join(', ');
}

/** 두 봇 공통: 자기 뷰의 actions 에서 골라 보내기 */
abstract class SeatBot<V extends PastView | FutureView> {
  constructor(readonly seat: WsSeat<V>) {}

  get v(): V {
    const view = this.seat.view;
    if (!view) throw new ReplayError(`${this.seat.seatId} 좌석에 아직 뷰가 없다`);
    return view;
  }

  find(type: string, m?: Match): ActionView | undefined {
    return this.v.actions.find((a) => a.type === type && matches(a, m));
  }

  /** 뷰의 허용 명령 목록에서 찾아 그대로 보낸다 — 반드시 enabled 이고 커밋되어야 한다 */
  async act(type: string, m?: Match): Promise<CommandOutcome<V>> {
    const a = this.find(type, m);
    if (!a) {
      throw new ReplayError(
        `${this.seat.seatId}: 행동 없음 ${type} ${typeof m === 'function' ? '(조건)' : JSON.stringify(m ?? {})} — 가능: ${describe(this.v.actions)}`,
      );
    }
    if (!a.enabled) throw new ReplayError(`${this.seat.seatId}: 비활성 행동 ${type} ${JSON.stringify(a.payload)} — ${a.reason ?? ''}`);
    const out = await this.seat.command(a.type, structuredClone(a.payload));
    if (out.receipt.status !== 'committed') {
      throw new ReplayError(
        `${this.seat.seatId}: ${a.type} ${JSON.stringify(a.payload)} 가 커밋되지 않았다 — ${out.receipt.status} ${out.receipt.error?.code ?? ''} ${out.receipt.error?.message ?? ''}`,
      );
    }
    return out;
  }

  /**
   * 목록에 있는 행동을 enabled 여부와 상관없이 눌러 본다(서버가 거절하는지 확인하는 용도).
   * 커밋되지 않아야 할 때 쓴다.
   */
  async press(type: string, m?: Match): Promise<{ action: ActionView; out: CommandOutcome<V> }> {
    const a = this.find(type, m);
    if (!a) throw new ReplayError(`${this.seat.seatId}: 행동 없음 ${type} — 가능: ${describe(this.v.actions)}`);
    const out = await this.seat.command(a.type, structuredClone(a.payload));
    return { action: a, out };
  }

  /** 다음 단계로 (gate 단계) */
  advance(): Promise<CommandOutcome<V>> {
    return this.act('advance');
  }
}

// ─────────────────────────────────────────────────────────────
// 과거 봇
// ─────────────────────────────────────────────────────────────

export class PastBot extends SeatBot<PastView> {
  node(id: string): PastNodeView {
    const n = this.v.map.nodes.find((x) => x.id === id);
    if (!n) throw new ReplayError(`과거 지도에 ${id} 칸이 없다`);
    return n;
  }

  /** 지도에서 시설 태그(접두어)로 칸 찾기 — 과거가 눈으로 보는 시설 설명 */
  nodeWith(tagPrefix: string, opts: { stand?: boolean } = {}): PastNodeView {
    const n = this.v.map.nodes.find(
      (x) => x.features.some((f) => f.tag === tagPrefix || f.tag.startsWith(`${tagPrefix}:`)) && (!opts.stand || x.stand !== null),
    );
    if (!n) throw new ReplayError(`과거 지도에 '${tagPrefix}' 시설이 있는 칸이 없다`);
    return n;
  }

  get position(): string {
    return this.v.map.position;
  }

  /** 지도 BFS — move 행동만으로 걷는다 */
  async walkTo(target: string): Promise<number> {
    const map = this.v.map;
    const start = map.position;
    if (start === target) return 0;
    const prev = new Map<string, string>();
    const seen = new Set([start]);
    const q = [start];
    while (q.length) {
      const cur = q.shift()!;
      if (cur === target) break;
      const node = map.nodes.find((n) => n.id === cur);
      for (const nb of node?.neighbors ?? []) {
        if (seen.has(nb)) continue;
        seen.add(nb);
        prev.set(nb, cur);
        q.push(nb);
      }
    }
    if (!seen.has(target)) throw new ReplayError(`길 없음: ${start} → ${target}`);
    const path: string[] = [];
    for (let c = target; c !== start; c = prev.get(c)!) path.unshift(c);
    for (const step of path) await this.act('move', { to: step });
    if (this.position !== target) throw new ReplayError(`이동 후 위치가 ${this.position} (목표 ${target})`);
    return path.length;
  }

  /** 기능 사용 — 뷰의 useFunction 항목에서 op/target 으로 고른다 */
  useFn(op: string, target?: string): Promise<CommandOutcome<PastView>> {
    return this.act('useFunction', (p) => p.op === op && (target === undefined ? p.target === undefined : p.target === target));
  }

  revealed(kind: 'mark' | 'latch' | 'pattern'): { symbol: string; valueLabel: string } {
    const r = this.v.revealed.find((x) => x.kind === kind);
    if (!r) throw new ReplayError(`과거 화면에 드러난 ${kind} 가 없다`);
    return { symbol: r.symbol, valueLabel: r.valueLabel };
  }

  /** 1장: 드러난 표식 기호와 같은 기호의 발판 칸 */
  platformForMark(): PastNodeView {
    const { symbol } = this.revealed('mark');
    const n = this.v.map.nodes.find((x) => x.features.some((f) => f.tag.startsWith('platform:') && f.symbol === symbol));
    if (!n) throw new ReplayError(`표식 ${symbol} 과 같은 발판이 지도에 없다`);
    return n;
  }

  /** 2장: 드러난 걸쇠 기호(Ⅰ·Ⅱ·Ⅲ)를 레버 번호로 읽는다 — 화면의 로마 숫자 읽기 */
  leverChoice(): string {
    const { symbol } = this.revealed('latch');
    const roman: Record<string, string> = { 'Ⅰ': '1', 'Ⅱ': '2', 'Ⅲ': '3' };
    const choice = roman[symbol];
    if (!choice) throw new ReplayError(`걸쇠 기호를 읽지 못했다: ${symbol}`);
    return choice;
  }

  /** 3장: 신호대 기둥 가운데 드러난 문양과 같은 기호의 방향 */
  postChoice(): string {
    const { symbol } = this.revealed('pattern');
    const here = this.node(this.position);
    const f = here.features.find((x) => x.tag.startsWith('signal_posts:') && x.symbol === symbol);
    if (!f) throw new ReplayError(`신호대에서 문양 ${symbol} 기둥을 찾지 못했다`);
    return f.tag.slice('signal_posts:'.length);
  }

  resource(id: string): number {
    return this.v.resources.find((r) => r.id === id)?.amount ?? 0;
  }

  handContents(artifactId: ArtifactId, kind: string): number {
    const a = this.v.hand.find((h) => h.id === artifactId);
    return a?.contents.find((c) => c.kind === kind)?.amount ?? 0;
  }
}

// ─────────────────────────────────────────────────────────────
// 미래 봇
// ─────────────────────────────────────────────────────────────

export interface PaperScript {
  /** 과거형 문장(빈 문자열 가능) */
  rawText: string;
  title: string;
  /** auto: 서버에 맡김(후보 1개면 자동 채택) · candidate: 파서 후보 중 functionId 로 고름 · tiles: 타일 조립 */
  choice: 'auto' | 'candidate' | 'tiles';
  tiles?: Meaning;
  /** candidate 일 때 고를 후보의 기능 */
  candidateFunction?: string;
  /** 인용할 증거 key (미래 뷰에서 ID 로 바꾼다) */
  citeKeys: string[];
  /** (단언용) 저장된 논문의 뜻이 이것이어야 한다 */
  expectMeaning?: Meaning;
}

export class FutureBot extends SeatBot<FutureView> {
  artifact(id: ArtifactId) {
    return this.v.museum.find((a) => a.id === id);
  }

  async investigate(artifactId: ArtifactId, partId: string): Promise<CommandOutcome<FutureView>> {
    return this.act('investigate', { artifactId, partId });
  }

  /** 뷰의 investigate 항목 중 그 유물의 모든 부위 */
  async investigateAll(artifactId: ArtifactId): Promise<number> {
    const list = this.v.actions.filter((a) => a.type === 'investigate' && a.payload.artifactId === artifactId);
    if (list.length === 0) throw new ReplayError(`조사할 수 있는 ${artifactId} 부위가 없다`);
    for (const a of list) await this.investigate(artifactId, String(a.payload.partId));
    return list.length;
  }

  /** 조사한(현존) 증거 가운데 key 가 같은 마지막 항목 */
  evidence(key: string): FutureEvidenceView | undefined {
    const found = this.v.evidence.filter((e) => e.present && e.key === key);
    return found[found.length - 1];
  }

  mustEvidence(key: string): FutureEvidenceView {
    const e = this.evidence(key);
    if (!e) throw new ReplayError(`미래가 조사한 증거 중 ${key} 가 없다 — 조사됨: ${this.v.evidence.map((x) => x.key || x.id).join(', ')}`);
    return e;
  }

  paper(id: string): PaperView {
    const p = this.v.papers.find((x) => x.id === id);
    if (!p) throw new ReplayError(`논문 ${id} 가 미래 뷰에 없다`);
    return p;
  }

  /** 화면에서 쓰듯 초안 상태를 만들고 클라이언트의 buildDraftPayload 로 payload 를 만든다 */
  buildDraft(script: PaperScript, paperId?: string): { state: DraftState; payload: ReturnType<typeof buildDraftPayload> } {
    const v = this.v;
    const target = paperArtifacts(v.museum)[0];
    if (!target) throw new ReplayError('논문을 쓸 유물이 전시실에 없다');
    const d = emptyDraft(target.id);
    if (paperId) d.paperId = paperId;
    d.rawText = script.rawText;
    d.title = script.title;
    const parse = safeParse(script.rawText, v.common.chapter.id, target.id);
    let choice: MeaningChoice = { kind: 'auto' };
    if (script.choice === 'tiles') {
      if (!script.tiles) throw new ReplayError('타일 대본에 뜻이 없다');
      choice = { kind: 'tiles' };
      d.tiles = { ...script.tiles };
    } else if (script.choice === 'candidate') {
      if (!parse.ok) throw new ReplayError('파서가 준비되지 않았다');
      const c = parse.result.candidates.find((x) => x.functionId === script.candidateFunction);
      if (!c) {
        throw new ReplayError(
          `문장 '${script.rawText}' 의 후보에 ${script.candidateFunction} 가 없다 — 후보: ${parse.result.candidates.map((x) => x.functionId).join(', ')}`,
        );
      }
      choice = { kind: 'candidate', meaning: { ...c.meaning } };
    }
    d.choice = choice;
    d.cited = script.citeKeys.map((k) => this.mustEvidence(k).id);
    const payload = buildDraftPayload(d, parse, v.evidence, v.papers);
    return { state: d, payload };
  }

  /** draftPaper 템플릿이 열려 있을 때 UI 처럼 payload 를 만들어 보낸다 → 논문 ID */
  async draft(script: PaperScript, paperId?: string): Promise<string> {
    const tpl = this.find('draftPaper');
    if (!tpl || !tpl.enabled) throw new ReplayError(`draftPaper 불가: ${tpl?.reason ?? '없음'}`);
    const { payload } = this.buildDraft(script, paperId);
    if (!payload) throw new ReplayError('draftPaper payload 를 만들지 못했다');
    const before = new Set(this.v.papers.map((p) => p.id));
    const out = await this.seat.command('draftPaper', payload);
    if (out.receipt.status !== 'committed') {
      throw new ReplayError(`draftPaper 거절: ${out.receipt.error?.code} ${out.receipt.error?.message}`);
    }
    if (paperId) return paperId;
    const created = this.v.papers.find((p) => !before.has(p.id));
    if (!created) throw new ReplayError('새 논문이 미래 뷰에 나타나지 않았다');
    return created.id;
  }

  async review(paperId: string): Promise<PaperView> {
    await this.act('reviewPaper', { paperId });
    return this.paper(paperId);
  }

  async submit(paperId: string): Promise<PaperView> {
    await this.act('submitPaper', { paperId });
    return this.paper(paperId);
  }
}
