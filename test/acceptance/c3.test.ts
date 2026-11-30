/**
 * C3 — 한 사람만으로는 관문이 열리지 않는다.
 *  (a) 미래만 제출을 반복(과거는 흔적·받침대까지만, 기능 사용·관문 없음) → 관문 미통과
 *  (b) 과거만 관문을 누름(승인 없음) → 거절·미통과
 *  과거가 새 흔적과 사용 위치를, 미래가 해석을 골라야만 통과한다.
 * 실제 서버(port:0, ':memory:' SQLite) + WebSocket.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import { MINE_SENTENCE } from '../helpers/wsRoutes.ts';

let server: RunningServer;
const dump: Record<string, unknown> = {};
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
  if (process.env.ACC_DUMP_DIR) writeFileSync(`${process.env.ACC_DUMP_DIR}/c3.json`, JSON.stringify(dump, null, 2));
});

const KEYS_A = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

/** 관문이 열리지 않았음: 두 좌석 뷰 모두 지층 기록·확정 전시 없음 */
function expectGateClosed(d: Duo) {
  expect(d.phase()).not.toBe('gate');
  expect(d.phase()).not.toBe('ended');
  expect(d.pv().layers).toEqual([]);
  expect(d.fv().layers).toEqual([]);
  expect(d.fv().exhibits.filter((x) => x.status === 'fixed')).toEqual([]);
}

describe('C3 한 역할만으로는 관문이 열리지 않는다 — 과거의 흔적·사용 위치와 미래의 해석이 모두 필요', () => {
  it('C3-a 미래만 제출을 반복 → 관문 미통과 (미래에게는 관문·기능 명령이 없고, 보내도 wrong_role)', async () => {
    const d = await Duo.start(server);
    const notes: string[] = [];
    try {
      // 과거: 흔적 + 받침대까지만
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      const pid = await d.draft({ rawText: MINE_SENTENCE.A, keys: KEYS_A });
      // 미래 행동 목록에는 관문·기능 사용이 아예 없다
      for (const t of ['pressGate', 'useFunction', 'resetTrial', 'move', 'makeTrace']) expect(d.findAll('future', t)).toEqual([]);

      for (let round = 1; round <= 3; round++) {
        await d.reviewAndSubmit(pid);
        expect(d.pv().grant?.functionId).toBe('dark_contain');
        // 같은 논문 다시 제출 → 거부(이미 시험 중)
        const again = await d.send('future', 'submitPaper', { paperId: pid });
        expect(again.receipt.status).toBe('rejected');
        notes.push(`round ${round} 재제출: ${again.receipt.error?.code} ${again.receipt.error?.message}`);
        // 미래가 과거 명령을 보내도 좌석 세션이 미래라 거부
        notes.push(`pressGate: ${await d.expectReject('future', 'pressGate', {}, 'wrong_role')}`);
        await d.expectReject('future', 'useFunction', { op: 'capture', target: 'crossroads' }, 'wrong_role');
        expectGateClosed(d);
        expect(d.phase()).toBe('trial');
        // 가설 수정 요청 → 다시 제출 (반복)
        await d.act('future', 'requestRevision');
        expect(d.pv().grant).toBeNull();
        expect(d.paper(pid).status).toBe('revising');
      }
      // 미래가 할 수 있는 모든 것을 다 해도 지층은 고착되지 않는다
      expectGateClosed(d);
      expect(d.pv().reviewSignal.state).not.toBe('none');
      dump.a = notes;
    } finally {
      await d.close();
    }
  });

  it('C3-a2 과거가 새 흔적을 남기지 않으면 미래가 아무리 써도 승인되지 않는다 — 장소만으로 동적 흔적을 대신할 수 없다', async () => {
    const d = await Duo.start(server);
    try {
      // 과거: 흔적 없이 받침대에만 둔다
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      expect(d.fv().evidence.some((e) => e.kind === 'trace')).toBe(false);
      const reasons: string[] = [];
      for (const route of ['A', 'B'] as const) {
        const pid = await d.draft({ rawText: MINE_SENTENCE[route], keys: ['cage.form.latched_hollow', 'ctx.mine.crossroads'] });
        const p = await d.review(pid);
        expect(p.review!.verdict).toBe('rejected');
        expect(p.review!.missing.some((m) => m.kind === 'trace')).toBe(true);
        // A: 갈림길 맥락은 어둠 담기의 관련 맥락 → "장소만으로…" / B: 불의 혼에는 무관한 맥락 → 흔적 근거 없음
        if (route === 'A') expect(p.review!.reasons).toContain('장소만으로 동적 흔적을 대신할 수 없다');
        else expect(p.review!.reasons.join(' ')).toContain('동적 흔적 근거가 없다');
        await d.expectReject('future', 'submitPaper', { paperId: pid }, 'not_approved');
        reasons.push(...p.review!.reasons, ...p.review!.nextActions);
      }
      expectGateClosed(d);
      // 미래는 제한 채널로 동작 힌트만 보낼 수 있다(명사·위치 없음)
      await d.act('future', 'sendHint', { hintId: 'rub' });
      const hint = d.pv().hints.at(-1)!;
      expect(hint.label).toBe('문지르기');
      expect(Object.keys(hint).sort()).toEqual(['hintId', 'icon', 'id', 'label', 'tick']);
      // 과거가 실제로 흔적을 남겨야 승인된다
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.investigate('cage', 'inner');
      const pid = d.fv().papers[0]!.id;
      await d.draft({ paperId: pid, rawText: MINE_SENTENCE.A, keys: KEYS_A });
      await d.reviewAndSubmit(pid);
      expect(d.pv().grant?.functionId).toBe('dark_contain');
      dump.a2 = reasons;
    } finally {
      await d.close();
    }
  });

  it('C3-b 과거만 관문을 누름(승인 없음) → 모든 단계·모든 발판에서 no_function, 과거는 논문 명령도 못 보낸다', async () => {
    const d = await Duo.start(server);
    const msgs: string[] = [];
    try {
      const pressAll = async () => {
        const g = d.find('past', 'pressGate')!;
        expect(g.enabled).toBe(false);
        msgs.push(`${d.phase()}@${d.pv().map.position}: ${await d.expectReject('past', 'pressGate', {}, 'no_function')}`);
      };
      await pressAll(); // explore, 입구
      for (const plat of ['plat_tri', 'plat_cir', 'plat_sq']) {
        await d.walkTo(plat);
        await pressAll();
      }
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      expect(d.phase()).toBe('excavate');
      for (const plat of ['plat_tri', 'plat_cir', 'plat_sq']) {
        await d.walkTo(plat);
        await pressAll();
      }
      // 과거는 미래 명령을 보낼 수 없다
      const tplPayload = { artifactId: 'cage', rawText: MINE_SENTENCE.A, title: '', meaning: null, citedEvidenceIds: [] };
      await d.expectReject('past', 'draftPaper', tplPayload, 'wrong_role');
      await d.expectReject('past', 'investigate', { artifactId: 'cage', partId: 'inner' }, 'wrong_role');
      await d.expectReject('past', 'submitPaper', { paperId: 'paper.1' }, 'wrong_role');
      await d.expectReject('past', 'useFunction', { op: 'capture', target: 'crossroads' }, 'no_function');
      expectGateClosed(d);
      dump.b = msgs;
    } finally {
      await d.close();
    }
  });

  it('C3-c 둘 다 필요: 미래가 두 해석 가운데 하나를 고르고, 과거가 그 기능을 맞는 위치에서 써야 관문이 열린다', async () => {
    const d = await Duo.start(server);
    const trail: string[] = [];
    try {
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      // 두 해석이 가능한 문장 → 작성자가 고를 때까지 뜻 미확정
      const amb = '새장에 어둠과 불씨를 담아 다녔다';
      const pid = await d.draft({ rawText: amb, keys: ['cage.form.latched_hollow', 'soot@inner'] });
      const p0 = d.paper(pid);
      expect(p0.meaning).toBeNull();
      const fns = p0.parse.candidates.map((c) => c.functionId);
      expect(fns).toContain('dark_contain');
      expect(fns).toContain('fire_spirit');
      const r0 = await d.review(pid);
      expect(r0.review!.verdict).toBe('rejected');
      expect(r0.review!.nextActions).toContain('후보 가운데 하나를 고르세요');
      // 미래가 '불의 혼' 해석을 고른다
      const chosen = p0.parse.candidates.find((c) => c.functionId === 'fire_spirit')!;
      await d.draft({
        paperId: pid,
        rawText: amb,
        meaning: chosen.meaning,
        meaningSource: 'candidate',
        keys: ['cage.form.latched_hollow', 'soot@inner'],
      });
      expect(d.paper(pid).meaningSource).toBe('candidate');
      await d.reviewAndSubmit(pid);
      expect(d.pv().grant?.functionId).toBe('fire_spirit');
      // 과거: 고른 해석의 조작만 있다 — 어둠 담기는 없다
      expect(d.findAll('past', 'useFunction').some((a) => a.payload.op === 'capture')).toBe(false);
      // 과거가 위치를 잘못 고르면(불씨 없이 갈림길에서 바로 발판) 관문이 막힌다
      await d.walkTo('plat_tri');
      trail.push(await d.expectReject('past', 'pressGate', {}, 'gate_locked'));
      // 화로에서 불씨를 담고 갈림길에서 빛새를 놓아야 표식이 드러난다
      await d.walkTo('furnace');
      await d.useFn('takeEmber');
      await d.walkTo('crossroads');
      await d.useFn('releaseBird');
      const rev = d.revealed('mark')!;
      expect(rev).toBeTruthy();
      const right = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!;
      const wrong = d.pv().map.nodes.find((n) => n.id.startsWith('plat_') && n.id !== right.id)!;
      await d.walkTo(wrong.id);
      trail.push(await d.expectReject('past', 'pressGate', {}, 'gate_locked'));
      await d.walkTo(right.id);
      await d.act('past', 'pressGate', {});
      expect(d.phase()).toBe('gate');
      expect(d.fv().layers[0]!.functionId).toBe('fire_spirit');
      // 미래가 고른 해석이 고정된다(지층 기록의 의미)
      expect(d.fv().layers[0]!.paper.meaning).toEqual(chosen.meaning);
      dump.c = { candidates: p0.parse.candidates.map((c) => ({ fn: c.functionId, gloss: c.gloss })), trail, platform: right.id };
    } finally {
      await d.close();
    }
  });
});
