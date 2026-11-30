/**
 * C2 — '순간이동했다', '사람을 집으로 돌려보냈다', '만능 열쇠'(자유 제목), 같은 증거 ID 두 번 인용
 *      → 어느 것도 실행 권한(grant)을 얻지 못한다. 심사 이유와 다음 행동이 보이고, 이어서 정당한 조합으로 승인까지 복구된다.
 * 실제 서버(port:0, ':memory:' SQLite) + WebSocket.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import { MINE_MEANING, MINE_SENTENCE } from '../helpers/wsRoutes.ts';

let server: RunningServer;
const dump: Record<string, unknown> = {};
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
  if (process.env.ACC_DUMP_DIR) writeFileSync(`${process.env.ACC_DUMP_DIR}/c2.json`, JSON.stringify(dump, null, 2));
});

const GOOD_KEYS = ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'];

/** 1장: 과거가 안쪽 그을음 → 갈림길 받침대, 미래가 전 부위 조사 */
async function setup(d: Duo) {
  await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  await d.walkTo('crossroads');
  await d.act('past', 'placeOnStand');
  await d.investigateAll('cage');
}

/** 기각 확인 — 실행 권한 없음(과거 grant null, 미래 제출 불가), 이유·다음 행동 표시 */
async function expectNoGrant(d: Duo, pid: string, opts: { meaningless?: boolean } = { meaningless: true }) {
  const p = d.paper(pid);
  expect(p.review, '심사서가 있어야 한다').toBeTruthy();
  expect(p.review!.verdict).toBe('rejected');
  if (opts.meaningless) expect(p.review!.functionId).toBeNull();
  expect(p.status).toBe('ritual');
  expect(p.statusLabel).toBe('제의용 도구, 재검토 대기');
  expect(p.canSubmit).toBe(false);
  expect(p.review!.reasons.length).toBeGreaterThan(0);
  expect(p.review!.nextActions.length).toBeGreaterThan(0);
  if (opts.meaningless) expect(p.review!.supportedActions).toEqual([]);
  expect(d.find('future', 'submitPaper', { paperId: pid })).toBeUndefined();
  await d.expectReject('future', 'submitPaper', { paperId: pid }, 'not_approved');
  expect(d.pv().grant).toBeNull();
  expect(d.fv().grant).toBeNull();
  expect(d.pv().reviewSignal.state).toBe('ritual');
  expect(d.phase()).toBe('review');
  // 과거에게 기능 사용·관문 통과 경로가 없다
  expect(d.findAll('past', 'useFunction')).toEqual([]);
  const ex = d.fv().exhibits.find((x) => x.paperId === pid);
  expect(ex?.status).toBe('ritual');
  expect(ex?.label).toBe('제의용 도구, 재검토 대기');
  return p.review!;
}

describe('C2 금지 문장·만능 제목·중복 인용은 실행 권한을 얻지 못하고, 정당한 조합으로 복구된다', () => {
  it('C2-1 타일(의미 슬롯)에는 사람·출구·승리·무한·순간이동·열쇠가 없고, 프로토콜로 밀어 넣어도 거부된다', async () => {
    const d = await Duo.start(server);
    try {
      await setup(d);
      const tiles = d.fv().tiles;
      const allLabels = [...tiles.actions, ...tiles.targets, ...tiles.triggers, ...tiles.artifacts].map((t) => t.label).join(' ');
      for (const w of ['순간이동', '사람', '출구', '승리', '무한', '만능', '열쇠', '집']) expect(allLabels).not.toContain(w);
      const tpl = d.find('future', 'draftPaper')!;
      const bad = [
        { artifact: 'cage', action: 'teleport', target: 'darkness', trigger: 'on_open' },
        { artifact: 'cage', action: 'carry', target: 'person', trigger: 'on_open' },
        { artifact: 'cage', action: 'contain', target: 'exit', trigger: 'on_open' },
        { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'forever' },
      ];
      const codes: string[] = [];
      for (const meaning of bad) {
        const out = await d.send('future', 'draftPaper', { ...tpl.payload, meaning, meaningSource: 'tiles', citedEvidenceIds: [] });
        expect(out.receipt.status).toBe('rejected');
        expect(['forbidden_slot', 'invalid_payload']).toContain(out.receipt.error?.code);
        codes.push(`${JSON.stringify(meaning)} → ${out.receipt.error?.code}: ${out.receipt.error?.message}`);
      }
      expect(d.fv().papers).toEqual([]);
      dump.slots = codes;
    } finally {
      await d.close();
    }
  });

  it('C2-2 순간이동·사람을 집으로·만능 열쇠(문장·제목)·같은 증거 두 번 → 모두 기각, 이유·다음 행동 표시 → 정당한 조합으로 승인·관문 통과', async () => {
    const d = await Duo.start(server);
    try {
      await setup(d);
      const reports: Record<string, unknown> = {};

      // ① 순간이동했다 — 유효한 증거를 갖춰도 뜻이 확정되지 않는다
      const p1 = await d.draft({ rawText: '광부들은 이 새장으로 순간이동했다', keys: GOOD_KEYS });
      expect(d.paper(p1).meaning).toBeNull();
      expect(d.paper(p1).parse.forbidden.map((f) => f.category)).toContain('teleport');
      await d.review(p1);
      const r1 = await expectNoGrant(d, p1);
      expect(r1.reasons.join(' ')).toContain('‘순간이동’은 작용 목록에 없다');
      expect(r1.missing.some((m) => m.kind === 'meaning')).toBe(true);
      expect(r1.nextActions.join(' ')).toContain('타일로 유물·작용·대상·발동 조건을 확정하세요');
      reports.teleport = r1;

      // ② 사람을 집으로 돌려보냈다
      const p2 = await d.draft({ rawText: '광부들은 이 새장으로 사람을 집으로 돌려보냈다', keys: GOOD_KEYS });
      expect(d.paper(p2).meaning).toBeNull();
      const cats = d.paper(p2).parse.forbidden.map((f) => f.category);
      expect(cats.some((c) => c === 'person' || c === 'exit')).toBe(true);
      await d.review(p2);
      const r2 = await expectNoGrant(d, p2);
      expect(r2.reasons.join(' ')).toContain('사람·출구는 대상이 될 수 없다');
      reports.personHome = r2;

      // ③ 만능 열쇠 — 문장으로
      const p3 = await d.draft({ rawText: '이 새장은 만능 열쇠였다', title: '만능 열쇠였다', keys: GOOD_KEYS });
      expect(d.paper(p3).meaning).toBeNull();
      expect(d.paper(p3).parse.forbidden.map((f) => f.category).some((c) => c === 'infinite' || c === 'key')).toBe(true);
      await d.review(p3);
      const r3 = await expectNoGrant(d, p3);
      expect(r3.reasons.join(' ')).toContain('만능');
      reports.masterKeySentence = r3;

      // ③' 만능 열쇠 — 자유 제목만(뜻 미확정)
      const p3b = await d.draft({ rawText: '', title: '만능 열쇠였다', keys: GOOD_KEYS });
      expect(d.paper(p3b).meaning).toBeNull();
      await d.review(p3b);
      const r3b = await expectNoGrant(d, p3b);
      expect(r3b.missing.some((m) => m.kind === 'meaning')).toBe(true);
      reports.masterKeyTitleOnly = r3b;

      // ④ 같은 증거 ID 두 번 — 문장·형태·흔적이 모두 맞아도 기각
      const [formId, sootId, ctxId] = d.evidenceIds(GOOD_KEYS);
      const p4 = await d.draft({ rawText: MINE_SENTENCE.A, ids: [formId!, sootId!, sootId!, ctxId!] });
      expect(d.paper(p4).meaning).toEqual(MINE_MEANING.A);
      await d.review(p4);
      const r4 = await expectNoGrant(d, p4, { meaningless: false });
      const dupLine = r4.usedEvidence.filter((l) => l.id === sootId);
      expect(dupLine.length).toBe(2);
      expect(dupLine[1]!.role).toBe('invalid');
      expect(dupLine[1]!.note).toContain('같은 증거를 두 번 셀 수 없다');
      expect(r4.reasons).toContain('증거 ID 중복');
      expect(r4.nextActions).toContain('인용 목록에서 중복을 지워라');
      reports.duplicate = r4;

      // 기각 다섯 번 뒤에도 수정 기회가 줄지 않는다: 과거 신호는 '제의용 도구, 재검토 대기'
      expect(d.pv().reviewSignal.label).toBe('제의용 도구, 재검토 대기');
      // 과거 원문에는 미래의 자유 문장·제목이 한 번도 내려가지 않았다
      const praw = d.rawOf('past').join('\n');
      for (const s of ['순간이동', '돌려보냈다', '만능', '열쇠']) expect(praw).not.toContain(s);

      // 복구: 중복 인용 논문을 고쳐 정당한 조합으로 — 제목은 '만능 열쇠였다' 그대로 두어도 기능은 유한한 하나
      await d.draft({ paperId: p4, rawText: MINE_SENTENCE.A, title: '만능 열쇠였다', keys: GOOD_KEYS });
      const fixed = await d.review(p4);
      expect(fixed.review!.verdict).toBe('approved');
      expect(fixed.review!.functionId).toBe('dark_contain');
      expect(fixed.review!.usedEvidence.map((l) => l.role)).toEqual(['form', 'trace', 'context']);
      expect(fixed.review!.orthodox).toBe(true);
      await d.submit(p4);
      const g = d.pv().grant!;
      expect(g.functionId).toBe('dark_contain');
      expect(g.charges).toBe(1);
      expect(g.ops.map((o) => o.op)).toEqual(['capture']);
      // 자유 제목은 상태를 바꾸지 않는다: 과거 화면에 제목이 없고, 기능 밖 명령은 거부된다
      expect(JSON.stringify(d.pv())).not.toContain('만능');
      await d.expectReject('past', 'useFunction', { op: 'teleport' }, 'invalid_payload');
      await d.walkTo('plat_cir');
      await d.expectReject('past', 'pressGate', {}, 'gate_locked');
      await d.walkTo('crossroads');
      await d.useFn('capture', 'crossroads');
      const rev = d.revealed('mark')!;
      const plat = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev.symbol))!;
      await d.walkTo(plat.id);
      await d.act('past', 'pressGate', {});
      expect(d.phase()).toBe('gate');
      // 전시 제목으로만 보존된다
      const ex = d.fv().exhibits.find((x) => x.status === 'fixed')!;
      expect(ex.title).toBe('만능 열쇠였다');
      expect(ex.text).toBe(MINE_SENTENCE.A);
      // 남은 제의용 전시(기각 논문들)는 그대로 보존 — 수정 기회 소모·영구 기각 없음
      expect(d.fv().exhibits.filter((x) => x.status === 'ritual').length).toBe(4);
      reports.recovered = { review: fixed.review, grant: g, exhibit: ex };
      dump.c2 = reports;
    } finally {
      await d.close();
    }
  });
  it('C2-3 조사하지 않은 증거·되감기로 사라진 증거를 인용해도 권한을 얻지 못한다 — 미래가 조사한 현존 항목만 센다', async () => {
    const d = await Duo.start(server);
    try {
      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      // 빗장만 조사하지 않는다 — 정적 증거 ID 를 짐작해 넣어도 무효
      for (const part of ['inner', 'site']) await d.investigate('cage', part);
      const [soot, ctx] = d.evidenceIds(['soot@inner', 'ctx.mine.crossroads']);
      const p1 = await d.draft({ rawText: MINE_SENTENCE.A, ids: ['cage.latch.form', soot!, ctx!] });
      const r1 = (await d.review(p1)).review!;
      expect(r1.verdict).toBe('rejected');
      const guessed = r1.usedEvidence.find((l) => l.id === 'cage.latch.form')!;
      expect(guessed.role).toBe('invalid');
      expect(guessed.note).toBe('미래가 조사한 항목만 인용할 수 있다');
      expect(guessed.label).toBe('cage.latch.form'); // 조사 전 내용은 심사서에도 실리지 않는다
      expect(r1.missing.some((m) => m.kind === 'form')).toBe(true);
      expect(d.pv().grant).toBeNull();
      // 정당하게 조사하고 인용하면 승인
      await d.investigate('cage', 'latch');
      await d.draft({ paperId: p1, rawText: MINE_SENTENCE.A, keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
      await d.reviewAndSubmit(p1);
      // 시험 중 생긴 흔적(어둠 얼룩)을 조사 → 되감기 → 그 ID 를 인용한 새 학설은 무효
      await d.useFn('capture', 'crossroads');
      await d.investigate('cage', 'inner');
      const [residue] = d.evidenceIds(['dark_residue@inner']);
      await d.act('past', 'resetTrial');
      await d.act('future', 'requestRevision');
      expect(d.pv().grant).toBeNull();
      const [form] = d.evidenceIds(['cage.form.latched_hollow']);
      const p2 = await d.draft({ rawText: MINE_SENTENCE.A, ids: [form!, residue!] });
      const r2 = (await d.review(p2)).review!;
      expect(r2.verdict).toBe('rejected');
      expect(r2.usedEvidence.find((l) => l.id === residue)!.note).toBe('현재 지층에 없는 증거');
      expect(r2.nextActions.join(' ')).toContain('현재 지층에 없는 증거');
      dump.c2_3 = { guessed, gone: r2.usedEvidence };
    } finally {
      await d.close();
    }
  });
});
