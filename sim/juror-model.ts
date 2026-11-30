/**
 * E6 시뮬레이션 · 배심원의 "창 읽기" 모형 (소유: 시뮬레이션 작업자)
 *
 * 배심원이 보는 것: 두 장(각 연속 3줄)의 줄 번호·화자·선서 여부·종류·원문, 공개된 첫 발언자.
 * 답변 연결키(answersSeq)·질문 id·자동 여부·턴 번호는 보지 못한다.
 *
 *  - naive      : 장마다 '응/아니'를 그 장 안 "바로 앞" 상대 질문의 답으로 읽는다(FIFO를 모름).
 *  - fifo-aware : FIFO·턴 규칙을 알고, 보이지 않는 앞부분을 "가능한 모든 세계"로 펼쳐(아래 DP)
 *                 모든 세계에서 같은 질문에 연결되는 답만 확정한다. 하나라도 갈리면 그 답은 쓰지 않는다.
 *
 * 가능 세계 DP (건전한 과대 근사: 실제 엔진이 만들 수 있는 원문은 반드시 한 세계로 남는다)
 *  상태 = (턴 번호, 그 턴의 줄 수, 그 턴이 침묵으로 시작했나, A·B 대기열(가린 질문 = 0, 보이는 질문 = seq),
 *          A·B 질문 수, 보이는 답의 연결). 줄 하나마다 "같은 턴의 둘째 줄" 또는 "다음 턴의 첫 줄"로 펼친다.
 *  규칙: 턴 첫 줄은 밀린 질문이 있으면 답, 없고 강제 질문 턴이면 질문, 침묵은 턴의 유일한 줄(자동),
 *        답은 대기열 맨 앞, 질문은 1인 5회·상대 대기열 ≤ 상대 남은 미래 턴. 연타 토큰 수는 세지 않는다(과대 근사).
 */
import { MAX_QUESTIONS, TURN_COUNT } from '../packages/devils-edit/src/config';
import { futureTurnsOf, other, speakerOf } from '../packages/devils-edit/src/engine/rules';
import type { FactLit, LineKind, Role, Verdict } from '../packages/devils-edit/src/types';
import { deduce, issueVerdicts, literalOf, type CaseSemantics } from './knowledge';

/** 배심원(또는 배심원을 흉내 내는 배역 봇)이 보는 줄 */
export interface SeenLine {
  seq: number;
  speaker: Role;
  kind: LineKind;
  text: string;
}

export type JurorModel = 'naive' | 'fifo';

/* ───────────── naive ───────────── */

/** 장 하나 안에서: 답 seq → 바로 앞 상대 질문 seq (없으면 null) */
export function naiveLinks(card: readonly SeenLine[]): Map<number, number | null> {
  const lines = [...card].sort((a, b) => a.seq - b.seq);
  const out = new Map<number, number | null>();
  lines.forEach((l, i) => {
    if (l.kind !== 'answer') return;
    let found: number | null = null;
    for (let j = i - 1; j >= 0; j--) {
      const q = lines[j]!;
      if (q.kind === 'question' && q.speaker === other(l.speaker)) {
        found = q.seq;
        break;
      }
    }
    out.set(l.seq, found);
  });
  return out;
}

/* ───────────── fifo-aware (가능 세계 DP) ───────────── */

interface World {
  /** 마지막 줄이 속한 턴 (시작 전 -1) */
  t: number;
  /** 그 턴의 줄 수 (1 또는 2, 시작 전 0) */
  n: number;
  /** 그 턴 첫 줄이 침묵(자동) */
  sil: boolean;
  /** A가 받은 미응답 질문 (0 = 보이지 않는 질문, 그 외 = 보이는 질문 seq) */
  qa: number[];
  qb: number[];
  aa: number;
  ab: number;
  /** 보이는 답 seq → 연결된 질문 (0 = 보이지 않는 질문) */
  links: [number, number][];
}

const ALL_KINDS: readonly LineKind[] = ['answer', 'question', 'free', 'silence'];

function worldKey(w: World): string {
  return `${w.t}|${w.n}|${w.sil ? 1 : 0}|${w.qa.join(',')}|${w.qb.join(',')}|${w.aa}|${w.ab}|${w.links.map((x) => `${x[0]}>${x[1]}`).join(';')}`;
}

function tryLine(w: World, t: number, isStart: boolean, line: SeenLine | null, fs: Role, out: Map<string, World>): void {
  const sp = speakerOf(t, fs);
  if (line && line.speaker !== sp) return;
  const opp = other(sp);
  const myQ = sp === 'A' ? w.qa : w.qb;
  const oppQ = sp === 'A' ? w.qb : w.qa;
  const asked = sp === 'A' ? w.aa : w.ab;
  const oppFuture = futureTurnsOf(opp, t, fs, TURN_COUNT);
  const kinds = line ? [line.kind] : ALL_KINDS;
  for (const kind of kinds) {
    if (isStart) {
      if (myQ.length > 0 && kind !== 'answer') continue;
      if (myQ.length === 0 && asked === 0 && oppFuture >= 1 && kind !== 'question') continue;
    } else if (kind === 'silence') {
      continue; // 침묵은 자동 확정 전용 = 그 턴의 유일한 줄
    }
    let nMy = myQ;
    let nOpp = oppQ;
    let nAsked = asked;
    let links = w.links;
    let sil = isStart ? false : w.sil;
    if (kind === 'answer') {
      if (myQ.length === 0) continue;
      const front = myQ[0]!;
      nMy = myQ.slice(1);
      if (line) links = [...links, [line.seq, front]];
    } else if (kind === 'question') {
      if (asked >= MAX_QUESTIONS) continue;
      if (oppQ.length + 1 > oppFuture) continue;
      nOpp = [...oppQ, line ? line.seq : 0];
      nAsked = asked + 1;
    } else if (kind === 'silence') {
      sil = true;
    }
    const nw: World = {
      t,
      n: isStart ? 1 : 2,
      sil,
      qa: sp === 'A' ? nMy : nOpp,
      qb: sp === 'A' ? nOpp : nMy,
      aa: sp === 'A' ? nAsked : w.aa,
      ab: sp === 'B' ? nAsked : w.ab,
      links,
    };
    out.set(worldKey(nw), nw);
  }
}

function step(worlds: Map<string, World>, line: SeenLine | null, fs: Role): Map<string, World> {
  const out = new Map<string, World>();
  for (const w of worlds.values()) {
    if (w.t >= 0 && w.n === 1 && !w.sil) tryLine(w, w.t, false, line, fs, out);
    if (w.t + 1 < TURN_COUNT) tryLine(w, w.t + 1, true, line, fs, out);
  }
  return out;
}

const START: World = { t: -1, n: 0, sil: false, qa: [], qb: [], aa: 0, ab: 0, links: [] };
/** 보이지 않는 앞부분 k줄 뒤의 세계 (첫 발언자별 메모) */
const PREFIX: Record<Role, Map<string, World>[]> = { A: [], B: [] };

function prefixWorlds(fs: Role, k: number): Map<string, World> {
  const memo = PREFIX[fs];
  if (memo.length === 0) memo.push(new Map([[worldKey(START), START]]));
  while (memo.length <= k) memo.push(step(memo[memo.length - 1]!, null, fs));
  return memo[k]!;
}

export interface FifoReading {
  /** 답 seq → 연결된 보이는 질문 seq / 'hidden'(보이지 않는 질문) / 'uncertain'(세계마다 다름) */
  links: Map<number, number | 'hidden' | 'uncertain'>;
  /** 끝까지 남은 가능 세계 수 (0이면 모형·엔진 중 하나가 규칙과 어긋남) */
  worlds: number;
}

const FIFO_MEMO = new Map<string, FifoReading>();

/** 보이는 줄 전체(두 장의 합집합)로 FIFO 연결을 확정 가능한 만큼 추론한다 */
export function fifoLinks(seen: readonly SeenLine[], fs: Role): FifoReading {
  const bySeq = new Map<number, SeenLine>();
  for (const l of seen) bySeq.set(l.seq, l);
  const lines = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  const links = new Map<number, number | 'hidden' | 'uncertain'>();
  if (lines.length === 0) return { links, worlds: 1 };
  const key = `${fs}#${lines.map((l) => `${l.seq}:${l.speaker}:${l.kind}`).join('/')}`;
  const hit = FIFO_MEMO.get(key);
  if (hit) return { links: new Map(hit.links), worlds: hit.worlds };

  let worlds = prefixWorlds(fs, lines[0]!.seq - 1);
  const last = lines[lines.length - 1]!.seq;
  for (let seq = lines[0]!.seq; seq <= last && worlds.size > 0; seq++) {
    worlds = step(worlds, bySeq.get(seq) ?? null, fs);
  }
  const seenLinks = new Map<number, Set<number>>();
  for (const w of worlds.values()) {
    for (const [a, q] of w.links) {
      let set = seenLinks.get(a);
      if (!set) seenLinks.set(a, (set = new Set()));
      set.add(q);
    }
  }
  for (const l of lines) {
    if (l.kind !== 'answer') continue;
    const set = seenLinks.get(l.seq);
    if (!set || set.size !== 1) links.set(l.seq, 'uncertain');
    else {
      const q = [...set][0]!;
      links.set(l.seq, q === 0 ? 'hidden' : q);
    }
  }
  const res: FifoReading = { links, worlds: worlds.size };
  if (FIFO_MEMO.size > 20_000) FIFO_MEMO.clear();
  FIFO_MEMO.set(key, { links: new Map(links), worlds: worlds.size });
  return res;
}

/* ───────────── 두 장 읽기 → 판정 ───────────── */

export interface CardReading {
  verdicts: { A: Verdict; B: Verdict };
  /** 답과 질문을 이어 얻은 리터럴 */
  literals: FactLit[];
  /** fifo 모형의 가능 세계 수 (naive는 -1) */
  worlds: number;
}

function linkLiteral(sem: CaseSemantics, q: SeenLine | undefined, a: SeenLine): FactLit | null {
  if (!q || q.kind !== 'question') return null;
  const meaning = sem.byText.get(q.text);
  return meaning ? literalOf(meaning, a.text) : null;
}

/** 장 여러 개(보통 두 장)를 한 모형으로 읽는다 */
export function readCards(sem: CaseSemantics, cards: readonly (readonly SeenLine[])[], fs: Role, model: JurorModel): CardReading {
  const literals: FactLit[] = [];
  let worlds = -1;
  if (model === 'naive') {
    for (const card of cards) {
      const bySeq = new Map(card.map((l) => [l.seq, l]));
      for (const [a, q] of naiveLinks(card)) {
        if (q === null) continue;
        const lit = linkLiteral(sem, bySeq.get(q), bySeq.get(a)!);
        if (lit) literals.push(lit);
      }
    }
  } else {
    const union = cards.flat();
    const bySeq = new Map(union.map((l) => [l.seq, l]));
    const r = fifoLinks(union, fs);
    worlds = r.worlds;
    for (const [a, q] of r.links) {
      if (typeof q !== 'number') continue;
      const lit = linkLiteral(sem, bySeq.get(q), bySeq.get(a)!);
      if (lit) literals.push(lit);
    }
  }
  return { verdicts: issueVerdicts(sem, deduce(sem, literals)), literals, worlds };
}
