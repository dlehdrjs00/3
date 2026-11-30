/**
 * M3 입력(실제 분석기·실제 사전·실제 어댑터, in-process room-core = 서버 send 경로).
 *
 * - 동형어(사과·꺼져): 뜻 없으면 SENSE_REQUIRED, 뜻을 주면 수락하고 고른 뜻으로 이동. '사과할게' → [사과하다] 확정. 하다 결합.
 * - 초성·외국어·이모지 → 서버 거절 + 무변경. ㅋㅋ/ㅎㅎ/ㅠㅠ 무료. 분해형(NFD)·제로폭 → 정규화 뒤 같은 이동.
 * - 표시한 분석 = 실제: 클라이언트 작성기와 같은 모듈(analyzer/index.ts analyze + dict/registry)로 만든 미리보기 moves를
 *   send에 담아 보내면 서버 영수증 moves와 같다. 코퍼스 = 사전 예문 전부 + 카드 openers·골든 턴 + 연습 턴 + 3.5 표 입력 전체.
 * - 미등록 우회 불가: tests/bypass.test.ts가 거절로 고정한 입력 표본을 서버 send 경로로 보내 전부 거절·무변경.
 * - IME 조합 중 오발송 금지는 클라이언트 동작이다(e2e E2, docs/acceptance/e2e.md). 서버는 조합 상태를 모른다 — 최종 권한은 서버 분석.
 * - 사전 버전 고정(보너스): allowDictOverride로 만든 'wm-dict-1' 방에서 '택시'는 UNREGISTERED, 현재 버전 방에서는 이동어.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { RoomError } from '../../packages/room-core/src/contracts.ts';
import { GAME_ID, type SendReceipt, type WMView } from '../../packages/word-mass/src/contracts.ts';
import { getDictDef } from '../../packages/word-mass/src/dict/registry.ts';
import { practiceTurns } from '../../packages/word-mass/src/dict/golden.ts';
import {
  BYPASS_REJECTED,
  TABLE_3_5,
  activeRoom,
  badBalanceRows,
  carrierDraft,
  clientDraft,
  clientDraftPick,
  command,
  countRows,
  dbBalances,
  initialMap,
  lobbyRoom,
  makeRealHarness,
  realDict,
  roomState,
  sendText,
  viewOf,
  writeOut,
  type Draft,
  type GoldenChoices,
  type RealHarness,
  type Room,
} from './helpers.ts';

const dict = realDict();
const ids = dict.movingIds;
const summary: Record<string, unknown> = { dictVersion: dict.version };
const homographLog: Record<string, unknown> = {};
summary.homographs = homographLog;
afterAll(() => {
  writeOut('m3-summary.json', summary);
});

function errorsOf(res: { outcome: { detail?: unknown } }): Array<{ code: string; start: number; end: number }> {
  return (res.outcome.detail as { errors: Array<{ code: string; start: number; end: number }> }).errors;
}

describe('M3 동형어·하다 결합', () => {
  it.each([
    ['사과 먹자', '사과', ['사과#과일', '사과하다']],
    ['사과가 좋아', '사과', ['사과#과일', '사과하다']],
    ['꺼져', '꺼져', ['꺼지다#불', '꺼지다#사람']],
    ['불이 꺼졌어', '꺼졌어', ['꺼지다#불', '꺼지다#사람']],
  ] as const)('%s: 뜻 없으면 SENSE_REQUIRED(무변경), 후보마다 고르면 그 뜻으로 이동', (text, surface, candidates) => {
    const rows: Record<string, unknown> = {};
    for (const pick of [null, ...candidates]) {
      const h = makeRealHarness();
      const r = activeRoom(h);
      const before = roomState(h.db, r.roomId);
      const { draft, res } = sendText(h, r, 'A', text, { choices: pick ? [{ surface, lexemeId: pick }] : undefined });
      if (pick === null) {
        expect(res.outcome.code).toBe('SENSE_REQUIRED');
        const pending = (res.outcome.detail as { pending: Array<{ start: number; end: number; candidates: string[] }> }).pending;
        expect(pending).toEqual(draft.analysis.pendingSenses.map((p) => ({ start: p.start, end: p.end, candidates: p.candidates.map((c) => c.lexemeId) })));
        expect([...pending[0].candidates].sort()).toEqual([...candidates].sort());
        expect(roomState(h.db, r.roomId)).toBe(before);
        rows['(선택 없음)'] = 'SENSE_REQUIRED';
        continue;
      }
      expect(res.outcome.status, `${text} → ${pick}: ${res.outcome.code}`).toBe('accepted');
      const rc = res.outcome.receipt as SendReceipt;
      expect(rc.moves).toEqual(draft.analysis.moves);
      expect(rc.moves.some((m) => m.lexemeId === pick)).toBe(true);
      for (const other of candidates.filter((c) => c !== pick)) expect(rc.moves.some((m) => m.lexemeId === other)).toBe(false);
      expect(dbBalances(h.db, r.roomId)[pick]).toEqual({ A: 0, B: 2 });
      for (const other of candidates.filter((c) => c !== pick)) expect(dbBalances(h.db, r.roomId)[other]).toEqual({ A: 1, B: 1 });
      rows[pick] = rc.moves;
    }
    homographLog[text] = rows;
  });

  it('후보가 아닌 뜻을 보내면 SENSE_INVALID(무변경)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const before = roomState(h.db, r.roomId);
    const text = '사과 먹자';
    const res = command(h, r, 'A', 'send', {
      text,
      choices: [{ start: 0, end: 2, surface: '사과', lexemeId: '사랑' }],
      preview: { canonical: text, moves: [{ lexemeId: '먹다', count: 1 }, { lexemeId: '사랑', count: 1 }] },
    });
    expect(res.outcome.code).toBe('SENSE_INVALID');
    expect(res.outcome.detail).toEqual({ invalid: [{ start: 0, end: 2, lexemeId: '사랑' }] });
    expect(roomState(h.db, r.roomId)).toBe(before);
  });

  it.each([
    ['사과할게', { 사과하다: 1 }],
    ['먼저 사과할게', { 먼저: 1, 사과하다: 1 }],
    ['사과하고 싶어', { 사과하다: 1 }],
    ['사랑하지 마', { 사랑: 1 }],
    ['사랑해', { 사랑: 1 }],
    ['미안해하지 마', { 미안: 1 }],
    ['걱정하지 마', { 걱정: 1 }],
  ] as const)('하다 결합 %s → 뜻 선택 없이 확정', (text, moves) => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    const { draft, res } = sendText(h, r, 'A', text);
    expect(draft.base.pendingSenses).toEqual([]);
    expect(res.outcome.status).toBe('accepted');
    expect(Object.fromEntries((res.outcome.receipt as SendReceipt).moves.map((m) => [m.lexemeId, m.count]))).toEqual(moves);
  });
});

describe('M3 초성·외국어·이모지 → 서버 거절·무변경, 응답칩 무료', () => {
  const h = makeRealHarness();
  const r = activeRoom(h);

  it.each([
    ['ㅅㄹㅎ', 'JAMO'],
    ['ㅇㅇ', 'JAMO'],
    ['ㅋㅋㅋ', 'JAMO'],
    ['saranghae', 'FOREIGN'],
    ['love you', 'FOREIGN'],
    ['\u611B해', 'FOREIGN'],
    ['\u3042\u3044\u3057\u3066\u308B', 'FOREIGN'],
    ['\uFF53\uFF41\uFF52\uFF41\uFF4E\uFF47', 'FOREIGN'],
    ['사랑해\u2661', 'EMOJI'],
    ['사랑해 \u{1F600}', 'EMOJI'],
    ['\u{1F496}', 'EMOJI'],
    ['사랑해 ^^', 'EMOJI'],
  ])('%s → ANALYSIS_ERROR(%s), 무변경', (text, code) => {
    const before = roomState(h.db, r.roomId);
    const { draft, res } = sendText(h, r, 'A', text);
    expect(draft.analysis.errors.map((e) => e.code)).toContain(code);
    expect(res.outcome.status).toBe('rejected');
    expect(res.outcome.code).toBe('ANALYSIS_ERROR');
    expect(errorsOf(res).map((e) => e.code)).toContain(code);
    expect(roomState(h.db, r.roomId)).toBe(before);
  });

  it('ㅋㅋ/ㅎㅎ/ㅠㅠ는 무료: 수락, 이동 없음, 잔액 그대로(메시지만 늘고 버전 +1)', () => {
    const bal0 = dbBalances(h.db, r.roomId);
    expect(bal0).toEqual(initialMap(ids));
    for (const chip of ['ㅋㅋ', 'ㅎㅎ', 'ㅠㅠ']) {
      const v0 = Number(h.db.prepare('SELECT version FROM core_rooms WHERE room_id = ?').get(r.roomId)?.version);
      const { res } = sendText(h, r, 'A', chip);
      expect(res.outcome.status, chip).toBe('accepted');
      expect((res.outcome.receipt as SendReceipt).moves).toEqual([]);
      expect(res.outcome.versionAfter).toBe(v0 + 1);
    }
    expect(dbBalances(h.db, r.roomId)).toEqual(bal0);
    expect(countRows(h.db, 'wm_ledger', r.roomId)).toBe(0);
    expect(viewOf(h, r, 'B').messages.map((m) => m.text)).toEqual(['ㅋㅋ', 'ㅎㅎ', 'ㅠㅠ']);
    // 칩이 이동어 옆에 있어도 이동어만 센다
    const { res } = sendText(h, r, 'A', '사랑해 ㅋㅋ');
    expect((res.outcome.receipt as SendReceipt).moves).toEqual([{ lexemeId: '사랑', count: 1 }]);
    summary.chips = { accepted: 3, moves: 0, ledgerRows: 0 };
  });
});

describe('M3 분해형(NFD)·제로폭 → 정규화 뒤 같은 이동', () => {
  const NFD_LOVE = '\u1109\u1161\u1105\u1161\u11BC\u1112\u1162'; // 사랑해(조합용 자모 7개)
  const variants: Array<[string, string]> = [
    ['완성형', '사랑해'],
    ['분해형(NFD)', NFD_LOVE],
    ['String.normalize NFD', '사랑해'.normalize('NFD')],
    ['제로폭 공백 U+200B', '사\u200B랑해'],
    ['BOM U+FEFF', '사랑\uFEFF해'],
    ['단어 잇기 U+2060 + ZWJ U+200D', '\u2060사\u200D랑해'],
    ['한글 채움 U+3164', '사\u3164랑해'],
  ];

  it('모든 변형이 같은 영수증(사랑×1, after 0:2)과 같은 저장 본문 "사랑해"', () => {
    const out: Record<string, unknown> = {};
    for (const [label, text] of variants) {
      const h = makeRealHarness();
      const r = activeRoom(h);
      const { draft, res } = sendText(h, r, 'A', text);
      expect(draft.analysis.canonical, label).toBe('사랑해');
      expect(res.outcome.status, label).toBe('accepted');
      const rc = res.outcome.receipt as SendReceipt;
      expect(rc.moves, label).toEqual([{ lexemeId: '사랑', count: 1 }]);
      expect(rc.after, label).toEqual({ 사랑: { A: 0, B: 2 } });
      const stored = String(h.db.prepare('SELECT text FROM wm_messages WHERE room_id = ?').get(r.roomId)?.text);
      expect(stored, label).toBe('사랑해');
      expect(viewOf(h, r, 'B').messages[0].text, label).toBe('사랑해');
      out[label] = { inputUtf16: text.length, canonical: draft.analysis.canonical, notices: draft.analysis.notices, moves: rc.moves };
    }
    summary.normalization = out;
  });

  it('긴 문장도 NFD·제로폭 변형이 원문과 같은 이동', () => {
    const plain = '아직도 뭐가 미안한지 몰라?';
    const zw = plain.replace(/ /g, ' \u200B').replace('미안', '미\u200C안');
    for (const text of [plain, plain.normalize('NFD'), zw]) {
      const h = makeRealHarness();
      const r = activeRoom(h);
      const { res } = sendText(h, r, 'B', text);
      expect(res.outcome.status).toBe('accepted');
      expect((res.outcome.receipt as SendReceipt).moves).toEqual([
        { lexemeId: '모르다', count: 1 },
        { lexemeId: '미안', count: 1 },
        { lexemeId: '아직', count: 1 },
      ]);
      expect(viewOf(h, r, 'A').messages[0].text).toBe(plain);
    }
  });
});

// ===========================================================================
// 표시한 분석 = 실제(코퍼스 전체)
// ===========================================================================

interface CorpusItem {
  source: string;
  text: string;
  choices?: GoldenChoices;
  /** 그 예문이 속한 표제어(동형어 예문의 뜻 고르기에 씀) */
  hint?: string;
}

function buildCorpus(): CorpusItem[] {
  const def = getDictDef(dict.version);
  const out: CorpusItem[] = [];
  for (const lx of def.moving) for (const t of lx.examples) out.push({ source: '사전 예문', text: t, hint: lx.id });
  for (const card of def.cards) {
    for (const t of card.openers) out.push({ source: `카드 openers(${card.id})`, text: t });
    for (const g of card.golden) out.push({ source: `골든 턴(${card.id})`, text: g.text, choices: g.choices });
  }
  for (const t of practiceTurns(def.practice)) out.push({ source: '연습 턴', text: t.text });
  for (const row of TABLE_3_5) out.push({ source: '3.5 표', text: row.text, choices: row.sense?.choose });
  return out;
}

/** 동형어가 남는 항목은 뜻 후보마다 변형을 만든다(클라이언트에서 사용자가 고를 수 있는 모든 뜻) */
function variantsOf(item: CorpusItem): Array<{ label: string; draft: Draft }> {
  const first = clientDraft(dict, item.text, item.choices);
  if (first.analysis.pendingSenses.length === 0) return [{ label: '', draft: first }];
  const cands = new Set<string>();
  for (const p of first.analysis.pendingSenses) for (const c of p.candidates) cands.add(c.lexemeId);
  const order = [...cands].sort();
  if (item.hint && cands.has(item.hint)) order.unshift(item.hint);
  return [...new Set(order)].map((pick) => ({
    label: `뜻=${pick}`,
    draft: clientDraftPick(dict, item.text, (p) => (p.candidates.some((c) => c.lexemeId === pick) ? pick : p.candidates[0].lexemeId)),
  }));
}

describe('M3 표시한 분석 = 실제(클라이언트와 같은 모듈의 미리보기 → 서버 영수증)', () => {
  it('코퍼스 전체: 사전 예문·카드 openers·골든 턴·연습 턴·3.5 표 입력', () => {
    const t0 = performance.now();
    const corpus = buildCorpus();
    const h: RealHarness = makeRealHarness();
    const mismatches: string[] = [];
    const tally = { items: corpus.length, sends: 0, accepted: 0, analysisErrors: 0, carriers: 0, rooms: 0, senseVariants: 0 };
    const bySource: Record<string, number> = {};
    for (const item of corpus) {
      bySource[item.source.replace(/\(.*\)$/, '')] = (bySource[item.source.replace(/\(.*\)$/, '')] ?? 0) + 1;
      const vars = variantsOf(item);
      if (vars.length > 1 || vars[0].label) tally.senseVariants += vars.length;
      for (const { label, draft } of vars) {
        const tag = `${item.source} ${JSON.stringify(item.text)} ${label}`;
        const r: Room = activeRoom(h);
        tally.rooms += 1;
        const a = draft.analysis;
        if (a.errors.length > 0) {
          const res = command(h, r, 'A', 'send', draft.payload);
          tally.sends += 1;
          tally.analysisErrors += 1;
          const want = a.errors.map((e) => ({ code: e.code, start: e.start, end: e.end }));
          if (res.outcome.code !== 'ANALYSIS_ERROR' || JSON.stringify(errorsOf(res)) !== JSON.stringify(want)) {
            mismatches.push(`${tag}: 서버 ${res.outcome.code} ${JSON.stringify(res.outcome.detail)} ≠ 화면 ${JSON.stringify(want)}`);
          }
          continue;
        }
        if (!a.ok) {
          mismatches.push(`${tag}: 화면 분석이 보낼 수 없는 상태(pending ${a.pendingSenses.length}, invalid ${a.invalidChoices.length})`);
          continue;
        }
        // 같은 표제어를 두 번 쓰는 문장은 상대가 먼저 그 낱말을 건네 2개를 만든다(정상 프로토콜)
        for (const m of a.moves) {
          for (let k = 1; k < m.count; k++) {
            const carrier = carrierDraft(dict, m.lexemeId);
            if (!carrier) {
              mismatches.push(`${tag}: ${m.lexemeId} 건네기 문장 없음`);
              continue;
            }
            const cr = command(h, r, 'B', 'send', carrier.payload);
            tally.carriers += 1;
            if (cr.outcome.status !== 'accepted') mismatches.push(`${tag}: 건네기 실패 ${m.lexemeId} ${cr.outcome.code}`);
          }
        }
        const res = command(h, r, 'A', 'send', draft.payload);
        tally.sends += 1;
        if (res.outcome.status !== 'accepted') {
          mismatches.push(`${tag}: 서버 거절 ${res.outcome.code} ${JSON.stringify(res.outcome.detail)}`);
          continue;
        }
        tally.accepted += 1;
        const rc = res.outcome.receipt as SendReceipt;
        if (JSON.stringify(rc.moves) !== JSON.stringify(draft.payload.preview.moves)) {
          mismatches.push(`${tag}: 영수증 ${JSON.stringify(rc.moves)} ≠ 미리보기 ${JSON.stringify(draft.payload.preview.moves)}`);
        }
        const stored = viewOf(h, r, 'B').messages.at(-1)?.text;
        if (stored !== a.canonical) mismatches.push(`${tag}: 저장 본문 ≠ 화면 canonical`);
        if (badBalanceRows(h.db, r.roomId) !== 0) mismatches.push(`${tag}: 불변식 위반`);
        // 끝난 방은 정리(원문 삭제)해서 DB를 작게 유지
        command(h, r, 'A', 'end', {});
      }
    }
    const ms = Math.round(performance.now() - t0);
    summary.previewEqualsActual = { ...tally, bySource, mismatches: mismatches.length, ms };
    expect(mismatches).toEqual([]);
    expect(tally.items).toBeGreaterThanOrEqual(380);
    expect(tally.accepted).toBeGreaterThanOrEqual(370);
  });
});

// ===========================================================================
// 미등록 우회 불가(서버 send 경로)
// ===========================================================================

describe('M3 미등록 우회 불가: tests/bypass.test.ts가 거절로 고정한 입력을 서버 send 경로로', () => {
  it(`표본 ${BYPASS_REJECTED.length}개 × (화면 미리보기 / 공짜라고 속인 미리보기) → 전부 거절, 잔액·원장·메시지·버전 무변경`, () => {
    expect(BYPASS_REJECTED.length).toBeGreaterThanOrEqual(30);
    const h = makeRealHarness();
    const r = activeRoom(h);
    const before = roomState(h.db, r.roomId);
    const codes: Record<string, number> = {};
    const leaks: string[] = [];
    for (const text of BYPASS_REJECTED) {
      const honest = clientDraft(dict, text);
      expect(honest.analysis.ok, JSON.stringify(text)).toBe(false);
      const forged = { text, choices: [], preview: { canonical: text, moves: [] } };
      for (const payload of [honest.payload, forged]) {
        const res = command(h, r, 'A', 'send', payload);
        if (res.outcome.status !== 'rejected') leaks.push(JSON.stringify(text));
        codes[String(res.outcome.code)] = (codes[String(res.outcome.code)] ?? 0) + 1;
        expect(res.outcome.code, JSON.stringify(text)).toBe('ANALYSIS_ERROR');
        expect(errorsOf(res).map((e) => e.code)).toEqual(honest.analysis.errors.map((e) => e.code));
      }
    }
    expect(leaks).toEqual([]);
    expect(roomState(h.db, r.roomId)).toBe(before);
    expect(countRows(h.db, 'wm_messages', r.roomId)).toBe(0);
    summary.bypass = { samples: BYPASS_REJECTED.length, sends: BYPASS_REJECTED.length * 2, codes };
  });
});

// ===========================================================================
// IME: 서버는 조합 상태를 모른다
// ===========================================================================

describe('M3 IME 조합 중 오발송 금지 — 클라이언트 동작(e2e E2) / 서버는 조합 상태를 모른다', () => {
  it('send 페이로드에 조합 상태 필드를 붙여도 서버는 무시하고 원문을 다시 분석한다(최종 권한은 서버 분석)', () => {
    const h = makeRealHarness();
    const r = activeRoom(h);
    // 조합 중 미완성 글자(호환 자모)를 그대로 보내면 서버 분석이 거절한다
    const half = { ...clientDraft(dict, '고마ㅇ').payload, isComposing: true, composing: true };
    const rh = command(h, r, 'A', 'send', half);
    expect(rh.outcome.code).toBe('ANALYSIS_ERROR');
    // '고마' 뒤에 조합 중 자모가 붙은 어절: 미등록 + 자모 오류(화면 분석과 같다)
    expect(errorsOf(rh).map((e) => e.code)).toEqual(clientDraft(dict, '고마ㅇ').analysis.errors.map((e) => e.code));
    expect(errorsOf(rh).map((e) => e.code)).toContain('JAMO');
    // 완성된 문장은 조합 표시가 붙어 있어도 서버 분석대로 수락
    const done = { ...clientDraft(dict, '고마워').payload, isComposing: true };
    const rd = command(h, r, 'A', 'send', done);
    expect(rd.outcome.status).toBe('accepted');
    expect((rd.outcome.receipt as SendReceipt).moves).toEqual([{ lexemeId: '고맙다', count: 1 }]);
    // 저장된 결과·영수증에 조합 상태 필드는 없다
    expect(JSON.stringify(rd.outcome)).not.toContain('omposing');
  });
});

// ===========================================================================
// 사전 버전 고정(보너스)
// ===========================================================================

describe('M3 사전 버전 고정: wm-dict-1 방 vs 현재 버전 방', () => {
  it("allowDictOverride로 만든 'wm-dict-1' 방에서 '택시'는 UNREGISTERED, 현재 버전(wm-dict-1.1) 방에서는 이동어", () => {
    const h = makeRealHarness({ allowDictOverride: true });
    const old = lobbyRoom(h, { dictVersion: 'wm-dict-1' });
    command(h, old, 'A', 'ready', { ready: true });
    command(h, old, 'B', 'ready', { ready: true });
    const vOld = viewOf(h, old, 'A');
    expect(vOld.dictVersion).toBe('wm-dict-1');
    expect(Object.keys(vOld.pockets.mine)).not.toContain('택시');
    expect(countRows(h.db, 'wm_balances', old.roomId)).toBe(151);
    const before = roomState(h.db, old.roomId);
    const v1 = realDict('wm-dict-1');
    const r1 = sendText(h, old, 'A', '택시 타고 갈게', { dict: v1 });
    expect(r1.draft.analysis.errors.map((e) => [e.code, e.start, e.end])).toEqual([['UNREGISTERED', 0, 2]]);
    expect(r1.res.outcome.code).toBe('ANALYSIS_ERROR');
    expect(r1.res.outcome.detail).toEqual({ errors: [{ code: 'UNREGISTERED', start: 0, end: 2 }] });
    // 화면이 새 사전으로 잘못 분석해 보내도 서버는 방의 버전으로 다시 분석해 거절
    const wrong = clientDraft(dict, '택시 타고 갈게');
    expect(command(h, old, 'A', 'send', wrong.payload).outcome.code).toBe('ANALYSIS_ERROR');
    expect(roomState(h.db, old.roomId)).toBe(before);

    const cur = activeRoom(h);
    const vCur = viewOf(h, cur, 'A');
    expect(vCur.dictVersion).toBe('wm-dict-1.1');
    expect(countRows(h.db, 'wm_balances', cur.roomId)).toBe(155);
    const r2 = sendText(h, cur, 'A', '택시 타고 갈게');
    expect(r2.res.outcome.status).toBe('accepted');
    const rc = r2.res.outcome.receipt as SendReceipt;
    expect(rc.moves).toEqual([
      { lexemeId: '가다', count: 1 },
      { lexemeId: '타다', count: 1 },
      { lexemeId: '택시', count: 1 },
    ]);
    expect(rc.dictVersion).toBe('wm-dict-1.1');
    summary.dictPin = { old: { dictVersion: 'wm-dict-1', balanceRows: 151, taxi: 'UNREGISTERED [0,2]' }, current: { dictVersion: 'wm-dict-1.1', balanceRows: 155, moves: rc.moves } };
  });

  it('allowDictOverride가 꺼진 서버는 사전 버전 지정을 거절(INVALID_OPTIONS)', () => {
    const h = makeRealHarness();
    let code = '';
    try {
      h.core.create(GAME_ID, { dictVersion: 'wm-dict-1' }, null);
    } catch (e) {
      code = e instanceof RoomError ? e.code : 'other';
    }
    expect(code).toBe('INVALID_OPTIONS');
    expect((h.core.view(GAME_ID, 'none', 'A') as WMView | null)).toBeNull();
  });
});
