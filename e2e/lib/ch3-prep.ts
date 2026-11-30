/**
 * S7 준비 — WebSocket 봇 두 좌석으로 한 방을 **3장(정원) 시험, 관문 직전**까지 진행하고 좌석 표를 내보낸다.
 *
 *  실행: tsx e2e/lib/ch3-prep.ts <ws URL> <경로: ACE | ADF …>
 *  출력: 마지막 줄에 JSON 한 줄 — { ok, route, roomCode, tickets: { past, future }, gate: [...], pattern, posts, ms }
 *
 * 봇은 리플레이 러너와 같은 부품(scripts/lib/bots.ts·routes.ts·wsSeat.ts)을 쓴다: 각 봇은 자기 좌석 소켓이 받은 뷰의
 * actions 에서만 고르고, 비밀(표식·걸쇠·문양)은 과거 뷰에 드러난 값으로만 읽는다. 엉뚱한 사용·되감기 같은 우회는 하지 않는다
 * (그건 리플레이·인수 테스트의 몫) — 여기서는 브라우저가 이어받을 상태를 빨리 만드는 것만 한다.
 * 끝나면 두 소켓을 닫는다. 좌석 키(reconnectKey)는 그대로라 브라우저가 로비 '이어하기'(저장된 좌석 표)로 그 좌석에 들어간다.
 */
import type { FutureView, PastView } from '@cage/game';
import { FutureBot, PastBot } from '../../scripts/lib/bots.ts';
import { BELFRY_PAPER, GARDEN_PAPER, MINE_PAPER, routeById } from '../../scripts/lib/routes.ts';
import { RoomClock, WsSeat } from '../../scripts/lib/wsSeat.ts';

const GAME_ID = 'cage-scholars';

const phaseOf = (v: PastView | FutureView) => v.common.chapter.phase;
const chapterOf = (v: PastView | FutureView) => v.common.chapter.id;

async function main(): Promise<void> {
  const [wsUrl, routeId = 'ACE'] = process.argv.slice(2);
  if (!wsUrl) throw new Error('사용법: tsx e2e/lib/ch3-prep.ts <ws URL> <경로>');
  const spec = routeById(routeId);
  if (!spec) throw new Error(`알 수 없는 경로: ${routeId}`);
  const t0 = Date.now();
  const clock = new RoomClock();
  const pastSeat = new WsSeat<PastView>(wsUrl, `e2e7.${routeId}.past`, clock);
  const futureSeat = new WsSeat<FutureView>(wsUrl, `e2e7.${routeId}.future`, clock);
  const past = new PastBot(pastSeat);
  const future = new FutureBot(futureSeat);
  try {
    await pastSeat.open();
    const room = await pastSeat.create(GAME_ID, {});
    await pastSeat.join(GAME_ID, room.roomCode, 'past');
    await futureSeat.open();
    await futureSeat.join(GAME_ID, room.roomCode, 'future');

    // ── 1장 · 갱도 ──
    await pastSeat.waitFor((v) => chapterOf(v) === 'mine' && phaseOf(v) === 'explore', '1장 탐색');
    await past.act('makeTrace', { actionId: 'rubWickInner' });
    const stand1 = spec.mine === 'A' ? past.nodeWith('mark', { stand: true }) : past.nodeWith('furnace', { stand: true });
    await past.walkTo(stand1.id);
    await past.act('placeOnStand');
    await futureSeat.waitFor((v) => v.museum.some((a) => a.id === 'cage' && a.excavated), '1장 새장 출토');
    await future.investigateAll('cage');
    const p1 = await future.draft(MINE_PAPER[spec.mine]);
    await future.review(p1);
    await future.submit(p1);
    await pastSeat.waitFor((v) => v.grant !== null, '1장 기능 부여');
    if (spec.mine === 'A') await past.useFn('capture', stand1.id);
    else {
      await past.useFn('takeEmber');
      await past.walkTo(past.nodeWith('mark').id);
      await past.useFn('releaseBird');
    }
    await past.walkTo(past.platformForMark().id);
    await past.act('pressGate', {});
    await futureSeat.waitFor((v) => phaseOf(v) === 'gate', '1장 관문(미래)');
    await future.advance();

    // ── 2장 · 종루 ──
    await pastSeat.waitFor((v) => chapterOf(v) === 'belfry' && phaseOf(v) === 'explore', '2장 탐색');
    if (spec.mine === 'A') {
      // 지난 지층의 빚: 새장의 어둠을 풀어 준다(관문 전에 회수)
      await past.walkTo(spec.release?.at ?? 'yard');
      await past.act('resolveDebt', { op: 'releaseDarkness' });
    }
    let stand2;
    if (spec.belfry === 'C') {
      stand2 = past.nodeWith('frame', { stand: true });
      await past.walkTo(stand2.id);
      await past.act('makeTrace', { actionId: 'hangAndStrike' });
    } else {
      await past.act('makeTrace', { actionId: 'polishInner' });
      stand2 = past.nodeWith('sunbeam', { stand: true });
      await past.walkTo(stand2.id);
    }
    await past.act('placeOnStand');
    await futureSeat.waitFor((v) => v.museum.some((a) => a.id === 'plate' && a.excavated), '2장 청동판 출토');
    if (spec.mine === 'B') {
      // 탄 자국 빚: 벽돌 윗면 → 가리킨 면
      await future.investigate('brick', 'top');
      const arrow = future.mustEvidence('burn_arrow@top');
      const brick = future.artifact('brick')!;
      const face = brick.faces.filter((f) => f.id !== 'top' && f.id !== 'site').find((f) => arrow.label.includes(f.name));
      if (!face) throw new Error(`탄 자국 문장에서 면을 읽지 못했다: ${arrow.label}`);
      await future.investigate('brick', face.parts[0]!.id);
    }
    await future.investigateAll('plate');
    const p2 = await future.draft(BELFRY_PAPER[spec.belfry]);
    await future.review(p2);
    await future.submit(p2);
    await pastSeat.waitFor((v) => v.grant !== null, '2장 기능 부여');
    if (spec.belfry === 'C') await past.useFn('resonate');
    else await past.useFn('reflect', past.nodeWith('slit').id);
    await past.walkTo(past.nodeWith('levers').id);
    await past.act('pressGate', { choice: past.leverChoice() });
    await futureSeat.waitFor((v) => phaseOf(v) === 'gate', '2장 관문(미래)');
    await past.advance();

    // ── 3장 · 정원 — 관문 직전까지 ──
    await pastSeat.waitFor((v) => chapterOf(v) === 'garden' && phaseOf(v) === 'explore', '3장 탐색');
    let stand3;
    if (spec.garden === 'E') {
      await past.walkTo(past.nodeWith('well').id);
      await past.act('makeTrace', { actionId: 'scoopWater' });
      stand3 = past.nodeWith('buoy', { stand: true });
      await past.walkTo(stand3.id);
    } else {
      stand3 = past.nodeWith('filter_gate', { stand: true });
      await past.walkTo(stand3.id);
      await past.act('makeTrace', { actionId: 'pourSilt' });
    }
    await past.act('placeOnStand');
    await futureSeat.waitFor((v) => v.museum.some((a) => a.id === 'bowl' && a.excavated), '3장 그릇 출토');
    await future.investigateAll('bowl');
    const p3 = await future.draft(GARDEN_PAPER[spec.garden]);
    await future.review(p3);
    await future.submit(p3);
    await pastSeat.waitFor((v) => v.grant !== null, '3장 기능 부여');
    if (spec.garden === 'E') {
      const well = past.nodeWith('well');
      for (let i = 0; i < 2; i++) {
        await past.walkTo(well.id);
        await past.useFn('scoop');
        await past.walkTo(stand3.id);
        await past.useFn('pour');
      }
    } else {
      await past.useFn('filter', stand3.id);
    }
    const pattern = past.revealed('pattern');
    await past.walkTo(past.nodeWith('signal_posts').id);
    const choice = past.postChoice();
    const gate = past.v.actions
      .filter((a) => a.type === 'pressGate')
      .map((a) => ({ label: a.label, payload: a.payload, enabled: a.enabled, reason: a.reason ?? null }));
    if (phaseOf(past.v) !== 'trial') throw new Error(`3장 단계가 trial 이 아니다: ${phaseOf(past.v)}`);
    const trialEvents = past.v.trial.events.slice();
    const tickets = {
      past: { gameId: pastSeat.gameId, roomId: pastSeat.roomId, roomCode: pastSeat.roomCode, seatId: pastSeat.seatId, reconnectKey: pastSeat.reconnectKey },
      future: { gameId: futureSeat.gameId, roomId: futureSeat.roomId, roomCode: futureSeat.roomCode, seatId: futureSeat.seatId, reconnectKey: futureSeat.reconnectKey },
    };
    await Promise.allSettled([pastSeat.close(), futureSeat.close()]);
    const out = {
      ok: true,
      route: routeId,
      roomCode: room.roomCode,
      tickets,
      gate,
      choice,
      pattern,
      position: past.position,
      trialEvents,
      commands: { past: pastSeat.sent, future: futureSeat.sent },
      ms: Date.now() - t0,
    };
    process.stdout.write(`${JSON.stringify(out)}\n`);
  } catch (e) {
    await Promise.allSettled([pastSeat.close(), futureSeat.close()]);
    process.stdout.write(`${JSON.stringify({ ok: false, route: routeId, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 })}\n`);
    process.exitCode = 1;
  }
}

void main();
