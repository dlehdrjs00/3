/**
 * room-core 어댑터 — cageAdapter
 */
import { describe, expect, it } from 'vitest';
import { GAME_ID, cageAdapter, type FutureView, type GameState, type PastView } from '../src/index.ts';
import { deepFreeze } from './helpers/bot.ts';

const META = (seatId: string) => ({ roomId: 'r1', roomCode: 'ABCD', version: 3, seatId, presence: { past: { claimed: true, connected: true } } });

describe('cageAdapter', () => {
  it('기본 정보', () => {
    expect(cageAdapter.gameId).toBe(GAME_ID);
    expect(cageAdapter.seats).toEqual(['past', 'future']);
    expect(cageAdapter.retentionMs).toBe(14 * 24 * 60 * 60 * 1000);
  });

  it('createState: practice 옵션, 결정론', () => {
    const a = cageAdapter.createState({ seed: 9, options: { practice: true } });
    const b = cageAdapter.createState({ seed: 9, options: { practice: true } });
    expect(a.practice).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(cageAdapter.createState({ seed: 9, options: {} }).practice).toBe(false);
    expect(cageAdapter.createState({ seed: 9, options: { practice: 'yes' } }).practice).toBe(false);
  });

  it('normalizeOptions: practice/claimAll 불리언만 통과', () => {
    const n = cageAdapter.normalizeOptions!;
    expect(n({ practice: true, claimAll: false, evil: 1 })).toEqual({ practice: true, claimAll: false });
    expect(n({})).toEqual({});
    expect(() => n({ practice: 'yes' })).toThrow();
    expect(() => n({ claimAll: 1 })).toThrow();
  });

  it('apply: 성공은 state+events, 실패는 code/message, 입력 불변, JSON 왕복 상태에서도 동작', () => {
    const s0 = deepFreeze(cageAdapter.createState({ seed: 4, options: {} }));
    const before = JSON.stringify(s0);
    const ok = cageAdapter.apply(s0, 'past', { type: 'move', payload: { to: 'tunnel' } });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.state.chapter.world.position).toBe('tunnel');
      expect(ok.state.tick).toBe(1);
      expect(Array.isArray(ok.events)).toBe(true);
      expect((ok.events as { kind: string }[])[0]!.kind).toBe('moved');
    }
    expect(JSON.stringify(s0)).toBe(before);
    expect(cageAdapter.apply(s0, 'future', { type: 'move', payload: { to: 'tunnel' } })).toMatchObject({ ok: false, code: 'wrong_role' });
    expect(cageAdapter.apply(s0, 'ghost', { type: 'move', payload: { to: 'tunnel' } })).toMatchObject({ ok: false, code: 'wrong_role' });
    expect(cageAdapter.apply(s0, 'past', { type: 'nope', payload: {} })).toMatchObject({ ok: false, code: 'invalid_payload' });
    expect(cageAdapter.apply(s0, 'past', { type: 'move', payload: null })).toMatchObject({ ok: false, code: 'invalid_payload' });
    expect(cageAdapter.apply(s0, 'past', { type: 'move', payload: 42 })).toMatchObject({ ok: false, code: 'invalid_payload' });
    const r = cageAdapter.apply(s0, 'past', { type: 'move', payload: { to: 'crossroads' } });
    expect(r).toMatchObject({ ok: false, code: 'not_adjacent' });
    if (!r.ok) expect(r.message.length).toBeGreaterThan(0);

    const roundTrip = JSON.parse(JSON.stringify(s0)) as GameState;
    const again = cageAdapter.apply(roundTrip, 'past', { type: 'move', payload: { to: 'tunnel' } });
    expect(again.ok && JSON.stringify(again.state)).toBe(ok.ok && JSON.stringify(ok.state));
    // 빈 payload 로 보내는 명령
    expect(cageAdapter.apply(s0, 'past', { type: 'resetTrial', payload: undefined })).toMatchObject({ ok: false, code: 'wrong_phase' });
  });

  it('view: 좌석별 투영', () => {
    const s = cageAdapter.createState({ seed: 4, options: {} });
    const pv = cageAdapter.view(s, 'past', META('past')) as PastView;
    const fv = cageAdapter.view(s, 'future', META('future')) as FutureView;
    expect(pv.role).toBe('past');
    expect(fv.role).toBe('future');
    expect(pv.common).toMatchObject({ roomId: 'r1', roomCode: 'ABCD', version: 3, seatId: 'past' });
    expect(fv.common.presence).toEqual({ past: { claimed: true, connected: true } });
    expect(fv.common.chapter).toMatchObject({ id: 'mine', index: 0, total: 3, phase: 'explore', phaseLabel: '탐색·흔적 확정' });
    expect(fv.common.chapter.intro).not.toBe(pv.common.chapter.intro);
    expect(() => cageAdapter.view(s, 'ghost', META('ghost'))).toThrow();
  });
});
