/**
 * 끝난 판 서버 전용 보관(GameState.archive) — 엔진 단위 검사
 *
 *  - 3판 후 보관 3개: 각 판의 원문(앞뒤 공백 포함)·자동 확정·봉인·배심표·1차/변경 사과표 최종값이 그대로 남는다.
 *  - 사과표 변경(reviseApology)은 같은 판의 보관본에도 반영된다('ended'의 마지막 판 포함).
 *  - 기권·미완료 판도 보관된다. 재경기(rematch) 후에도 지워지지 않고 match 번호로 구분된다. 상한 ARCHIVE_MAX.
 *  - 순수성: 입력 상태(깊은 동결)를 바꾸지 않는다. 보관본은 현재 판과 참조를 공유하지 않는다.
 *  - 흐름·판정·뷰 불변: 매 단계 보관을 지운 상태로 같은 명령을 돌려도 보관 외 상태·모든 좌석의 뷰·내보내기가 같다.
 *  - 누출 없음: 모든 좌석의 viewFor·exportFor에 'archive'·변형 id·이전 판 원문 고유 문구가 없다.
 */
import { describe, expect, it } from 'vitest';
import { TURN_COUNT } from '../src/config';
import { DEFAULT_CASE_ORDER, getCase } from '../src/content/index';
import { ARCHIVE_MAX, archiveCurrentRound } from '../src/engine/archive';
import { applyCommand, seatOfRole, tick } from '../src/engine/index';
import { futureTurnsOf, other, speakerOf, validStarts } from '../src/engine/rules';
import type { Apology, GameOptions, GameState, LineInput, RoundState } from '../src/types';
import { exportFor, viewFor } from '../src/views/index';
import { deepFreeze, makeLobby, T0 } from './helpers/engine-fixtures';

/** 판마다 다른 고유 문구(이전 판 원문이 뷰에 새는지 찾는 표지) */
const TAGS = ['일판고유', '이판고유', '삼판고유', '사판고유'];
/** 앞뒤 공백을 포함한 자유 줄 — 보관본에 그대로 남아야 한다 */
const EDGE_TEXT = ' 앞뒤 공백 ';

type Post = (s: GameState) => GameState;
const keep: Post = (s) => s;
/** 보관을 지운 상태(보관 기능이 없을 때와 같은 입력) */
const strip: Post = (s) => {
  const c = structuredClone(s);
  delete c.archive;
  return c;
};

/** 보관을 뺀 나머지 상태 (흐름 비교용) */
function withoutArchive(s: GameState): Omit<GameState, 'archive'> {
  const c = structuredClone(s);
  delete c.archive;
  return c;
}

interface Driver {
  s: GameState;
  /** 각 단계 뒤 모든 좌석의 뷰·내보내기 JSON (흐름 비교·누출 검사용) */
  snaps: { label: string; round: number; seat: string; view: string; exp: string }[];
  /** 판마다 다음 사건으로 넘어가기 직전의 판 상태(사과표 변경 후 최종본) */
  finals: RoundState[];
}

function makeDriver(post: Post, options: GameOptions = {}): Driver & {
  cmd: (seat: string, type: string, payload: unknown, now: number) => void;
  tickTo: (now: number) => void;
} {
  const d: Driver = { s: makeLobby(3, options, 'archive-seed'), snaps: [], finals: [] };
  const snap = (label: string, now: number) => {
    for (const p of d.s.players) {
      d.snaps.push({
        label,
        round: d.s.roundIndex,
        seat: p.seatId,
        view: JSON.stringify(viewFor(d.s, p.seatId, now)),
        exp: JSON.stringify(exportFor(d.s, p.seatId, now)),
      });
    }
  };
  return Object.assign(d, {
    cmd(seat: string, type: string, payload: unknown, now: number) {
      const r = applyCommand(d.s, seat, type, payload, now);
      if (!r.ok) throw new Error(`${type} 실패: ${r.code}`);
      d.s = post(r.state);
      snap(`${type}@${now}`, now);
    },
    tickTo(now: number) {
      const n = tick(d.s, now);
      if (n) d.s = post(n);
      snap(`tick@${now}`, now);
    },
  });
}

/** 규칙을 지키는 묶음: 밀린 답 → 강제 질문(중립) → 턴 4는 연타(자유 2줄) → 턴 5는 미제출(자동 확정) → 턴 6은 앞뒤 공백 줄 */
function linesFor(s: GameState, tag: string): LineInput[] | null {
  const r = s.round!;
  const d = r.debate!;
  const t = d.turnIndex;
  const sp = speakerOf(t, d.firstSpeaker);
  if (t === 5) return null;
  const mustAnswer = d.queues[sp].length > 0;
  const forced = !mustAnswer && d.questionsAsked[sp] === 0 && futureTurnsOf(other(sp), t, d.firstSpeaker) >= 1;
  if (t === 4 && d.tokens[sp] > 0 && !forced) {
    return [mustAnswer ? { kind: 'answer' } : { kind: 'free', text: `${tag}연타가` }, { kind: 'free', text: `${tag}연타나` }];
  }
  if (mustAnswer) return [{ kind: 'answer' }];
  if (forced) return [{ kind: 'question', questionId: getCase(r.caseId).neutralQuestion[sp] }];
  if (t === 6) return [{ kind: 'free', text: EDGE_TEXT }];
  return [{ kind: 'free', text: `${tag}${t}` }];
}

const APOLOGY_FIRST: Apology[] = ['A', 'B', 'both'];
const APOLOGY_REVISED: Apology[] = ['hold', 'A', 'B'];

/** 브리핑 시각 at에서 시작해 공개·사과표 변경까지 한 판을 진행 */
function playRound(d: ReturnType<typeof makeDriver>, k: number, at: number): void {
  const tag = TAGS[k]!;
  let s = d.s;
  d.cmd(seatOfRole(s, 'A'), 'ready', { ready: true }, at + 1_000);
  d.cmd(seatOfRole(d.s, 'B'), 'ready', { ready: true }, at + 1_000);
  for (let t = 0; t < TURN_COUNT; t++) {
    s = d.s;
    const deb = s.round!.debate!;
    const open = deb.startedAt + deb.turnIndex * deb.turnMs;
    const lines = linesFor(s, tag);
    const sp = speakerOf(deb.turnIndex, deb.firstSpeaker);
    if (lines) d.cmd(seatOfRole(s, sp), 'submitTurn', { turnIndex: deb.turnIndex, lines }, open + 2_000 + t * 100);
    d.tickTo(open + deb.turnMs);
  }
  s = d.s;
  expect(s.round!.stage).toBe('cut');
  const starts = validStarts(s.round!.debate!.lines);
  const cutAt = s.round!.cut!.startedAt;
  d.cmd(seatOfRole(s, 'A'), 'sealCut', { start: starts[0]! }, cutAt + 1_000);
  d.cmd(seatOfRole(d.s, 'B'), 'sealCut', { start: starts[starts.length - 1]! }, cutAt + 2_000);
  expect(d.s.round!.stage).toBe('jury');
  const juror = d.s.round!.jurors[0]!;
  const juryAt = d.s.round!.jury!.startedAt;
  d.cmd(juror, 'submitBallot', { issueA: 'true', issueB: 'hold', apology: APOLOGY_FIRST[k % 3]! }, juryAt + 1_500);
  expect(d.s.round!.stage).toBe('reveal');
  d.cmd(juror, 'reviseApology', { apology: APOLOGY_REVISED[k % 3]! }, juryAt + 2_500);
  d.finals.push(structuredClone(d.s.round!));
}

/** 3인 3판(세 사건) → 'ended' 후 마지막 판 사과표를 한 번 더 바꾼다 */
function playMatch(post: Post) {
  const d = makeDriver(post);
  d.cmd('s0', 'start', {}, T0 + 100);
  let at = T0 + 100;
  for (let k = 0; k < 3; k++) {
    playRound(d, k, at);
    at = d.s.round!.reveal!.at + 10_000;
    d.cmd('s0', 'nextRound', {}, at);
  }
  expect(d.s.phase).toBe('ended');
  const juror = d.s.round!.jurors[0]!;
  d.cmd(juror, 'reviseApology', { apology: 'both' }, at + 1_000);
  d.finals[2] = structuredClone(d.s.round!);
  return d;
}

describe('엔진: 끝난 판 서버 전용 보관(archive)', () => {
  const run = playMatch(keep);
  const s = run.s;

  it('3판 후 보관 3개 — 경기 번호·판 번호·사건 순서·공개 시각', () => {
    expect(s.archive).toHaveLength(3);
    expect(s.archive!.map((e) => e.match)).toEqual([0, 0, 0]);
    expect(s.archive!.map((e) => e.round.index)).toEqual([0, 1, 2]);
    expect(s.archive!.map((e) => e.round.caseId)).toEqual(DEFAULT_CASE_ORDER);
    for (const e of s.archive!) {
      expect(e.round.stage).toBe('reveal');
      expect(e.closedAt).toBe(e.round.reveal!.at);
    }
  });

  it('각 판 보관본 = 그 판의 최종 상태(원문·자동 확정·봉인·배심표·사과표 최종값) — 마지막 판의 ended 후 변경 포함', () => {
    for (let k = 0; k < 3; k++) {
      const a = s.archive![k]!.round;
      expect(a).toEqual(run.finals[k]);
      const lines = a.debate!.lines;
      expect(lines.some((l) => l.text === EDGE_TEXT)).toBe(true); // 앞뒤 공백 보존
      expect(lines.some((l) => l.text.startsWith(TAGS[k]!))).toBe(true);
      expect(lines.some((l) => l.auto)).toBe(true); // 턴 5 자동 확정
      expect(a.debate!.turns.some((t) => t.burst)).toBe(true); // 턴 4 연타
      expect(typeof a.cut!.sealed.A).toBe('number');
      expect(typeof a.cut!.sealed.B).toBe('number');
      const juror = a.jurors[0]!;
      expect(a.jury!.ballots[juror]).toMatchObject({ issueA: 'true', issueB: 'hold', apology: APOLOGY_FIRST[k % 3] });
      expect(a.reveal!.apologyFirst[juror]).toBe(APOLOGY_FIRST[k % 3]);
      expect(a.reveal!.apologyRevised[juror]).toBe(k === 2 ? 'both' : APOLOGY_REVISED[k % 3]);
      expect(a.variantId).toBe(run.finals[k]!.variantId);
    }
  });

  it('보관본은 현재 판과 참조를 공유하지 않는다(깊은 복사)', () => {
    const last = s.archive![2]!.round;
    expect(last).toEqual(s.round);
    expect(last).not.toBe(s.round);
    expect(last.debate).not.toBe(s.round!.debate);
    expect(last.debate!.lines).not.toBe(s.round!.debate!.lines);
    expect(last.reveal!.apologyRevised).not.toBe(s.round!.reveal!.apologyRevised);
  });

  it('순수성: 깊게 동결한 입력으로 사과표 변경·재경기를 해도 입력은 그대로', () => {
    const frozen = deepFreeze(structuredClone(s));
    const before = JSON.stringify(frozen);
    const juror = frozen.round!.jurors[0]!;
    const r1 = applyCommand(frozen, juror, 'reviseApology', { apology: 'A' }, frozen.archive![2]!.closedAt + 99_000);
    expect(r1.ok).toBe(true);
    const r2 = applyCommand(frozen, 's0', 'rematch', {}, frozen.archive![2]!.closedAt + 99_000);
    expect(r2.ok).toBe(true);
    expect(JSON.stringify(frozen)).toBe(before);
    if (r1.ok) expect(r1.state.archive![2]!.round.reveal!.apologyRevised[juror]).toBe('A');
    expect(frozen.archive![2]!.round.reveal!.apologyRevised[juror]).toBe('both');
  });

  it('재경기 후에도 보관 유지, 새 경기의 판은 match 1로 추가된다', () => {
    let g = s;
    const at = g.archive![2]!.closedAt + 60_000;
    const r = applyCommand(g, 's0', 'rematch', {}, at);
    if (!r.ok) throw new Error(r.code);
    g = r.state;
    expect(g.phase).toBe('lobby');
    expect(g.history).toEqual([]);
    expect(g.archive).toHaveLength(3);
    expect(g.archive).toEqual(s.archive);
    // 새 경기 첫 판: 기권으로 바로 미완료 공개 → 보관 추가(미완료 판도 보관)
    const st = applyCommand(g, 's0', 'start', {}, at + 1_000);
    if (!st.ok) throw new Error(st.code);
    g = st.state;
    const a = seatOfRole(g, 'A');
    const ff = applyCommand(g, a, 'forfeit', {}, at + 2_000);
    if (!ff.ok) throw new Error(ff.code);
    g = ff.state;
    expect(g.archive).toHaveLength(4);
    const e = g.archive![3]!;
    expect(e.match).toBe(1);
    expect(e.round.index).toBe(0);
    expect(e.round.status).toBe('incomplete');
    expect(e.round.incompleteReason).toBe('forfeit');
    expect(e.round.forfeitedBy).toBe('A');
    expect(e.closedAt).toBe(at + 2_000);
    // 경기 0의 판 0과 경기 1의 판 0은 따로 남는다
    expect(g.archive![0]!.match).toBe(0);
    expect(g.archive![0]!.round.index).toBe(0);
  });

  it(`상한 ${ARCHIVE_MAX}판: 넘으면 가장 오래된 판부터 버린다, 같은 판 다시 쓰기는 개수를 늘리지 않는다`, () => {
    const g = structuredClone(s);
    const proto = g.archive![0]!;
    g.archive = Array.from({ length: ARCHIVE_MAX }, (_, i) => ({
      match: 100 + i,
      round: structuredClone(proto.round),
      closedAt: i,
    }));
    archiveCurrentRound(g, 123);
    expect(g.archive).toHaveLength(ARCHIVE_MAX);
    expect(g.archive![0]!.match).toBe(101);
    expect(g.archive![ARCHIVE_MAX - 1]!.match).toBe(g.match);
    expect(g.archive![ARCHIVE_MAX - 1]!.closedAt).toBe(123);
    archiveCurrentRound(g, 999); // 같은 판(match, index) → 다시 쓰기, closedAt 유지
    expect(g.archive).toHaveLength(ARCHIVE_MAX);
    expect(g.archive![ARCHIVE_MAX - 1]!.closedAt).toBe(123);
  });

  it('보관 없는 예전 상태(선택 필드 없음)에서도 그대로 동작하고, 공개 때 보관이 생긴다', () => {
    const noArc = playMatch(strip);
    expect(noArc.s.archive).toBeUndefined(); // strip이 매 단계 지움
    const g = structuredClone(run.finals[0]!);
    const st: GameState = { ...withoutArchive(s), round: g, phase: 'round' } as GameState;
    archiveCurrentRound(st, 5);
    expect(st.archive).toHaveLength(1);
  });

  it('흐름·판정·뷰 불변: 매 단계 보관을 지운 실행과 보관 외 상태·모든 좌석 뷰·내보내기가 같다', () => {
    const other = playMatch(strip);
    expect(withoutArchive(other.s)).toEqual(withoutArchive(s));
    expect(other.snaps.length).toBe(run.snaps.length);
    for (let i = 0; i < run.snaps.length; i++) {
      expect(other.snaps[i]!.view).toBe(run.snaps[i]!.view);
      expect(other.snaps[i]!.exp).toBe(run.snaps[i]!.exp);
    }
  });

  it('누출 없음: 모든 단계·모든 좌석의 viewFor·exportFor에 archive·변형 id·이전 판 고유 문구가 없다', () => {
    const variantIds = s.archive!.map((e) => e.round.variantId);
    for (const snap of run.snaps) {
      for (const json of [snap.view, snap.exp]) {
        expect(json).not.toContain('archive');
        expect(json).not.toContain('variantId');
        expect(json).not.toContain('closedAt');
        for (const v of variantIds) expect(json).not.toContain(`"${v}"`);
        // 이전 판(현재 판 번호보다 작은 판)의 고유 문구는 어떤 좌석에도 없다
        for (let k = 0; k < Math.max(0, snap.round); k++) expect(json).not.toContain(TAGS[k]!);
      }
    }
    // 3판 끝(ended) 기준 최종 검사: 판 1·2의 원문은 어느 좌석 뷰·내보내기에도 없다
    for (const p of s.players) {
      const v = JSON.stringify(viewFor(s, p.seatId, s.archive![2]!.closedAt + 1));
      const x = JSON.stringify(exportFor(s, p.seatId, s.archive![2]!.closedAt + 1));
      for (const json of [v, x]) {
        expect(json).not.toContain(TAGS[0]!);
        expect(json).not.toContain(TAGS[1]!);
        expect(json).not.toContain('archive');
      }
    }
  });
});
