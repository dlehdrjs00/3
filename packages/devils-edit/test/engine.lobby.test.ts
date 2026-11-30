/**
 * 엔진: 로비·시작·역할 배정·첫 발언자·변형 선택·명령 공통 검사
 */
import { describe, expect, it } from 'vitest';
import { BRIEFING_MS, DEFAULT_ROUNDS, MAX_PLAYERS, TUTORIAL_EXTRA_MS } from '../src/config';
import {
  addPlayer,
  applyCommand,
  canAddPlayer,
  caseOf,
  createGame,
  issueTruthOf,
  roleOf,
  seatOfRole,
  setPresence,
  truthOf,
} from '../src/engine/index';
import { ERROR_MESSAGES } from '../src/engine/rules';
import { assignRoles, chooseVariant } from '../src/engine/setup';
import { walletDishes } from '../src/content/wallet-dishes';
import type { GameState } from '../src/types';
import { T0, WD, makeLobby, ok, rejectCode, started, seatName, toDebate, finishDebate, sealBoth, tk, run } from './helpers/engine-fixtures';

/** 판 진행: 공개 단계까지 보내고 nextRound */
function advanceRound(s: GameState, now: number): GameState {
  let x = toDebate(s, now);
  x = finishDebate(x);
  x = ok(x, seatOfRole(x, 'A'), 'forfeit', {}, x.round!.cut!.startedAt + 1);
  expect(x.round!.stage).toBe('reveal');
  return ok(x, x.hostSeatId, 'nextRound', {}, x.round!.reveal!.at + 1);
}

describe('createGame · addPlayer · canAddPlayer · setPresence', () => {
  it('방장을 첫 플레이어로 등록하고 로비에서 시작한다', () => {
    const s = createGame({ roomId: 'r', roomCode: 'C', seed: 'x', hostSeatId: 'h', hostNickname: '민지', now: T0, options: WD });
    expect(s.schema).toBe(1);
    expect(s.phase).toBe('lobby');
    expect(s.roundIndex).toBe(-1);
    expect(s.round).toBeNull();
    expect(s.settings.rounds).toBe(DEFAULT_ROUNDS);
    expect(s.match).toBe(0);
    expect(s.totals).toEqual({});
    expect(s.history).toEqual([]);
    expect(s.options).toEqual(WD);
    expect(s.options).not.toBe(WD);
    expect(s.players).toEqual([{ seatId: 'h', nickname: '민지', joinedAt: T0, connected: true, disconnectedAt: null }]);
    expect(createGame({ roomId: 'r', roomCode: 'C', seed: 'x', hostSeatId: 'h', hostNickname: 'n', now: 0 }).options).toEqual({});
  });

  it('로비에서 최대 8명, 같은 좌석 재등록은 무시', () => {
    let s = makeLobby(1);
    for (let i = 1; i < MAX_PLAYERS; i++) {
      expect(canAddPlayer(s)).toBe(true);
      s = addPlayer(s, seatName(i), `p${i}`, T0 + i);
    }
    expect(s.players).toHaveLength(MAX_PLAYERS);
    expect(canAddPlayer(s)).toBe(false);
    expect(addPlayer(s, 'extra', 'x', T0)).toBe(s);
    const s2 = makeLobby(3);
    expect(addPlayer(s2, 's1', '다른 이름', T0)).toBe(s2);
    const st = started(3);
    expect(canAddPlayer(st)).toBe(false);
    expect(addPlayer(st, 'late', 'x', T0)).toBe(st);
  });

  it('setPresence: 변화 없으면 null, 끊김 시각 기록·복귀 시 해제', () => {
    const s = makeLobby(3);
    expect(setPresence(s, 's1', true, T0)).toBeNull();
    expect(setPresence(s, 'nobody', false, T0)).toBeNull();
    const off = setPresence(s, 's1', false, T0 + 50)!;
    expect(off.players[1]).toMatchObject({ connected: false, disconnectedAt: T0 + 50 });
    expect(s.players[1]!.connected).toBe(true);
    expect(setPresence(off, 's1', false, T0 + 60)).toBeNull();
    const on = setPresence(off, 's1', true, T0 + 70)!;
    expect(on.players[1]).toMatchObject({ connected: true, disconnectedAt: null });
  });
});

describe('로비 명령', () => {
  it('setRounds: 방장·1~8 정수', () => {
    const s = makeLobby(3);
    expect(ok(s, 's0', 'setRounds', { rounds: 5 }, T0).settings.rounds).toBe(5);
    expect(rejectCode(s, 's1', 'setRounds', { rounds: 5 }, T0)).toBe('not-host');
    for (const bad of [0, 9, 2.5, -1]) expect(rejectCode(s, 's0', 'setRounds', { rounds: bad }, T0)).toBe('bad-rounds');
    expect(rejectCode(s, 's0', 'setRounds', { rounds: '3' }, T0)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'setRounds', {}, T0)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'setRounds', { rounds: 3, x: 1 }, T0)).toBe('bad-payload');
    expect(rejectCode(started(3), 's0', 'setRounds', { rounds: 3 }, T0)).toBe('wrong-phase');
  });

  it('start: 방장·3~8명, 방장이 끊기면 누구나', () => {
    expect(rejectCode(makeLobby(2), 's0', 'start', {}, T0)).toBe('not-enough-players');
    expect(rejectCode(makeLobby(3), 's1', 'start', {}, T0)).toBe('not-host');
    expect(rejectCode(makeLobby(3), 's0', 'start', { now: 1 }, T0)).toBe('bad-payload');
    expect(rejectCode(makeLobby(3), 'stranger', 'start', {}, T0)).toBe('not-host');
    const hostOff = setPresence(makeLobby(3), 's0', false, T0)!;
    expect(ok(hostOff, 's2', 'start', {}, T0 + 1).phase).toBe('round');
    // payload 생략(undefined)도 내용 없는 명령으로 허용
    expect(ok(makeLobby(3), 's0', 'start', undefined, T0).phase).toBe('round');
  });

  it('알 수 없는 명령·잘못된 형식', () => {
    const s = makeLobby(3);
    const r = applyCommand(s, 's0', 'explode', {}, T0);
    expect(r).toEqual({ ok: false, code: 'unknown-command', message: ERROR_MESSAGES['unknown-command'] });
    expect(rejectCode(s, 's0', 'toString', {}, T0)).toBe('unknown-command');
    expect(rejectCode(s, 's0', '__proto__', {}, T0)).toBe('unknown-command');
    expect(rejectCode(s, 's0', 'start', [], T0)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'start', 'go', T0)).toBe('bad-payload');
    // 판이 없을 때 판 명령
    for (const t of ['ready', 'setAccessibility', 'submitTurn', 'sealCut', 'forfeit', 'submitBallot', 'reviseApology', 'nextRound', 'rematch']) {
      expect(rejectCode(s, 's0', t, {}, T0)).toBe('wrong-phase');
    }
  });
});

describe('판 시작 · 역할 배정 (SPEC 1.1)', () => {
  it('시작하면 판 0 브리핑: 튜토리얼, 마감 = now + 브리핑 + 튜토리얼 추가', () => {
    const s = started(3, { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } }, 'seed', T0 + 500);
    expect(s.phase).toBe('round');
    expect(s.roundIndex).toBe(0);
    const r = s.round!;
    expect(r).toMatchObject({ index: 0, caseId: 'wallet-dishes', variantId: 'wd-v1', stage: 'briefing', status: 'live', firstSpeaker: 'A' });
    expect(r.briefing).toEqual({
      startedAt: T0 + 500,
      deadline: T0 + 500 + BRIEFING_MS + TUTORIAL_EXTRA_MS,
      ready: { A: false, B: false },
      accessibility: { A: false, B: false },
      tutorial: true,
    });
    expect(r.debate).toBeNull();
    expect(caseOf(s).id).toBe('wallet-dishes');
    expect(truthOf(s)).toEqual(walletDishes.variants[0]!.values);
    expect(issueTruthOf(s)).toEqual({ A: false, B: false });
    expect(roleOf(s, 's0')).toBe('A');
    expect(roleOf(s, 's1')).toBe('B');
    expect(roleOf(s, 's2')).toBe('juror');
    expect(roleOf(s, 'stranger')).toBeNull();
    expect(roleOf(makeLobby(3), 's0')).toBeNull();
    expect(seatOfRole(s, 'B')).toBe('s1');
  });

  it('truthOf는 복사본(콘텐츠 상수 보호)', () => {
    const s = started(3, { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } });
    truthOf(s).receipt_A = true;
    expect(walletDishes.variants[0]!.values.receipt_A).toBe(false);
  });

  it('N=3: 세 판 동안 모두가 배역 두 번·배심원 한 번, 첫 발언은 사람마다 한 번씩', () => {
    let s = ok(ok(makeLobby(3), 's0', 'setRounds', { rounds: 3 }, T0), 's0', 'start', {}, T0 + 10);
    const seen: { A: string; B: string; J: string[] }[] = [];
    const firsts: string[] = [];
    for (let r = 0; r < 3; r++) {
      seen.push({ A: s.round!.roles.A, B: s.round!.roles.B, J: s.round!.jurors });
      firsts.push(s.round!.roles[s.round!.firstSpeaker]);
      expect(s.round!.firstSpeaker).toBe(r % 2 === 0 ? 'A' : 'B');
      expect(s.round!.briefing.tutorial).toBe(r === 0);
      expect(s.round!.briefing.deadline - s.round!.briefing.startedAt).toBe(BRIEFING_MS + (r === 0 ? TUTORIAL_EXTRA_MS : 0));
      if (r < 2) s = advanceRound(s, s.round!.briefing.startedAt + 1);
    }
    // 첫 발언 배역은 A, B, A로 교대하고, 그 배역은 첫 발언 횟수가 적은 사람에게 간다(SPEC 1.1)
    expect(seen).toEqual([
      { A: 's0', B: 's1', J: ['s2'] },
      { A: 's0', B: 's2', J: ['s1'] },
      { A: 's1', B: 's2', J: ['s0'] },
    ]);
    expect(firsts).toEqual(['s0', 's2', 's1']);
  });

  it('N=4, N=8 회전', () => {
    const p4 = makeLobby(4).players;
    expect([0, 1, 2].map((r) => assignRoles(p4, r))).toEqual([
      { A: 's0', B: 's1', jurors: ['s2', 's3'] },
      { A: 's2', B: 's3', jurors: ['s0', 's1'] },
      { A: 's0', B: 's1', jurors: ['s2', 's3'] },
    ]);
    const p8 = makeLobby(8).players;
    const r8 = [0, 1, 2, 3, 4].map((r) => assignRoles(p8, r));
    expect(r8.map((x) => [x.A, x.B])).toEqual([
      ['s0', 's1'],
      ['s2', 's3'],
      ['s4', 's5'],
      ['s6', 's7'],
      ['s0', 's1'],
    ]);
    for (const x of r8) expect(x.jurors).toHaveLength(6);
    // 실제 진행에서도 같은 배정
    let s = ok(ok(makeLobby(8), 's0', 'setRounds', { rounds: 4 }, T0), 's0', 'start', {}, T0);
    const got: string[][] = [];
    for (let r = 0; r < 4; r++) {
      got.push([s.round!.roles.A, s.round!.roles.B]);
      expect(s.round!.jurors).toHaveLength(6);
      if (r < 3) s = advanceRound(s, s.round!.briefing.startedAt + 1);
    }
    expect(got).toEqual(r8.slice(0, 4).map((x) => [x.A, x.B]));
  });

  it('접속자 우선: 끊긴 후보는 건너뛰고 배심원이 된다', () => {
    let lobby = makeLobby(4);
    lobby = setPresence(lobby, 's0', false, T0)!; // 방장도 끊김 → 누구나 시작 가능
    const s = ok(lobby, 's3', 'start', {}, T0 + 1);
    expect(s.round!.roles).toEqual({ A: 's1', B: 's2' });
    expect(s.round!.jurors).toEqual(['s0', 's3']);
    // 접속자가 2명 미만이면 접속 여부 무시
    let lone = makeLobby(3);
    lone = setPresence(lone, 's0', false, T0)!;
    lone = setPresence(lone, 's1', false, T0)!;
    expect(assignRoles(lone.players, 0)).toEqual({ A: 's0', B: 's1', jurors: ['s2'] });
    // 후보 순서의 접속자 우선 (r=1, N=5: 후보 s2,s3,s4,s0,s1 — s3 끊김 → A=s2, B=s4)
    let five = makeLobby(5);
    five = setPresence(five, 's3', false, T0)!;
    expect(assignRoles(five.players, 1)).toEqual({ A: 's2', B: 's4', jurors: ['s0', 's1', 's3'] });
  });
});

describe('사실표 변형 선택 (SPEC 1.2)', () => {
  it('시드 800개에서 쟁점 조합 4종이 각각 15~35%', () => {
    const counts: Record<string, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
    const variantCounts: Record<string, number> = {};
    const N = 800;
    for (let i = 0; i < N; i++) {
      const s = started(3, WD, `seed-${i}`);
      const t = issueTruthOf(s);
      counts[(t.A ? 'T' : 'F') + (t.B ? 'T' : 'F')]!++;
      variantCounts[s.round!.variantId] = (variantCounts[s.round!.variantId] ?? 0) + 1;
    }
    for (const k of Object.keys(counts)) {
      expect(counts[k]! / N).toBeGreaterThanOrEqual(0.15);
      expect(counts[k]! / N).toBeLessThanOrEqual(0.35);
    }
    // 사건 1의 8개 변형이 모두 나온다(조합 안에서도 고르게)
    expect(Object.keys(variantCounts).sort()).toEqual(walletDishes.variants.map((v) => v.id).sort());
  });

  it('같은 시드·판·경기 번호면 같은 변형, 경기 번호가 바뀌면 시드가 분리된다', () => {
    const a = chooseVariant(walletDishes, 'fixed', 0, 0).id;
    expect(chooseVariant(walletDishes, 'fixed', 0, 0).id).toBe(a);
    const diff = Array.from({ length: 40 }, (_, m) => chooseVariant(walletDishes, 'fixed', m, 0).id);
    expect(new Set(diff).size).toBeGreaterThan(1);
  });

  it('variantOverride가 우선, 없는 id는 프로그래머 오류', () => {
    expect(chooseVariant(walletDishes, 'x', 0, 0, 'wd-v7').id).toBe('wd-v7');
    expect(() => chooseVariant(walletDishes, 'x', 0, 0, 'nope')).toThrow();
    const s = started(3, { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v5' } });
    expect(s.round!.variantId).toBe('wd-v5');
  });
});

describe('브리핑 명령 권한', () => {
  it('배역만, 브리핑 단계만', () => {
    const s = started(3);
    expect(rejectCode(s, 's2', 'ready', { ready: true }, T0 + 200)).toBe('not-a-role');
    expect(rejectCode(s, 's2', 'setAccessibility', { want: true }, T0 + 200)).toBe('not-a-role');
    expect(rejectCode(s, 's0', 'ready', { ready: 'yes' }, T0 + 200)).toBe('bad-payload');
    expect(rejectCode(s, 's0', 'setAccessibility', {}, T0 + 200)).toBe('bad-payload');
    // 브리핑 마감 이후(호출자가 tick을 안 했어도) 거절
    expect(rejectCode(s, 's0', 'ready', { ready: true }, s.round!.briefing.deadline)).toBe('wrong-phase');
    const d = toDebate(s, T0 + 300);
    expect(rejectCode(d, 's0', 'ready', { ready: true }, T0 + 400)).toBe('wrong-phase');
    expect(rejectCode(d, 's0', 'setAccessibility', { want: true }, T0 + 400)).toBe('wrong-phase');
    expect(rejectCode(d, 's0', 'nextRound', {}, T0 + 400)).toBe('wrong-phase');
    expect(rejectCode(d, 's0', 'start', {}, T0 + 400)).toBe('wrong-phase');
    expect(run(d, 's0', 'ready', { ready: true }, T0 + 400).ok).toBe(false);
  });

  it('sealBoth/tk 헬퍼 자체 확인 (발췌까지)', () => {
    let s = toDebate(started(3), T0 + 300);
    s = finishDebate(s);
    s = sealBoth(s, 1, 1, s.round!.cut!.startedAt + 10);
    expect(tk(s, s.round!.jury!.startedAt + 1)).toBe(s);
  });
});
