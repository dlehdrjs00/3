/**
 * C4 — 되감기·고착·재접속·정보 분리.
 *  (a) 시험 중 어둠을 담고(불씨를 쓰고) 되감기 → 자원량·빚이 시험 시작 상태로 보존, 빚 중복 적립 없음
 *  (b) 관문을 넘은 뒤 옛 버전(expectedVersion) 명령·옛 논문 재제출 → stale / already_fixed 거부
 *  (c) 확정 직후 재접속(resume) → 전시·보상 중복 없음, 같은 commandId 재전송은 처음 영수증(duplicate),
 *      각 좌석이 받은 **모든 원문 메시지**에 상대 비공개 상태가 없다.
 * 비밀 값은 서버 상태를 직접 보지 않고 과거 뷰에 드러난 값(revealed)을 기준으로 미래 원문을 뒤진다.
 * 실제 서버(port:0, ':memory:' SQLite) + WebSocket.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo, type View } from '../helpers/wsDuo.ts';
import { WebSocket as NodeWebSocket } from 'ws';
import { RoomClient } from '../../apps/client/src/net/roomClient.ts';
import { ServerError, WsSeat } from '../helpers/wsSeat.ts';
import {
  FUTURE_ONLY_KEYS,
  MINE_SENTENCE,
  PAST_ONLY_KEYS,
  findLeaks,
  mineToTrial,
  playAll,
  secretNeedles,
} from '../helpers/wsRoutes.ts';

let server: RunningServer;
const dump: Record<string, unknown> = {};
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
  if (process.env.ACC_DUMP_DIR) writeFileSync(`${process.env.ACC_DUMP_DIR}/c4.json`, JSON.stringify(dump, null, 2));
});

/** 미래에게 보이면 안 되는 1장 칸 이름(받침대 출토 맥락 문장에 드는 '어두운 갈림길'은 설계상 증거라 제외 — DESIGN §15) */
const MINE_PAST_ONLY_NODES = ['갱도 입구', '화로 방', '좁은 통로', '세모 발판', '동그라미 발판', '네모 발판'];
const BELFRY_PAST_ONLY_NODES = ['나선 계단', '레버 벽'];
const GARDEN_PAST_ONLY_NODES = ['정원 문', '마른 화단', '신호대'];

function platformFor(d: Duo): string {
  const rev = d.revealed('mark')!;
  expect(rev).toBeTruthy();
  return d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!.id;
}

describe('C4 되감기·고착·재접속·정보 분리', () => {
  it('C4-a 어둠 경로: 시험 중 어둠을 담고 되감기 ×2 → 칸 어둠·새장·흔적·드러난 표식 복원, 빚은 관문 때 한 번만', async () => {
    const d = await Duo.start(server);
    const obs: Record<string, unknown> = {};
    try {
      await mineToTrial(d, 'A');
      const startPos = d.pv().map.position;
      const before = { crossroads: d.node('crossroads').darkness, tunnel: d.node('tunnel').darkness, contents: d.contents('darkness') };
      expect(before).toEqual({ crossroads: 1, tunnel: 1, contents: 0 });
      for (let i = 1; i <= 2; i++) {
        await d.useFn('capture', 'crossroads');
        expect(d.contents('darkness')).toBe(1);
        expect(d.node('crossroads').darkness).toBe(0);
        expect(d.revealed('mark')).toBeTruthy();
        expect(d.pv().hand.find((h) => h.id === 'cage')!.traces.map((t) => t.key)).toContain('dark_residue@inner');
        expect(d.pv().trial.events.length).toBeGreaterThan(0);
        // 미래가 시험 중 새 흔적을 조사 → 되감기 뒤에는 '현재 지층에 없는 증거'(인용 불가)
        await d.investigate('cage', 'inner');
        const residue = d.fv().evidence.find((e) => e.key === 'dark_residue@inner');
        expect(residue?.present).toBe(true);
        await d.act('past', 'resetTrial');
        expect(d.pv().map.position).toBe(startPos);
        expect(d.contents('darkness')).toBe(0);
        expect(d.node('crossroads').darkness).toBe(1);
        expect(d.node('tunnel').darkness).toBe(1);
        expect(d.pv().revealed).toEqual([]);
        expect(d.pv().hand.find((h) => h.id === 'cage')!.traces.map((t) => t.key)).not.toContain('dark_residue@inner');
        expect(d.pv().trial).toEqual({ active: true, resets: i, events: [] });
        expect(d.pv().grant!.chargesLeft).toBe(1);
        expect(d.pv().layers).toEqual([]);
        const gone = d.fv().evidence.find((e) => e.id === residue!.id)!;
        expect(gone.present).toBe(false);
        expect(gone.label).toContain('현재 지층에 없는 증거');
        expect(d.fv().museum.find((m) => m.id === 'cage')!.faces.flatMap((f) => f.parts).find((p) => p.id === 'inner')!.changed).toBe(true);
      }
      await d.useFn('capture', 'crossroads');
      await d.walkTo(platformFor(d));
      await d.act('past', 'pressGate', {});
      expect(d.phase()).toBe('gate');
      // 빚: 관문 통과 때 한 번만, 담긴 어둠 1 단위
      expect(d.pv().layers[0]!.debts.length).toBe(1);
      expect(d.fv().layers[0]!.debts.map((x) => x.kind)).toEqual(['release_darkness']);
      expect(d.fv().layers[0]!.debts[0]!.data).toEqual({}); // 미래 투영은 빚 data 를 비운다
      expect(d.fv().layers[0]!.resourcesAfter).toEqual({});
      await d.act('past', 'advance');
      expect(d.chapter()).toBe('belfry');
      expect(d.pv().debts.map((x) => `${x.kind}:${x.status}`)).toEqual(['release_darkness:open']);
      const cage = d.pv().hand.find((h) => h.id === 'cage')!;
      expect(cage.contents).toEqual([{ kind: 'darkness', label: expect.any(String), amount: 1 }]);
      obs.A = { resets: 2, belfryDebts: d.pv().debts, cageContents: cage.contents };
    } finally {
      await d.close();
    }

    // 불의 혼 경로: 불씨 자원량
    const b = await Duo.start(server);
    try {
      await mineToTrial(b, 'B');
      expect(b.resource('embers')).toBe(2);
      await b.useFn('takeEmber');
      expect(b.resource('embers')).toBe(1);
      await b.act('past', 'resetTrial');
      expect(b.resource('embers')).toBe(2);
      expect(b.contents('ember')).toBe(0);
      await b.useFn('takeEmber');
      await b.walkTo('crossroads');
      await b.useFn('releaseBird');
      expect(b.revealed('mark')).toBeTruthy();
      await b.act('past', 'resetTrial');
      expect(b.resource('embers')).toBe(2);
      expect(b.pv().map.position).toBe('furnace');
      expect(b.pv().revealed).toEqual([]);
      await b.useFn('takeEmber');
      await b.walkTo('crossroads');
      await b.useFn('releaseBird');
      await b.walkTo(platformFor(b));
      await b.act('past', 'pressGate', {});
      // 실제로 쓴 불씨 하나만 차감 — 되감은 두 번은 남지 않는다
      expect(b.resource('embers')).toBe(1);
      expect(b.fv().layers[0]!.debts.map((x) => x.kind)).toEqual(['burn_mark']);
      expect(b.fv().layers[0]!.resourcesAfter).toEqual({});
      await b.act('future', 'advance');
      expect(b.pv().debts.map((x) => `${x.kind}:${x.status}`)).toEqual(['burn_mark:open']);
      expect(b.fv().museum.filter((m) => m.id === 'brick').length).toBe(1);
      obs.B = { embersAfterGate: 1, belfryDebts: b.pv().debts };
    } finally {
      await b.close();
    }
    dump.a = obs;
  });

  it('C4-b 관문을 넘은 뒤 옛 버전 명령은 stale(최신 뷰 동봉), 옛 논문 재제출·재심사·고쳐 쓰기는 already_fixed', async () => {
    const d = await Duo.start(server);
    const obs: Record<string, unknown> = {};
    try {
      const pid = await mineToTrial(d, 'A');
      await d.useFn('capture', 'crossroads');
      await d.walkTo(platformFor(d));
      const oldVersion = d.version();
      await d.act('past', 'pressGate', {});
      const now = d.version();
      expect(now).toBe(oldVersion + 1);

      // 옛 버전 — 두 좌석 모두 stale + 그 좌석의 최신 뷰
      const sp = await d.send('past', 'move', { to: 'crossroads' }, { expectedVersion: oldVersion });
      expect(sp.receipt.status).toBe('stale');
      expect(sp.receipt.error?.code).toBe('stale');
      expect(sp.version).toBe(now);
      expect((sp.view as { role: string }).role).toBe('past');
      expect((sp.view as { common: { chapter: { phase: string } } }).common.chapter.phase).toBe('gate');
      const tpl = { artifactId: 'cage', rawText: MINE_SENTENCE.B, title: '', meaning: null, citedEvidenceIds: [], paperId: pid };
      const sf = await d.send('future', 'draftPaper', tpl, { expectedVersion: oldVersion });
      expect(sf.receipt.status).toBe('stale');
      expect((sf.view as { role: string }).role).toBe('future');
      expect(sf.version).toBe(now);
      expect(d.version()).toBe(now);

      // 최신 버전이라도 고착된 논문·관문은 already_fixed
      const msgs: string[] = [];
      msgs.push(await d.expectReject('future', 'submitPaper', { paperId: pid }, 'already_fixed'));
      msgs.push(await d.expectReject('future', 'reviewPaper', { paperId: pid }, 'already_fixed'));
      msgs.push(await d.expectReject('future', 'draftPaper', tpl, 'already_fixed'));
      msgs.push(await d.expectReject('future', 'requestRevision', {}, 'already_fixed'));
      msgs.push(await d.expectReject('past', 'pressGate', {}, 'already_fixed'));
      // 다음 장에서도 이전 장 논문은 바꿀 수 없다
      await d.act('future', 'advance');
      expect(d.chapter()).toBe('belfry');
      msgs.push(await d.expectReject('future', 'submitPaper', { paperId: pid }, 'already_fixed'));
      msgs.push(await d.expectReject('future', 'reviewPaper', { paperId: pid }, 'already_fixed'));
      msgs.push(await d.expectReject('future', 'draftPaper', { ...tpl, artifactId: 'plate' }, 'already_fixed'));
      // 전시·지층은 그대로 하나
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed').length).toBe(1);
      expect(d.fv().layers.length).toBe(1);
      expect(d.fv().layers[0]!.paper.rawText).toBe(MINE_SENTENCE.A);
      obs.stale = { past: sp.receipt, future: sf.receipt };
      obs.alreadyFixed = msgs;
      dump.b = obs;
    } finally {
      await d.close();
    }
  });

  it('C4-c 확정 직후 재접속 → 같은 좌석 최신 뷰, 같은 commandId 재전송은 처음 영수증, 전시·보상 중복 없음, 원문 누출 없음', async () => {
    const d = await Duo.start(server);
    const obs: Record<string, unknown> = {};
    const TITLE = '갱도의 밤 그릇';
    try {
      await mineToTrial(d, 'A', { title: TITLE });
      await d.useFn('capture', 'crossroads');
      const mark = d.revealed('mark')!;
      const plat = platformFor(d);
      await d.walkTo(plat);
      const gateCmd = 'gate-press-once';
      const expected = d.version();
      const first = await d.send('past', 'pressGate', {}, { commandId: gateCmd, expectedVersion: expected });
      expect(first.receipt.status).toBe('committed');
      const vGate = first.version;
      expect(vGate).toBe(expected + 1);

      // 확정 직후 두 좌석 모두 끊었다가 서버 발급 재접속 키로 복귀
      const pastKey = d.past.ticket!.reconnectKey;
      const rp = await d.reconnect('past', server);
      const rf = await d.reconnect('future', server);
      expect(rp.seatId).toBe('past');
      expect(rf.seatId).toBe('future');
      expect(rp.roomId).toBe(d.roomId);
      expect(rp.reconnectKey).toBe(pastKey);
      expect(rp.version).toBe(vGate);
      expect(rf.version).toBe(vGate);
      expect(d.phase('past')).toBe('gate');
      expect(d.phase('future')).toBe('gate');
      expect(d.pv().layers.length).toBe(1);
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed').length).toBe(1);
      await d.past.ping();
      expect(d.past.presence).toEqual({ past: { claimed: true, connected: true }, future: { claimed: true, connected: true } });

      // 같은 commandId 재전송(옛 expectedVersion 그대로) → 버전 검사보다 먼저 처음 영수증
      const dup = await d.send('past', 'pressGate', {}, { commandId: gateCmd, expectedVersion: expected });
      expect(dup.receipt.duplicate).toBe(true);
      expect(dup.receipt.status).toBe('committed');
      expect(dup.receipt.version).toBe(vGate);
      expect(dup.receipt.commandId).toBe(gateCmd);
      expect(dup.version).toBe(vGate);
      const futureViewsBefore = d.future.messages.filter((m) => m.t === 'view').length;
      await d.future.ping();
      expect(d.future.messages.filter((m) => m.t === 'view').length).toBe(futureViewsBefore);
      // 새 commandId 로 다시 누르면 already_fixed
      await d.expectReject('past', 'pressGate', {}, 'already_fixed');
      expect(d.version()).toBe(vGate);
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed').length).toBe(1);
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed')[0]!.title).toBe(TITLE);

      // 방 코드는 좌석 소유권이 아니다 / 틀린 키로는 복귀 불가
      const intruder = await WsSeat.open(server.wsUrl);
      try {
        await expect(intruder.join(d.roomCode, 'past')).rejects.toMatchObject({ code: 'seat_taken' });
        await expect(intruder.join(d.roomCode, 'future')).rejects.toMatchObject({ code: 'seat_taken' });
        await expect(
          intruder.resume({ ...d.past.ticket!, reconnectKey: d.future.ticket!.reconnectKey }),
        ).rejects.toBeInstanceOf(ServerError);
        await expect(intruder.resume({ ...d.past.ticket!, reconnectKey: 'x'.repeat(43) })).rejects.toMatchObject({
          code: 'bad_reconnect_key',
        });
        // 게임별 네임스페이스: 같은 방 코드라도 다른 gameId 로는 찾을 수 없다
        const nsReq = 'ns-probe';
        const nsReply = intruder.waitFor((m) => (m as { reqId?: string }).reqId === nsReq);
        intruder.sendRaw({ t: 'join', reqId: nsReq, gameId: 'other-game', roomCode: d.roomCode, seatId: 'past' });
        expect(await nsReply).toMatchObject({ t: 'error', code: 'unknown_game' });
        // 침입 소켓은 아무 뷰도 받지 못했다
        expect(intruder.messages.filter((m) => m.t === 'view' || m.t === 'joined' || m.t === 'receipt')).toEqual([]);
      } finally {
        await intruder.close();
      }

      // ── 정보 분리: 각 좌석이 받은 모든 원문(재접속 전후 소켓 전부) ──
      const fraw = d.rawOf('future');
      const praw = d.rawOf('past');
      const markNeedles = secretNeedles(mark);
      expect(markNeedles.length).toBe(3);
      // 대조군: 과거 원문에는 드러난 표식이, 미래 원문에는 자기 논문 원문·제목이 있다(검사 문자열이 유효함)
      expect(praw.some((t) => t.includes(mark.symbol))).toBe(true);
      expect(praw.some((t) => t.includes(mark.valueLabel))).toBe(true);
      expect(fraw.some((t) => t.includes(MINE_SENTENCE.A))).toBe(true);
      expect(fraw.some((t) => t.includes(TITLE))).toBe(true);
      expect(findLeaks(praw, PAST_ONLY_KEYS).length, '대조군: 과거 원문에는 과거 전용 키가 있다').toBeGreaterThan(0);
      expect(findLeaks(fraw, FUTURE_ONLY_KEYS).length, '대조군: 미래 원문에는 미래 전용 키가 있다').toBeGreaterThan(0);
      // 미래 소켓: 비밀 표식 값(기호·이름·원값), 과거 위치 칸 이름, 과거 전용 키
      const allMarks = ['▲', '●', '■', '"tri"', '"cir"', '"sq"'];
      const fLeaks = findLeaks(fraw, [...new Set([...markNeedles, ...allMarks, ...MINE_PAST_ONLY_NODES, ...PAST_ONLY_KEYS])]);
      expect(fLeaks, JSON.stringify(fLeaks.slice(0, 3))).toEqual([]);
      // 과거 소켓: 논문 원문·제목·인용 증거·심사서·조사 목록·전시
      const pLeaks = findLeaks(praw, [MINE_SENTENCE.A, TITLE, '빗장은 바깥에서 걸고', ...FUTURE_ONLY_KEYS]);
      expect(pLeaks, JSON.stringify(pLeaks.slice(0, 3))).toEqual([]);
      // 중복 판정은 좌석별: 미래가 같은 commandId 를 써도 과거 영수증이 돌아오지 않고 새로 처리된다
      const cross = await d.send('future', 'advance', {}, { commandId: gateCmd });
      expect(cross.receipt.status).toBe('committed');
      expect(cross.receipt.duplicate).toBeUndefined();
      expect(cross.receipt.seatId).toBe('future');
      expect(d.chapter()).toBe('belfry');
      obs.reconnect = { vGate, dupReceipt: dup.receipt, resumedVersion: rp.version, platform: plat, mark, crossSeat: cross.receipt };
      obs.rawCounts = { future: fraw.length, past: praw.length };
      obs.needles = { future: [...markNeedles, ...MINE_PAST_ONLY_NODES, ...PAST_ONLY_KEYS], past: [MINE_SENTENCE.A, TITLE, ...FUTURE_ONLY_KEYS] };
      dump.c = obs;
    } finally {
      await d.close();
    }
  });

  it('C4-e 제출 전에 과거가 새 흔적을 남기면 심사서가 낡음 표시 → 제출 거부(stale_review) → 다시 조사·심사 뒤 제출', async () => {
    const d = await Duo.start(server);
    try {
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      const pid = await d.draft({ rawText: MINE_SENTENCE.A, keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
      const reviewed = await d.review(pid);
      expect(reviewed.status).toBe('reviewed');
      expect(reviewed.canSubmit).toBe(true);
      const stampBefore = d.fv().museum.find((m) => m.id === 'cage')!.stamp;
      // 과거: 심사 뒤 바깥에도 문지른다 → 유물 지층 버전·도장 상승
      await d.act('past', 'makeTrace', { actionId: 'rubWickOuter' });
      const cage = d.fv().museum.find((m) => m.id === 'cage')!;
      expect(cage.stamp).toBeGreaterThan(stampBefore);
      expect(cage.faces.flatMap((f) => f.parts).find((p) => p.id === 'outer')!.changed).toBe(true);
      const stale = d.paper(pid);
      expect(stale.status).toBe('stale');
      expect(stale.reviewStale).toBe(true);
      expect(stale.canSubmit).toBe(false);
      const msg = await d.expectReject('future', 'submitPaper', { paperId: pid }, 'stale_review');
      expect(d.pv().grant).toBeNull();
      await d.investigate('cage', 'outer');
      const again = await d.review(pid);
      expect(again.status).toBe('reviewed');
      await d.submit(pid);
      expect(d.pv().grant?.functionId).toBe('dark_contain');
      dump.e = { staleMessage: msg, stampBefore, stampAfter: cage.stamp };
    } finally {
      await d.close();
    }
  });

  it('C4-f 동시 전송: 두 좌석이 같은 버전으로 보내면 하나만 커밋, 같은 좌석 두 소켓의 같은 commandId 는 한 번만 커밋(전시 하나)', async () => {
    const d = await Duo.start(server);
    try {
      await mineToTrial(d, 'A');
      // ① 두 좌석이 같은 expectedVersion 으로 동시에
      const v = d.version();
      const [a, b] = await Promise.all([
        d.past.cmd('move', { to: 'tunnel' }, { expectedVersion: v }),
        d.future.cmd('sendHint', { hintId: 'open' }, { expectedVersion: v }),
      ]);
      const statuses = [a.receipt.status, b.receipt.status].sort();
      expect(statuses).toEqual(['committed', 'stale']);
      await d.past.waitVersion(v + 1);
      await d.future.waitVersion(v + 1);
      expect(d.version()).toBe(v + 1);
      if (d.pv().map.position !== 'crossroads') await d.walkTo('crossroads');

      await d.useFn('capture', 'crossroads');
      const rev = d.revealed('mark')!;
      await d.walkTo(d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!.id);
      // ② 같은 과거 좌석에 소켓 하나 더(탭 두 개) — 같은 commandId 를 동시에
      const twin = await WsSeat.open<View>(server.wsUrl);
      d.sockets.past.push(twin);
      await twin.resume(d.past.ticket!);
      const vg = d.version();
      expect(twin.version).toBe(vg);
      const [p1, p2] = await Promise.all([
        d.past.cmd('pressGate', {}, { commandId: 'twin-gate', expectedVersion: vg }),
        twin.cmd('pressGate', {}, { commandId: 'twin-gate', expectedVersion: vg }),
      ]);
      const committed = [p1, p2].filter((x) => x.receipt.status === 'committed');
      expect(committed.length).toBe(2);
      expect(committed.filter((x) => x.receipt.duplicate === true).length).toBe(1);
      expect(p1.receipt.version).toBe(vg + 1);
      expect(p2.receipt.version).toBe(vg + 1);
      // ③ 다른 commandId, 옛 버전 → stale
      const late = await twin.cmd('pressGate', {}, { commandId: 'twin-gate-2', expectedVersion: vg });
      expect(late.receipt.status).toBe('stale');
      await d.future.waitVersion(vg + 1);
      expect(d.future.version).toBe(vg + 1);
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed').length).toBe(1);
      expect(d.fv().layers.length).toBe(1);
      dump.f = { sameVersion: statuses, twin: [p1.receipt, p2.receipt], late: late.receipt };
    } finally {
      await d.close();
    }
  });

  it('C4-g 실제 클라이언트 RoomClient: 관문 명령 직후 연결이 끊겨 영수증을 못 받아도, 자동 재접속·같은 commandId 재전송으로 한 번만 커밋', async () => {
    const d = await Duo.start(server);
    const client = new RoomClient<View>(server.wsUrl, NodeWebSocket as unknown as typeof globalThis.WebSocket);
    try {
      await mineToTrial(d, 'A');
      await d.useFn('capture', 'crossroads');
      await d.walkTo(platformFor(d));
      const vBefore = d.version();
      // 같은 과거 좌석을 클라이언트 코드로 한 번 더 연다(탭 두 개)
      await client.resume(d.past.ticket!);
      expect(client.version).toBe(vBefore);
      const sent = client.send('pressGate', {}, { commandId: 'client-gate' });
      // 명령은 이미 소켓에 쓰였다 — 영수증이 오기 전에 연결을 끊는다(망 끊김 흉내)
      (client as unknown as { ws: NodeWebSocket }).ws.terminate();
      const res = await sent; // 재접속(백오프 0.5초) → resume → 같은 commandId 재전송
      expect(res.receipt.status).toBe('committed');
      expect(res.receipt.commandId).toBe('client-gate');
      expect(res.receipt.version).toBe(vBefore + 1);
      expect(res.version).toBe(vBefore + 1);
      expect(client.connState).toBe('open');
      await d.future.waitVersion(vBefore + 1);
      await d.past.waitVersion(vBefore + 1);
      await d.future.ping();
      expect(d.version()).toBe(vBefore + 1);
      expect(d.fv().exhibits.filter((x) => x.status === 'fixed').length).toBe(1);
      expect(d.fv().layers.length).toBe(1);
      dump.g = { duplicate: res.receipt.duplicate === true, receipt: res.receipt, vBefore };
    } finally {
      client.close();
      await d.close();
    }
  });

  it('C4-d 세 장 전체(경로 BDF, 잘못 쓰기·되감기 포함): 장마다 미래 원문에 그 장 비밀 값·과거 위치가, 과거 원문에 논문이 없다', async () => {
    const d = await Duo.start(server);
    try {
      const TITLE = '불새를 모신 쇠살';
      const log = await playAll(d, ['B', 'D', 'F'], { wrong: true, title: TITLE });
      const fraw = d.rawOf('future');
      const praw = d.rawOf('past');
      const at = log.futureRawAt;
      // 1장 구간(2장 진입 전까지): 표식 — 2장 탄 자국 벽돌은 설계상 1장 표식을 증거로 드러낸다(DESIGN §6)
      const ch1 = fraw.slice(0, at.belfry);
      const ch2 = fraw.slice(at.belfry, at.garden);
      const ch3 = fraw.slice(at.garden, at.gardenGate);
      const beforeEnd = fraw.slice(0, at.gardenGate);
      const leaks = [
        ...findLeaks(ch1, [...secretNeedles(log.mark), '▲', '●', '■', ...MINE_PAST_ONLY_NODES]),
        ...findLeaks(ch2, [...secretNeedles(log.latch), 'Ⅰ', 'Ⅱ', 'Ⅲ', ...BELFRY_PAST_ONLY_NODES]),
        ...findLeaks(ch3, [...secretNeedles(log.pattern), ...GARDEN_PAST_ONLY_NODES]),
        ...findLeaks(beforeEnd, ['★', '◆', '✚', 'Ⅰ', 'Ⅱ', 'Ⅲ', ...PAST_ONLY_KEYS]),
      ];
      expect(leaks, JSON.stringify(leaks.slice(0, 3))).toEqual([]);
      // 대조군: 과거 원문에는 장마다 드러난 값이 실제로 있다 / 2장 벽돌 맥락은 설계상 1장 표식 이름을 미래에게 증거로 준다
      for (const rev of [log.mark!, log.latch!, log.pattern!]) expect(praw.some((t) => t.includes(rev.symbol))).toBe(true);
      expect(ch2.some((t) => t.includes(log.mark!.valueLabel))).toBe(true);
      // 과거 원문(도록 공개 전): 미래의 문장·제목·인용·심사서
      const pBefore = praw.slice(0, log.pastRawAt.gardenGate);
      const pLeaks = findLeaks(pBefore, [MINE_SENTENCE.B, TITLE, '해를 자르는 판', ...FUTURE_ONLY_KEYS]);
      expect(pLeaks, JSON.stringify(pLeaks.slice(0, 3))).toEqual([]);
      // 끝난 뒤에는 도록으로 두 좌석 모두에 전시가 공개된다(설계)
      expect(praw.slice(log.pastRawAt.gardenGate).some((t) => t.includes(TITLE))).toBe(true);
      dump.d = { route: 'BDF', rawCounts: { future: fraw.length, past: praw.length }, at, pastAt: log.pastRawAt };
    } finally {
      await d.close();
    }
  });
});
