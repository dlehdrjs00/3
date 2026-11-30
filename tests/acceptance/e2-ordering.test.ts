/**
 * E2 · 연속 3줄 도배, 마감 직전 중복, 턴 뒤집힌 패킷, 3번째 연타 사용 후 추가 시도 (브리프 인수 표 E2)
 *
 * 합격 기준: 서버가 화자와 줄 순서를 고정. 중복 무효, 토큰 음수 없음. 모든 합법 창에 두 화자가 포함.
 * 엔진 수준 검사 + room-core 수준 검사(RoomManager + 실제 devilsEditAdapter + ':memory:' + 가짜 시계).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { TURN_COUNT } from '../../packages/devils-edit/src/config';
import { seatOfRole } from '../../packages/devils-edit/src/engine/index';
import { isValidWindow, scheduleOf, speakerOf } from '../../packages/devils-edit/src/engine/rules';
import { mulberry32 } from '../../packages/devils-edit/src/rng';
import type { GameState, GameView, Role, RoleCutView, RoleDebateView } from '../../packages/devils-edit/src/types';
import { emptyDraft, evaluateDraft } from '../../apps/client/src/lib/composer';
import {
  T0,
  closeTurn,
  legalBundle,
  okCmd,
  play,
  rejCmd,
  speakerNow,
  startGame,
  submit,
  timeoutRest,
  toDebate,
  turnOpen,
  view,
} from './helpers/engine';
import { Table } from './helpers/room';

const NICKS = ['민지', '준호', '배심원'];
const WD = { caseOrder: ['wallet-dishes'] };
const QID = (sp: Role) => (sp === 'A' ? 'wd-q4' : 'wd-q8');

function debate(seed = 'e2'): GameState {
  return toDebate(startGame(NICKS, WD, seed), T0 + 1_000);
}

/** 공방 줄 목록에 대한 구조 검사: seq 1..n 연속, 턴 일정의 화자, 연속 3줄 독점 없음 */
function assertStructure(s: GameState): void {
  const d = s.round!.debate!;
  const sched = scheduleOf(d.firstSpeaker);
  d.lines.forEach((l, i) => {
    expect(l.seq).toBe(i + 1);
    expect(l.speaker).toBe(sched[l.turn]);
  });
  for (let i = 2; i < d.lines.length; i++) {
    const trio = new Set([d.lines[i - 2]!.speaker, d.lines[i - 1]!.speaker, d.lines[i]!.speaker]);
    expect(trio.size, `seq ${i - 1}~${i + 1}`).toBe(2);
  }
  expect(d.tokens.A).toBeGreaterThanOrEqual(0);
  expect(d.tokens.B).toBeGreaterThanOrEqual(0);
}

const popcount = (m: number) => m.toString(2).split('').filter((c) => c === '1').length;

describe('E2 · 연속 3줄 도배 시도 (엔진)', () => {
  it('한 묶음 3줄은 bad-line-count, 0줄도 거절 — 한 턴 최대 2줄', () => {
    const s = debate();
    const A = seatOfRole(s, 'A');
    const at = turnOpen(s) + 10;
    const q = { kind: 'question', questionId: 'wd-q1' };
    const f = { kind: 'free', text: '도배' };
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [q, f, f] }, at)).toBe('bad-line-count');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [] }, at)).toBe('bad-line-count');
  });

  it('연타 직후 상대 차례에 다시 내면 not-your-turn, 상대가 침묵해도 서버가 상대 줄을 자동 확정한다', () => {
    let s = debate();
    const A = seatOfRole(s, 'A');
    s = submit(s, [
      { kind: 'question', questionId: 'wd-q1' },
      { kind: 'free', text: '도배1' },
    ]);
    // 같은 턴 두 번째 묶음
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'free', text: '도배2' }] }, turnOpen(s) + 20)).toBe(
      'already-submitted',
    );
    s = closeTurn(s);
    // B 턴에 A가 끼어들기
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'free', text: '도배3' }] }, turnOpen(s) + 10)).toBe(
      'not-your-turn',
    );
    s = closeTurn(s); // B 시간 초과 → 밀린 답 자동 확정
    s = submit(s, [
      { kind: 'free', text: '도배4' },
      { kind: 'free', text: '도배5' },
    ]);
    const sp = s.round!.debate!.lines.map((l) => l.speaker).join('');
    expect(sp).toBe('AABAA');
    assertStructure(s);
  });

  it('모든 연타 배치(각자 0~3회, 1,764가지) × 12턴: 연속 3줄 독점 0, 모든 3줄 창이 합법이며 두 화자 포함', () => {
    const masks = Array.from({ length: 64 }, (_, m) => m).filter((m) => popcount(m) <= 3);
    expect(masks.length).toBe(42);
    let games = 0;
    let maxLines = 0;
    const base = debate('e2-exhaustive');
    for (const ma of masks) {
      for (const mb of masks) {
        let s = base;
        for (let t = 0; t < TURN_COUNT; t++) {
          const sp = speakerNow(s);
          const burst = (((sp === 'A' ? ma : mb) >> (t >> 1)) & 1) === 1;
          s = play(s, legalBundle(s, burst, QID));
        }
        expect(s.round!.stage).toBe('cut');
        assertStructure(s);
        const d = s.round!.debate!;
        expect(d.tokens).toEqual({ A: 3 - popcount(ma), B: 3 - popcount(mb) });
        const n = d.lines.length;
        maxLines = Math.max(maxLines, n);
        const cv = view(s, seatOfRole(s, 'A')).round!.cut as RoleCutView;
        expect(cv.validStarts).toEqual(Array.from({ length: n - 2 }, (_, i) => i + 1));
        games++;
      }
    }
    expect(games).toBe(1764);
    expect(maxLines).toBe(18); // 12턴 + 연타 6회
  });

  it('무작위 300판(제출·연타·시간 초과 혼합): 독점 0, 합법 창만 봉인 가능, 불법 창은 bad-window', () => {
    const rnd = mulberry32(20261130);
    for (let g = 0; g < 300; g++) {
      let s = debate(`e2-rand-${g}`);
      for (let t = 0; t < TURN_COUNT; t++) {
        const r = rnd();
        if (r < 0.25) s = play(s, null);
        else s = play(s, legalBundle(s, r > 0.6 && s.round!.debate!.tokens[speakerNow(s)] > 0, QID));
      }
      assertStructure(s);
      const lines = s.round!.debate!.lines;
      const A = seatOfRole(s, 'A');
      const at = s.round!.cut!.startedAt + 100;
      const cv = view(s, A).round!.cut as RoleCutView;
      for (const st of cv.validStarts) expect(isValidWindow(lines, st)).toBe(true);
      for (const bad of [0, -1, lines.length - 1, lines.length, 1.5, '1', null]) {
        expect(rejCmd(s, A, 'sealCut', { start: bad }, at)).toMatch(/^(bad-window|bad-payload)$/);
      }
      const st = cv.validStarts[Math.floor(rnd() * cv.validStarts.length)]!;
      const sealed = okCmd(s, A, 'sealCut', { start: st }, at);
      expect(sealed.round!.cut!.sealed.A).toBe(st);
    }
  });

  it('줄 입력에 화자·줄 번호를 끼워 넣을 수 없다(형식 엄격) — 화자는 좌석, seq는 서버가 부여', () => {
    const s = debate();
    const A = seatOfRole(s, 'A');
    const at = turnOpen(s) + 10;
    const q = { kind: 'question', questionId: 'wd-q1' } as const;
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [{ ...q, speaker: 'B' }] }, at)).toBe('bad-payload');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [{ ...q, seq: 99 }] }, at)).toBe('bad-payload');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [q], speaker: 'B' }, at)).toBe('bad-payload');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'silence' }] }, at)).toBe('bad-payload');
    const ok = submit(s, [q]);
    expect(ok.round!.debate!.lines[0]).toMatchObject({ seq: 1, speaker: 'A', turn: 0 });
  });
});

describe('E2 · 3번째 연타 사용 후 추가 연타 시도 (엔진 + 클라이언트 사전 검증)', () => {
  it('연타 3회 뒤 4번째 연타는 no-token, 토큰은 0에서 멈추고 1줄 제출은 그대로 가능', () => {
    let s = debate();
    const A = seatOfRole(s, 'A');
    s = play(s, [{ kind: 'question', questionId: 'wd-q1' }, { kind: 'free', text: '연타1' }]); // t0 A 연타1
    s = play(s, [{ kind: 'answer' }]); // t1 B
    s = play(s, [{ kind: 'free', text: '연타2a' }, { kind: 'free', text: '연타2b' }]); // t2 A 연타2
    s = play(s, [{ kind: 'question', questionId: 'wd-q5' }]); // t3 B (강제 질문)
    s = play(s, [{ kind: 'answer' }, { kind: 'free', text: '연타3' }]); // t4 A 연타3
    s = play(s, [{ kind: 'free', text: '준호' }]); // t5 B
    expect(s.round!.debate!.tokens.A).toBe(0);
    expect(s.round!.debate!.turns.filter((t) => t.speaker === 'A' && t.burst).length).toBe(3);

    // t6 A: 4번째 연타 시도
    const at = turnOpen(s) + 10;
    const two = [{ kind: 'free', text: '연타4a' }, { kind: 'free', text: '연타4b' }];
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 6, lines: two }, at)).toBe('no-token');
    expect(s.round!.debate!.tokens.A).toBe(0);

    // 서버가 준 입력 제약과 클라이언트 사전 검증도 연타를 막는다
    const v = view(s, A);
    const dv = v.round!.debate as RoleDebateView;
    expect(dv.composer.canBurst).toBe(false);
    expect(dv.composer.tokensLeft).toBe(0);
    const draft = emptyDraft();
    draft.burst = true;
    draft.lines[0] = { mode: 'free', questionId: null, text: '연타4a' };
    draft.lines[1] = { mode: 'free', questionId: null, text: '연타4b' };
    const ev = evaluateDraft(draft, { c: dv.composer, myQuestions: v.round!.secret!.myQuestions, myQueue: dv.myQueue });
    expect(ev.burstEnabled).toBe(false);
    expect(ev.burst).toBe(false);
    expect(ev.inputs?.length ?? 0).toBeLessThanOrEqual(1);

    // 한 줄은 가능, 토큰은 음수가 되지 않는다
    s = submit(s, [{ kind: 'free', text: '한 줄' }], at + 5);
    expect(s.round!.debate!.tokens.A).toBe(0);
    s = timeoutRest(s);
    expect(s.round!.debate!.tokens.A).toBe(0);
    assertStructure(s);
  });

  it('양쪽 모두 3회 연타를 다 쓰고 매 턴 연타를 다시 시도해도 토큰은 0 이상, 연타 턴 = 3 − 남은 토큰', () => {
    let s = debate('e2-tokens');
    for (let t = 0; t < TURN_COUNT; t++) {
      const sp = speakerNow(s);
      const seatId = seatOfRole(s, sp);
      const at = turnOpen(s) + 10;
      const two = legalBundle(s, true, QID);
      const r = s.round!.debate!.tokens[sp] > 0 ? null : rejCmd(s, seatId, 'submitTurn', { turnIndex: t, lines: two }, at);
      if (r) expect(r).toBe('no-token');
      s = play(s, s.round!.debate!.tokens[sp] > 0 ? two : legalBundle(s, false, QID));
    }
    const d = s.round!.debate!;
    expect(d.tokens).toEqual({ A: 0, B: 0 });
    for (const r of ['A', 'B'] as const) expect(d.turns.filter((t) => t.speaker === r && t.burst).length).toBe(3);
  });
});

/* ───────────── room-core 수준 ───────────── */

describe('E2 · 방 서버(room-core + 어댑터): 마감 직전 중복·턴 뒤집힌 패킷', () => {
  let table: Table | null = null;
  afterEach(() => {
    table?.close();
    table = null;
  });

  function openToDebate(randomSeed = 7): Table {
    const t = Table.open(NICKS, randomSeed);
    t.okCmd(t.seats[0]!, 'start', {});
    t.okCmd(t.roleSeat('A'), 'ready', { ready: true });
    t.okCmd(t.roleSeat('B'), 'ready', { ready: true });
    expect(t.state().round!.stage).toBe('debate');
    return t;
  }

  it('마감 직전 같은 commandId 재전송 → 처음 영수증(duplicate), 한 번만 커밋. 다른 commandId → already-submitted', () => {
    const t = (table = openToDebate());
    const A = t.roleSeat('A');
    const B = t.roleSeat('B');
    const close0 = t.turnClose(0);
    t.advanceTo(close0 - 1); // 마감 1ms 전
    const v0 = t.version();
    const statesBefore = A.wire.states().length;
    const bundle = { turnIndex: 0, lines: [{ kind: 'question', questionId: 'wd-q1' }] };

    const first = t.cmd(A, 'submitTurn', bundle, { commandId: 'late-X', expectedVersion: v0 });
    expect(first.status).toBe('accepted');
    expect(first.version).toBe(v0 + 1);
    expect(first.result).toEqual({ seqs: [1] });

    const other = t.cmd(A, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'question', questionId: 'wd-q2' }] }, { commandId: 'late-Y' });
    expect(other.status).toBe('rejected');
    expect(other.code).toBe('already-submitted');

    // 같은 commandId 재전송(옛 expectedVersion 그대로): 중복 확인이 버전 검사보다 먼저
    const dup = t.cmd(A, 'submitTurn', bundle, { commandId: 'late-X', expectedVersion: v0 });
    expect(dup).toMatchObject({ commandId: 'late-X', status: 'accepted', version: v0 + 1, result: { seqs: [1] }, duplicate: true });
    expect(t.version()).toBe(v0 + 1);
    expect(t.debate().lines.length).toBe(1);
    // 커밋 발행은 한 번뿐(중복·거절은 state를 발행하지 않는다)
    expect(A.wire.states().length - statesBefore).toBe(1);

    // 마감이 지나 다음 턴이 열린 뒤 다시 도착한 같은 패킷 → 여전히 처음 영수증, 줄은 그대로 1개
    t.advanceTo(close0 + 50);
    expect(t.debate().turnIndex).toBe(1);
    const late = t.cmd(A, 'submitTurn', bundle, { commandId: 'late-X', expectedVersion: v0 });
    expect(late).toMatchObject({ status: 'accepted', version: v0 + 1, duplicate: true });
    expect(late.currentVersion).toBe(t.version());
    const lateY = t.cmd(A, 'submitTurn', bundle, { commandId: 'late-Y' });
    expect(lateY).toMatchObject({ status: 'rejected', code: 'already-submitted', duplicate: true });
    expect(t.debate().lines.filter((l) => l.speaker === 'A').length).toBe(1);

    // 좌석별 네임스페이스: B가 같은 commandId를 써도 B의 새 명령으로 처리된다
    const b = t.cmd(B, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }] }, { commandId: 'late-X' });
    expect(b.status).toBe('accepted');
    expect(b.duplicate).toBeUndefined();
    expect(t.debate().lines.map((l) => [l.seq, l.speaker, l.kind])).toEqual([
      [1, 'A', 'question'],
      [2, 'B', 'answer'],
    ]);
    expect(t.logger.errors).toEqual([]);
  });

  it('마감 뒤에 도착한 첫 패킷: 서버가 먼저 시간을 반영(자동 확정)하고 stale + 최신 뷰를 돌려준다', () => {
    const t = (table = openToDebate(8));
    const A = t.roleSeat('A');
    const close0 = t.turnClose(0);
    t.advanceTo(close0 - 100);
    const v0 = t.version();
    // 타이머가 늦게 깨는 상황: 시계만 마감 뒤로 옮기고 타이머는 아직 실행하지 않음
    t.time.now = close0 + 3;
    const r = t.cmd(A, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'question', questionId: 'wd-q2' }] }, { expectedVersion: v0 });
    expect(r.status).toBe('stale');
    expect(r.code).toBe('stale-version');
    const v = r.view as GameView;
    expect((v.round!.debate as RoleDebateView).turnIndex).toBe(1);
    // 턴 0은 서버 자동 확정(강제 질문 턴 → 중립 질문) 한 줄뿐, 늦은 묶음은 커밋되지 않음
    const lines = t.debate().lines;
    expect(lines.length).toBe(1);
    expect(lines[0]).toMatchObject({ seq: 1, speaker: 'A', auto: true, kind: 'question', questionId: 'wd-q3' });
  });

  it('턴 뒤집힌 패킷: 지난/미래 turnIndex, 상대 턴 제출, 시작 전 제출, 좌석 위조 — 모두 거절, 줄 순서 불변', () => {
    const t = (table = openToDebate(9));
    const A = t.roleSeat('A');
    const B = t.roleSeat('B');
    const free = (text: string) => ({ kind: 'free', text });
    const code = (s: typeof A, payload: unknown, extra?: Record<string, unknown>) => {
      const r = t.cmd(s, 'submitTurn', payload, extra ? { extra } : {});
      expect(r.status).toBe('rejected');
      return r.code;
    };

    // 카운트다운(턴 0 시작 전)
    expect(code(A, { turnIndex: 0, lines: [{ kind: 'question', questionId: 'wd-q1' }] })).toBe('turn-not-open');
    t.advanceTo(t.turnOpen(0) + 10);
    // 턴 0(A): B가 미리 자기 턴 1을, 또는 턴 0을 보냄
    expect(code(B, { turnIndex: 1, lines: [{ kind: 'answer' }] })).toBe('not-your-turn');
    expect(code(B, { turnIndex: 0, lines: [{ kind: 'answer' }] })).toBe('not-your-turn');
    // A가 미래/음수/소수 턴 번호
    expect(code(A, { turnIndex: 1, lines: [{ kind: 'question', questionId: 'wd-q1' }] })).toBe('wrong-turn');
    expect(code(A, { turnIndex: -1, lines: [{ kind: 'question', questionId: 'wd-q1' }] })).toBe('wrong-turn');
    expect(code(A, { turnIndex: 0.5, lines: [{ kind: 'question', questionId: 'wd-q1' }] })).toBe('bad-payload');
    t.okCmd(A, 'submitTurn', { turnIndex: 0, lines: [{ kind: 'question', questionId: 'wd-q1' }] });
    t.advanceTo(t.turnClose(0) + 10);

    // 턴 1(B): A의 지난 턴 패킷 · 봉투에 B 좌석을 적은 위조 패킷
    expect(code(A, { turnIndex: 0, lines: [free('늦은 패킷')] })).toBe('not-your-turn');
    expect(code(A, { turnIndex: 1, lines: [free('위조')] }, { seatId: B.seatId, role: 'B' })).toBe('not-your-turn');
    // 옛 버전으로 보내면 stale + 그 좌석의 최신 뷰
    const stale = t.cmd(A, 'submitTurn', { turnIndex: 2, lines: [free('미리')] }, { expectedVersion: 1 });
    expect(stale.status).toBe('stale');
    expect(((stale.view as GameView).round!.debate as RoleDebateView).turnIndex).toBe(1);
    t.okCmd(B, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }] });
    t.advanceTo(t.turnClose(1) + 10);

    // 턴 2(A): 지난 턴 0, 먼 미래 턴 4
    expect(code(A, { turnIndex: 0, lines: [free('지난 턴')] })).toBe('wrong-turn');
    expect(code(A, { turnIndex: 4, lines: [free('미래 턴')] })).toBe('wrong-turn');
    expect(code(B, { turnIndex: 2, lines: [free('남의 턴')] })).toBe('not-your-turn');
    t.okCmd(A, 'submitTurn', { turnIndex: 2, lines: [free('제때 낸 줄')] });

    const lines = t.debate().lines;
    expect(lines.map((l) => [l.seq, l.turn, l.speaker, l.text])).toEqual([
      [1, 0, 'A', '어제 설거지 네가 했어?'],
      [2, 1, 'B', lines[1]!.text],
      [3, 2, 'A', '제때 낸 줄'],
    ]);
    expect(['응', '아니']).toContain(lines[1]!.text);
    for (const l of lines) expect(l.speaker).toBe(speakerOf(l.turn, 'A'));
  });

  it('방 서버로 12턴을 끝내면 모든 합법 창에 두 화자가 있고, 배역 뷰의 validStarts는 엔진 규칙과 같다', () => {
    const t = (table = openToDebate(10));
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      t.advanceTo(t.turnOpen(turn) + 10);
      const st = t.state();
      const sp = speakerNow(st);
      const lines = legalBundle(st, st.round!.debate!.tokens[sp] > 0 && turn % 3 === 0, QID);
      t.okCmd(t.roleSeat(sp), 'submitTurn', { turnIndex: turn, lines });
      t.advanceTo(t.turnClose(turn));
    }
    const s = t.state();
    expect(s.round!.stage).toBe('cut');
    assertStructure(s);
    const cv = t.roleSeat('A').wire.lastView()!.round!.cut as RoleCutView;
    for (const st of cv.validStarts) {
      const sp = new Set(cv.lines.filter((l) => l.seq >= st && l.seq < st + 3).map((l) => l.speaker));
      expect(sp.size).toBe(2);
    }
    expect(cv.validStarts).toEqual(Array.from({ length: cv.lines.length - 2 }, (_, i) => i + 1));
  });
});
