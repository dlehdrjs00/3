/**
 * 고정 시드 1만 건 무작위 명령(정상·거절·중복·오래된 버전 섞음).
 * 매 단계: 표제어별 a+b=2·음수 없음, 메시지 수 = 수락된 send 수, 원장 합 = 잔액 변화, 버전 = 모델 버전,
 * 결과 코드 = 모델 예측, 중복 재전송 = 처음 결과 그대로.
 *
 * 4단계(ARCHITECTURE 9.1)로 모델이 바뀐 곳:
 *  - S11: 같은 commandId로 다른 type을 보내면 처음 결과를 돌려주지 않고 RoomError COMMAND_ID_REUSED(저장·변경 없음).
 *    중복 재전송 분기의 type 뽑기(난수 소비)는 그대로 두고, 처음 type과 다르면 이 오류를 기대한다.
 *  - S9: 받은 사람이 숨긴 (요청자, 낱말)은 그 판 동안 숨김 유지 → 거두고 같은 낱말로 다시 내밀어도 숨김.
 *  - S6: 방당 메시지 300개(MAX_MESSAGES_PER_ROOM)에 닿으면 send는 MESSAGE_LIMIT(버전 검사 뒤, 형식 검사 앞).
 */
import { describe, expect, it } from 'vitest';
import { RoomError, type CommandOutcome } from '../../../room-core/src/contracts.ts';
import { GAME_ID, MAX_MESSAGES_PER_ROOM, type MoveLine, type Seat, type SenseChoice, type SendReceipt, type WMView } from '../contracts.ts';
import { applyMoves, checkMoves, initialBalances, invariantViolations, normalizeMoves, type Balances } from '../ledger/pure.ts';
import { fakePreview, mulberry32 } from './fakeEngine.testutil.ts';
import { FAKE_DICTS, activeRoom, makeHarness, version } from './testHarness.testutil.ts';

// 합계 1만 건(방을 차례로: 한 방 메시지가 현실적인 규모로 유지됨).
// 4단계: 방당 메시지 상한(300, S6) 때문에 5방 × 2000건이면 방마다 뒤쪽 send가 MESSAGE_LIMIT로 채워지므로 10방 × 1000건으로 나눈다.
const ROUNDS = 10;
const STEPS_PER_ROUND = 1_000;
const MOVING_TOKENS = ['저녁', '먹었어', '사랑해', '기다려', '미안해', '사과할게', '먹자'];
const FREE_TOKENS = ['응', '방금', '진짜', '더', '그래서'];
const PUNCT = ['', '', '?', '!', '.', ','];

describe('원자성·합계(고정 시드 1만 건)', () => {
  it('무작위 명령 1만 건에서 매 단계 불변식 유지', () => {
    const rng = mulberry32(20261130);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
    const h = makeHarness();
    const dict = FAKE_DICTS['fake-1'];
    const ids = dict.movingIds;
    const tally: Record<string, number> = {};
    for (let round = 0; round < ROUNDS; round++) {
      const r = activeRoom(h);
      runRound(r, round);
    }
    expect(tally['send:ok']).toBeGreaterThan(1000);
    expect(tally['send:INSUFFICIENT']).toBeGreaterThan(300);
    expect(tally['send:STALE_VERSION']).toBeGreaterThan(300);
    expect(tally['send:PREVIEW_MISMATCH']).toBeGreaterThan(50);
    expect(tally['send:ANALYSIS_ERROR']).toBeGreaterThan(20);
    expect(tally.duplicate).toBeGreaterThan(300);
    expect(tally.reused).toBeGreaterThan(300);
    expect(tally.duplicate + tally.reused).toBeGreaterThan(1000);
    // 상한(300)은 이 구성에서 닿지 않는다(닿으면 모델이 MESSAGE_LIMIT를 기대한다). 상한 자체는 review.test.ts가 고정한다
    expect(tally['send:MESSAGE_LIMIT'] ?? 0).toBe(0);
    const total = Object.values(tally).reduce((a, b) => a + b, 0);
    expect(total).toBe(ROUNDS * STEPS_PER_ROUND);
    // 끝난 방들의 집계만 남고 원문·원장·잔액은 없다
    for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) {
      expect(Number(h.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()?.n)).toBe(0);
    }
    expect(Number(h.db.prepare("SELECT COUNT(*) AS n FROM wm_rooms WHERE phase = 'ended'").get()?.n)).toBe(ROUNDS);

    function runRound(r: ReturnType<typeof activeRoom>, round: number): void {
      let modelBal: Balances = initialBalances(ids);
      let modelVersion = version(h, r.roomId);
      let acceptedSends = 0;
      const sentDir = new Map<string, { AtoB: number; BtoA: number }>();
      const messages: Array<{ seq: number; from: Seat }> = [];
      const signals: Record<Seat, { lexemeId: string; hidden: boolean } | null> = { A: null, B: null };
      /** S9: 받은 사람이 숨긴 (요청자 좌석 + 낱말) */
      const hiddenPairs = new Set<string>();
      const history: Array<{ seat: Seat; commandId: string; outcome: CommandOutcome }> = [];

      const qBal = h.db.prepare('SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? ORDER BY lexeme_id');
      const qMsg = h.db.prepare('SELECT COUNT(*) AS n FROM wm_messages WHERE room_id = ?');
      const qLedger = h.db.prepare(
        `SELECT lexeme_id, SUM(CASE WHEN from_seat = 'A' THEN count ELSE 0 END) AS ab,
                SUM(CASE WHEN from_seat = 'B' THEN count ELSE 0 END) AS ba
           FROM wm_ledger WHERE room_id = ? GROUP BY lexeme_id`,
      );

      function verify(step: number): void {
        const rows = qBal.all(r.roomId);
        expect(rows.length, `step ${step}: 잔액 행 수`).toBe(ids.length);
        const dbBal: Balances = { A: {}, B: {} };
        for (const row of rows) {
          const a = Number(row.a);
          const b = Number(row.b);
          if (a < 0 || b < 0 || a + b !== 2) throw new Error(`step ${step}: 불변식 위반 ${String(row.lexeme_id)} ${a}:${b}`);
          dbBal.A[String(row.lexeme_id)] = a;
          dbBal.B[String(row.lexeme_id)] = b;
        }
        expect(invariantViolations(dbBal, ids)).toEqual([]);
        expect(dbBal, `step ${step}: 잔액 = 모델`).toEqual(modelBal);
        expect(Number(qMsg.get(r.roomId)?.n), `step ${step}: 메시지 수`).toBe(acceptedSends);
        const led = new Map(qLedger.all(r.roomId).map((x) => [String(x.lexeme_id), { ab: Number(x.ab), ba: Number(x.ba) }]));
        for (const id of ids) {
          const l = led.get(id) ?? { ab: 0, ba: 0 };
          // 원장 합 = 잔액 변화
          expect(dbBal.A[id], `step ${step}: 원장↔잔액 ${id}`).toBe(1 - l.ab + l.ba);
          expect(dbBal.B[id]).toBe(1 + l.ab - l.ba);
        }
        expect(version(h, r.roomId), `step ${step}: 버전`).toBe(modelVersion);
      }

      function stalePick(): number {
        return rng() < 0.8 ? modelVersion : modelVersion - 1 - Math.floor(rng() * 3);
      }

      for (let step = 0; step < STEPS_PER_ROUND; step++) {
        h.clock.advance(50);
        const seat: Seat = rng() < 0.5 ? 'A' : 'B';
        const other: Seat = seat === 'A' ? 'B' : 'A';
        const commandId = `r${round}s${step}`;
        const roll = rng();
        let type: string;
        let payload: unknown;
        let expectedVersion = modelVersion;
        let expect_: { status: 'accepted' | 'rejected'; code?: string };
        let bump = false;
        let onAccept: (o: CommandOutcome) => void = () => {};

        if (roll < 0.45) {
          // ---- 보내기 ----
          type = 'send';
          const parts: string[] = [];
          const choices: SenseChoice[] = [];
          const n = 1 + Math.floor(rng() * 3);
          for (let k = 0; k < n; k++) parts.push(pick(MOVING_TOKENS));
          if (rng() < 0.4) parts.splice(Math.floor(rng() * parts.length), 0, pick(FREE_TOKENS));
          const foreign = rng() < 0.05;
          if (foreign) parts.push('abc');
          let text = parts.join(' ');
          if (rng() < 0.15) {
            // 동형어 + 뜻 선택(항상 올바른 선택)
            const start = text.length + 1;
            text = `${text} 사과`;
            choices.push({ start, end: start + 2, surface: '사과', lexemeId: rng() < 0.5 ? '사과#과일' : '사과하다' });
          }
          text += pick(PUNCT);
          if (rng() < 0.1) text = `  ${text.replace(/ /g, '   ')}\u200b `;
          const preview = fakePreview(text, dict, choices);
          const truth = normalizeMoves(preview.moves);
          let previewWrong = false;
          if (rng() < 0.1) {
            previewWrong = true;
            preview.moves = rng() < 0.5 && truth.length > 0 ? truth.slice(1) : [...truth, { lexemeId: '기다리다', count: 7 }];
          }
          expectedVersion = stalePick();
          payload = { text, choices, preview };
          if (expectedVersion !== modelVersion) expect_ = { status: 'rejected', code: 'STALE_VERSION' };
          else if (acceptedSends >= MAX_MESSAGES_PER_ROOM) expect_ = { status: 'rejected', code: 'MESSAGE_LIMIT' };
          else if (foreign) expect_ = { status: 'rejected', code: 'ANALYSIS_ERROR' };
          else if (previewWrong) expect_ = { status: 'rejected', code: 'PREVIEW_MISMATCH' };
          else if (!checkMoves(modelBal, seat, truth).ok) expect_ = { status: 'rejected', code: 'INSUFFICIENT' };
          else {
            expect_ = { status: 'accepted' };
            bump = true;
            const moves: MoveLine[] = truth;
            onAccept = (o) => {
              const rc = o.receipt as SendReceipt;
              expect(rc.moves).toEqual(moves);
              expect(rc.seq).toBe(messages.length + 1);
              modelBal = applyMoves(modelBal, seat, moves);
              for (const m of moves) {
                expect(rc.after[m.lexemeId]).toEqual({ A: modelBal.A[m.lexemeId], B: modelBal.B[m.lexemeId] });
                const d = sentDir.get(m.lexemeId) ?? { AtoB: 0, BtoA: 0 };
                if (seat === 'A') d.AtoB += m.count;
                else d.BtoA += m.count;
                sentDir.set(m.lexemeId, d);
              }
              expect(Object.keys(rc.after).sort()).toEqual(moves.map((m) => m.lexemeId).sort());
              acceptedSends++;
              messages.push({ seq: rc.seq, from: seat });
            };
          }
        } else if (roll < 0.6 && history.length > 0) {
          // ---- 중복 재전송(오래된 버전·다른 내용이어도 처음 결과) ----
          const prev = history[Math.floor(rng() * history.length)];
          const before = JSON.stringify({ b: qBal.all(r.roomId), v: version(h, r.roomId), m: qMsg.get(r.roomId) });
          const dupEnv = {
            gameId: GAME_ID,
            roomId: r.roomId,
            commandId: prev.commandId,
            expectedVersion: stalePick() - Math.floor(rng() * 5),
            type: pick(['send', 'signal', 'end', prev.outcome.type]),
            payload: { text: '사랑해 사랑해 사랑해', choices: [], preview: { canonical: '', moves: [] } },
          };
          if (dupEnv.type !== prev.outcome.type) {
            // S11: 같은 commandId·다른 type → COMMAND_ID_REUSED(처음 결과를 조용히 돌려주지 않음, 저장·변경 없음)
            let code = '';
            try {
              h.core.command(r[prev.seat], dupEnv);
            } catch (e) {
              expect(e).toBeInstanceOf(RoomError);
              code = (e as RoomError).code;
            }
            expect(code).toBe('COMMAND_ID_REUSED');
            expect(JSON.stringify({ b: qBal.all(r.roomId), v: version(h, r.roomId), m: qMsg.get(r.roomId) })).toBe(before);
            tally.reused = (tally.reused ?? 0) + 1;
            verify(step);
            continue;
          }
          const res = h.core.command(r[prev.seat], dupEnv);
          expect(res.duplicate).toBe(true);
          expect(res.outcome).toEqual(prev.outcome);
          expect(res.version).toBe(modelVersion);
          expect(JSON.stringify({ b: qBal.all(r.roomId), v: version(h, r.roomId), m: qMsg.get(r.roomId) })).toBe(before);
          tally.duplicate = (tally.duplicate ?? 0) + 1;
          verify(step);
          continue;
        } else if (roll < 0.7) {
          type = 'signal';
          const known = rng() < 0.9;
          const lexemeId = known ? pick(ids) : '없는말';
          payload = { lexemeId };
          expectedVersion = stalePick();
          if (!known) expect_ = { status: 'rejected', code: 'UNKNOWN_LEXEME' };
          else if (signals[seat]) expect_ = { status: 'rejected', code: 'SIGNAL_ACTIVE' };
          else {
            expect_ = { status: 'accepted' };
            onAccept = () => {
              // S9: 이 판에서 상대가 이미 숨긴 낱말이면 숨긴 채로 내밀어진다
              signals[seat] = { lexemeId, hidden: hiddenPairs.has(seat + lexemeId) };
            };
          }
        } else if (roll < 0.75) {
          type = 'withdrawSignal';
          payload = {};
          expectedVersion = stalePick();
          if (!signals[seat]) expect_ = { status: 'rejected', code: 'NO_SIGNAL' };
          else {
            expect_ = { status: 'accepted' };
            onAccept = () => {
              signals[seat] = null;
            };
          }
        } else if (roll < 0.8) {
          type = 'hideSignal';
          payload = {};
          expectedVersion = stalePick();
          const theirs = signals[other];
          if (!theirs || theirs.hidden) expect_ = { status: 'rejected', code: 'NO_SIGNAL' };
          else {
            expect_ = { status: 'accepted' };
            onAccept = () => {
              theirs.hidden = true;
              hiddenPairs.add(other + theirs.lexemeId);
            };
          }
        } else if (roll < 0.88) {
          type = 'ack';
          const seq = 1 + Math.floor(rng() * (messages.length + 2));
          payload = { seq };
          expectedVersion = stalePick();
          const msg = messages.find((m) => m.seq === seq);
          expect_ = msg && msg.from === other ? { status: 'accepted' } : { status: 'rejected', code: 'UNKNOWN_SEQ' };
        } else if (roll < 0.93) {
          type = rng() < 0.5 ? 'ready' : 'selectCard';
          payload = type === 'ready' ? { ready: true } : { cardId: 'last-train' };
          expectedVersion = stalePick();
          expect_ =
            expectedVersion !== modelVersion
              ? { status: 'rejected', code: 'STALE_VERSION' }
              : { status: 'rejected', code: 'NOT_LOBBY' };
        } else {
          // 형식이 틀린 명령
          const garbage = pick<[string, unknown]>([
            ['send', { text: 42 }],
            ['send', null],
            ['send', { text: '저녁', choices: 'x', preview: { canonical: '', moves: [] } }],
            ['send', { text: '저녁', choices: [], preview: { canonical: '저녁', moves: [{ lexemeId: '저녁', count: 1.5 }] } }],
            ['ack', { seq: 'one' }],
            ['signal', {}],
            ['nope', {}],
          ]);
          type = garbage[0];
          payload = garbage[1];
          expectedVersion = type === 'send' ? modelVersion : stalePick();
          expect_ =
            type === 'send' && acceptedSends >= MAX_MESSAGES_PER_ROOM
              ? { status: 'rejected', code: 'MESSAGE_LIMIT' }
              : { status: 'rejected', code: 'INVALID_PAYLOAD' };
        }

        const before = expect_.status === 'rejected' ? JSON.stringify({ b: qBal.all(r.roomId), v: version(h, r.roomId) }) : '';
        const res = h.core.command(r[seat], { gameId: GAME_ID, roomId: r.roomId, commandId, expectedVersion, type, payload });
        expect(res.duplicate).toBe(false);
        expect({ status: res.outcome.status, code: res.outcome.code }, `step ${step} ${type}`).toEqual(expect_);
        if (res.outcome.status === 'accepted') {
          onAccept(res.outcome);
          if (bump) modelVersion++;
        } else {
          expect(JSON.stringify({ b: qBal.all(r.roomId), v: version(h, r.roomId) })).toBe(before);
        }
        expect(res.version).toBe(modelVersion);
        expect(res.outcome.versionAfter).toBe(modelVersion);
        history.push({ seat, commandId, outcome: res.outcome });
        const key = `${type}:${res.outcome.status === 'accepted' ? 'ok' : res.outcome.code}`;
        tally[key] = (tally[key] ?? 0) + 1;
        verify(step);

        if (step % 500 === 0) {
          for (const s of ['A', 'B'] as const) {
            const v = res.view && s === seat ? (res.view as WMView) : (h.core.view(GAME_ID, r.roomId, s) as WMView);
            const o: Seat = s === 'A' ? 'B' : 'A';
            expect(v.pockets.mine).toEqual(modelBal[s]);
            expect(v.pockets.theirs).toEqual(modelBal[o]);
            expect(v.messages.length).toBe(acceptedSends);
            expect(v.signals.mine?.lexemeId ?? null).toBe(signals[s]?.lexemeId ?? null);
            const t = signals[o];
            expect(v.signals.theirs?.lexemeId ?? null).toBe(t && !t.hidden ? t.lexemeId : null);
          }
        }
      }

      // 종료 영수증 = 기록
      const end = h.core.command(r.A, {
        gameId: GAME_ID,
        roomId: r.roomId,
        commandId: `final-end-${round}`,
        expectedVersion: 0,
        type: 'end',
        payload: {},
      });
      expect(end.outcome.status).toBe('accepted');
      const receipt = (h.core.view(GAME_ID, r.roomId, 'A') as WMView).ended!.receipt;
      expect(receipt.messageCount.A + receipt.messageCount.B).toBe(acceptedSends);
      expect(receipt.messageCount.A).toBe(messages.filter((m) => m.from === 'A').length);
      let ab = 0;
      let ba = 0;
      for (const line of receipt.lines) {
        const d = sentDir.get(line.lexemeId)!;
        expect(line.sentAtoB).toBe(d.AtoB);
        expect(line.sentBtoA).toBe(d.BtoA);
        expect(line.final).toEqual({ A: modelBal.A[line.lexemeId], B: modelBal.B[line.lexemeId] });
        expect(line.returned).toBe(line.firstDirection === 'AtoB' ? d.BtoA : d.AtoB);
        expect(line.oneWay).toBe(line.returned === 0);
        ab += d.AtoB;
        ba += d.BtoA;
      }
      expect(receipt.lines.map((l) => l.lexemeId).sort()).toEqual([...sentDir.keys()].sort());
      expect(receipt.totalMoved).toEqual({ AtoB: ab, BtoA: ba });
      for (const t of ['wm_messages', 'wm_ledger', 'wm_signals', 'wm_balances']) {
        expect(Number(h.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE room_id = ?`).get(r.roomId)?.n)).toBe(0);
      }
    }
  });
});
