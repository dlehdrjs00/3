/**
 * 규칙 적합성 검토 — 흐름·역할 배정·교대·사건 순환·브리핑 공개 범위·튜토리얼·배심원 대기 화면
 * 기준: docs/original-brief.md '첫 1분과 사건 카드', '공방 규칙'(첫 발언자 교대), SPEC 1~2절
 */
import { describe, expect, it } from 'vitest';
import { BRIEFING_MS, TURN_COUNT, TURN_MS, TUTORIAL_EXTRA_MS } from '../../packages/devils-edit/src/config';
import { DEFAULT_CASE_ORDER, getCase } from '../../packages/devils-edit/src/content/index';
import { roleOf, seatOfRole } from '../../packages/devils-edit/src/engine/index';
import { assignRoles } from '../../packages/devils-edit/src/engine/setup';
import { firstSpeakerForRound } from '../../packages/devils-edit/src/engine/rules';
import type { GameOptions, GameState, MyRole, Player, Role, SeatId } from '../../packages/devils-edit/src/types';
import { T0, makeLobby, ok, play, politeDebate, politeLine, startGame, tk, toDebate, viewOf } from './rules-helpers';

function players(n: number): Player[] {
  return Array.from({ length: n }, (_, i) => ({
    seatId: `p${i}`,
    nickname: `p${i}`,
    joinedAt: i,
    connected: true,
    disconnectedAt: null,
  }));
}

function roleMap(ps: Player[], r: number): Record<SeatId, MyRole> {
  const a = assignRoles(ps, r);
  const m: Record<SeatId, MyRole> = {};
  for (const p of ps) m[p.seatId] = p.seatId === a.A ? 'A' : p.seatId === a.B ? 'B' : 'juror';
  return m;
}

/** 판 하나를 끝까지(정상 진행) 돌리고 공개 단계 상태를 돌려준다 */
function playRound(s: GameState): GameState {
  let x = toDebate(s, s.round!.briefing.startedAt + 1);
  x = politeDebate(x);
  const c = x.round!.cut!;
  x = ok(x, seatOfRole(x, 'A'), 'sealCut', { start: 1 }, c.startedAt + 1);
  x = ok(x, seatOfRole(x, 'B'), 'sealCut', { start: 2 }, c.startedAt + 2);
  for (const j of x.round!.jurors) {
    if (x.round!.stage !== 'jury') break;
    x = ok(x, j, 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'hold' }, x.round!.jury!.startedAt + 1);
  }
  expect(x.round!.stage).toBe('reveal');
  return x;
}

describe('흐름: 방 → 역할 배정 → 브리핑 → 공방 → 발췌 → 비밀 배심 → 공개 → 다음 사건', () => {
  it('3인 기본 설정으로 3판을 돌면 단계가 브리프 순서대로 지나가고, 사건 3개가 한 번씩 나온다', () => {
    let s = startGame(3, {}, 'flow-seed');
    const seen: string[] = [];
    const stages: string[] = [];
    for (let r = 0; r < 3; r++) {
      expect(s.phase).toBe('round');
      expect(s.round!.stage).toBe('briefing');
      stages.push('briefing');
      seen.push(s.round!.caseId);
      let x = toDebate(s, s.round!.briefing.startedAt + 1);
      stages.push(x.round!.stage);
      x = politeDebate(x);
      stages.push(x.round!.stage);
      const c = x.round!.cut!;
      x = ok(x, seatOfRole(x, 'A'), 'sealCut', { start: 1 }, c.startedAt + 1);
      x = ok(x, seatOfRole(x, 'B'), 'sealCut', { start: 4 }, c.startedAt + 2);
      stages.push(x.round!.stage);
      x = ok(x, x.round!.jurors[0]!, 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'both' }, x.round!.jury!.startedAt + 1);
      stages.push(x.round!.stage);
      s = ok(x, 's0', 'nextRound', {}, x.round!.reveal!.at + 1);
    }
    expect(s.phase).toBe('ended');
    expect(seen).toEqual(['wallet-dishes', 'group-project', 'band-room']);
    expect(seen.map((id) => getCase(id).title)).toEqual(['지갑과 설거지', '단체 과제 파일', '합주실 예약']);
    expect(stages.slice(0, 5)).toEqual(['briefing', 'debate', 'cut', 'jury', 'reveal']);
    expect(DEFAULT_CASE_ORDER).toEqual(['wallet-dishes', 'group-project', 'band-room']);
  });

  it('라운드 수를 6으로 늘리면 사건이 순환한다(3사건 순환)', () => {
    let s = ok(makeLobbyWithRounds(4, 6), 's0', 'start', {}, T0 + 10);
    const ids: string[] = [];
    for (let r = 0; r < 6; r++) {
      ids.push(s.round!.caseId);
      const x = playRound(s);
      s = ok(x, 's0', 'nextRound', {}, x.round!.reveal!.at + 1);
    }
    expect(ids).toEqual(['wallet-dishes', 'group-project', 'band-room', 'wallet-dishes', 'group-project', 'band-room']);
    expect(s.phase).toBe('ended');
  });
});

function makeLobbyWithRounds(n: number, rounds: number, options: GameOptions = {}): GameState {
  return ok(makeLobby(n, options, 'cycle-seed'), 's0', 'setRounds', { rounds }, T0 + 5);
}

describe('역할 배정·교대 (N = 3~8)', () => {
  for (let n = 3; n <= 8; n++) {
    it(`N=${n}: 배역 2명·배심원 ${n - 2}명, 다음 판에서 이번 판 배역 두 사람의 역할이 실제로 바뀐다`, () => {
      const ps = players(n);
      for (let r = 0; r < 8; r++) {
        const a = assignRoles(ps, r);
        expect(a.A).not.toBe(a.B);
        expect(a.jurors.length).toBe(n - 2);
        expect(new Set([a.A, a.B, ...a.jurors]).size).toBe(n);
        const now = roleMap(ps, r);
        const next = roleMap(ps, r + 1);
        for (const seat of [a.A, a.B]) expect(next[seat], `N=${n} r${r}→r${r + 1} ${seat}`).not.toBe(now[seat]);
        const b = assignRoles(ps, r + 1);
        expect(`${b.A}/${b.B}`).not.toBe(`${a.A}/${a.B}`);
      }
    });
  }

  it('N=3~6: 기본 3판 안에 모든 사람이 적어도 한 번 배역을 맡는다', () => {
    for (let n = 3; n <= 6; n++) {
      const ps = players(n);
      const roled = new Set<string>();
      for (let r = 0; r < 3; r++) {
        const a = assignRoles(ps, r);
        roled.add(a.A);
        roled.add(a.B);
      }
      expect(roled.size, `N=${n}`).toBe(n);
    }
  });

  it('[확인] 접속자 우선 배정: N=3에서 다음 판 후보가 끊겨 있으면 직전 판과 같은 A·B가 다시 배정된다(SPEC 1.1 결정)', () => {
    const ps = players(3);
    const r0 = assignRoles(ps, 0);
    ps[2]!.connected = false;
    const r1 = assignRoles(ps, 1);
    expect([r1.A, r1.B]).toEqual([r0.A, r0.B]);
  });

  it('엔진 경로(nextRound)에서도 판마다 배역 짝이 바뀌고, 첫 발언하는 사람도 매판 바뀐다 (N=3)', () => {
    // 통합 책임자 결정(SPEC 1.1): 첫 발언 "배역"은 판마다 교대하고, 그 배역은 첫 발언 횟수가 적은 사람에게 준다.
    let s = startGame(3, { caseOrder: ['wallet-dishes'] }, 'rot');
    const pairs: string[] = [];
    const firsts: string[] = [];
    for (let r = 0; r < 3; r++) {
      pairs.push(`${s.round!.roles.A}/${s.round!.roles.B}`);
      firsts.push(s.round!.roles[s.round!.firstSpeaker]);
      const x = playRound(s);
      s = ok(x, 's0', 'nextRound', {}, x.round!.reveal!.at + 1);
    }
    expect(pairs).toEqual(['s0/s1', 's0/s2', 's1/s2']);
    expect(new Set(firsts).size).toBe(3);
  });
});

describe('첫 발언자: 판마다 교대', () => {
  it('배역 기준으로는 짝수 판 A, 홀수 판 B가 먼저 말한다 (엔진 상태와 일치)', () => {
    let s = ok(makeLobbyWithRounds(4, 4, { caseOrder: ['wallet-dishes'] }), 's0', 'start', {}, T0 + 10);
    for (let r = 0; r < 4; r++) {
      expect(s.round!.firstSpeaker).toBe(r % 2 === 0 ? 'A' : 'B');
      const x = toDebate(s, s.round!.briefing.startedAt + 1);
      expect(x.round!.debate!.firstSpeaker).toBe(firstSpeakerForRound(r));
      const y = playRound(s);
      s = ok(y, 's0', 'nextRound', {}, y.round!.reveal!.at + 1);
    }
  });

  it('N=3: 같은 사람이 연속 두 판 첫 발언자가 되지 않는다 (사람 기준 교대, 판 기록 반영)', () => {
    const ps = players(3);
    const history: { roles: { A: SeatId; B: SeatId }; firstSpeaker: Role }[] = [];
    const firsts: SeatId[] = [];
    for (let r = 0; r < 3; r++) {
      const roles = assignRoles(ps, r, history);
      const fs = firstSpeakerForRound(r);
      firsts.push(roles[fs]);
      history.push({ roles: { A: roles.A, B: roles.B }, firstSpeaker: fs });
    }
    for (let r = 0; r < 2; r++) expect(firsts[r + 1], `r${r}→r${r + 1}`).not.toBe(firsts[r]);
  });

  it('N=4: 같은 두 사람이 다시 맞붙는 판(r0·r2)에서는 첫 발언하는 사람이 바뀐다 (판 기록 반영)', () => {
    const ps = players(4);
    const r0 = assignRoles(ps, 0);
    const r1 = assignRoles(ps, 1, [{ roles: { A: r0.A, B: r0.B }, firstSpeaker: firstSpeakerForRound(0) }]);
    const r2 = assignRoles(ps, 2, [
      { roles: { A: r0.A, B: r0.B }, firstSpeaker: firstSpeakerForRound(0) },
      { roles: { A: r1.A, B: r1.B }, firstSpeaker: firstSpeakerForRound(1) },
    ]);
    expect(new Set([r0.A, r0.B])).toEqual(new Set([r2.A, r2.B]));
    // 같은 짝이 다시 만나면 첫 발언자(사람)는 바뀌어야 한다
    expect(r2[firstSpeakerForRound(2)]).not.toBe(r0[firstSpeakerForRound(0)]);
  });
});

describe('브리핑: 공개 상황 + 쟁점 두 개만 모두에게, 사실표는 두 배역만', () => {
  const s = startGame(5, { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } }, 'brief');
  const card = getCase('wallet-dishes');

  it('배심원 뷰: 상황·쟁점·역할 배정만 있고 사실표·질문 카드는 없다(문장 단위로 확인)', () => {
    for (const j of s.round!.jurors) {
      const v = viewOf(s, j);
      expect(v.round!.myRole).toBe('juror');
      expect(v.round!.secret).toBeNull();
      expect(v.round!.situation).toBe(card.situation);
      expect(v.round!.issues).toEqual({ A: card.issues.A.text, B: card.issues.B.text });
      const json = JSON.stringify(v);
      for (const f of card.facts) {
        expect(json).not.toContain(f.trueText);
        expect(json).not.toContain(f.falseText);
      }
      for (const q of card.questions) expect(json).not.toContain(q.text);
      expect(json).not.toContain('wd-v');
    }
  });

  it('배역 뷰: 서버가 고른 비공개 사실표(8개, 변형 값에 맞는 문장)와 내 질문 4개·상대 질문 4개', () => {
    for (const role of ['A', 'B'] as Role[]) {
      const v = viewOf(s, seatOfRole(s, role));
      const sec = v.round!.secret!;
      expect(sec.facts).toHaveLength(8);
      const truth = card.variants.find((x) => x.id === 'wd-v1')!.values;
      for (const f of sec.facts) {
        const def = card.facts.find((x) => x.id === f.id)!;
        expect(f.value).toBe(truth[f.id]);
        expect(f.text).toBe(truth[f.id] ? def.trueText : def.falseText);
      }
      expect(sec.myQuestions.map((q) => q.id).sort()).toEqual(card.questions.filter((q) => q.askedBy === role).map((q) => q.id).sort());
      expect(sec.opponentQuestions).toHaveLength(4);
      expect(JSON.stringify(v)).not.toContain('wd-v1');
    }
  });

  it('첫 판만 튜토리얼(브리핑 연장), 둘째 판부터는 아님', () => {
    expect(s.round!.briefing.tutorial).toBe(true);
    expect(s.round!.briefing.deadline - s.round!.briefing.startedAt).toBe(BRIEFING_MS + TUTORIAL_EXTRA_MS);
    const y = playRound(s);
    const s2 = ok(y, 's0', 'nextRound', {}, y.round!.reveal!.at + 1);
    expect(s2.round!.briefing.tutorial).toBe(false);
    expect(s2.round!.briefing.deadline - s2.round!.briefing.startedAt).toBe(BRIEFING_MS);
  });
});

describe('배심원 대기 화면: 공방·발췌 중에는 시계/개수만', () => {
  it('공방 중 배심원 뷰의 debate는 시각 필드만, 줄·대기열·자원 없음', () => {
    let s = toDebate(startGame(4), T0 + 1_000);
    s = play(s, politeLine(s));
    s = play(s, politeLine(s));
    const j = s.round!.jurors[0]!;
    const v = viewOf(s, j);
    expect(Object.keys(v.round!.debate!).sort()).toEqual(['endsAt', 'kind', 'startedAt', 'turnMs']);
    expect(v.round!.debate).toMatchObject({ kind: 'juror', turnMs: TURN_MS });
    const d = v.round!.debate as { startedAt: number; endsAt: number };
    expect(d.endsAt - d.startedAt).toBe(TURN_COUNT * TURN_MS);
    const json = JSON.stringify(v);
    for (const l of s.round!.debate!.lines) if (l.kind !== 'silence') expect(json).not.toContain(l.text);
  });

  it('발췌 중 배심원 뷰는 봉인 개수만 (어느 창인지 없음)', () => {
    let s = toDebate(startGame(4), T0 + 1_000);
    s = politeDebate(s);
    s = ok(s, seatOfRole(s, 'A'), 'sealCut', { start: 5 }, s.round!.cut!.startedAt + 1);
    const v = viewOf(s, s.round!.jurors[0]!);
    expect(v.round!.cut).toEqual({ kind: 'juror', deadline: s.round!.cut!.deadline, graceUsed: false, sealedCount: 1 });
    expect(roleOf(s, s.round!.jurors[0]!)).toBe('juror');
  });

  it('[결함] 공개 전 배심원 뷰에 판의 순위 제외 사유(unrankedReason: 수동 줄 없음)가 실려 간다', () => {
    // B가 판 내내 아무것도 내지 않으면 공방 종료 시 'no-manual-line'이 기록된다.
    let s = toDebate(startGame(3), T0 + 1_000);
    for (let t = 0; t < TURN_COUNT; t++) {
      const sp = s.round!.debate!.turnIndex % 2 === 0 ? 'A' : 'B';
      s = play(s, sp === 'A' ? politeLine(s) : null);
    }
    expect(s.round!.unrankedReason).toBe('no-manual-line');
    const v = viewOf(s, s.round!.jurors[0]!);
    // 배심원은 두 장만 보고 판단해야 한다: 공방 중 한 배역이 무반응이었다는 사실은 공개 전 정보가 아니다
    expect(v.round!.unrankedReason).toBeNull();
  });
});

describe('브리핑 → 공방 자동 시작', () => {
  it('아무도 준비하지 않아도 브리핑 마감에 공방이 시작된다(첫 턴 = 마감 + 3초)', () => {
    const s = startGame(3);
    const dl = s.round!.briefing.deadline;
    const x = tk(s, dl);
    expect(x.round!.stage).toBe('debate');
    expect(x.round!.debate!.startedAt).toBe(dl + 3_000);
  });
});
