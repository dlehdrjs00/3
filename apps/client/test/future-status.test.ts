/**
 * 미래 화면 상태 문구 (순수 함수) — 실제 파서·심사 엔진 결과로 확인한다. [담당: 클라이언트·UX]
 *  1) 부정문: 파서가 NEGATION_NOTE 로 후보를 내지 않으면 '사전에 없는 표현'이 아니라 '≠ 부정문'으로 보인다.
 *  2) 심사서 '부족한 근거': 승인됐지만 정설 미달인 심사서의 missing(관련 출토 맥락 — 선택)은 실패가 아니라
 *     '정설까지 더 필요한 근거(선택)'로 가른다. 기각 심사서의 missing 은 그대로 '부족한 근거'.
 *  3) 읽은 칸 부족(R3-CLIENT-SPARSE-STATUS): 파서가 최소 근거 미달(SPARSE_NOTE_TAIL)로 후보를 내지 않으면
 *     '사전에 없는 표현'이 아니라 '△ 읽은 뜻이 모자람'으로 보이고, 보존 안내·보이는 메모와 서로 모순되지 않는다.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  NEGATION_NOTE,
  SPARSE_NOTE_TAIL,
  applyCommand,
  createInitialState,
  parseSentence,
  projectView,
  type FutureView,
  type GameCommand,
  type GameState,
  type ParseResult,
  type ReviewReport,
} from '@cage/game';
import { missingGroups, parseKind, parseStatusLine, parseSummary, preserveReason, visibleNotes } from '../src/screens/future/statusText.ts';
import { safeParse } from '../src/screens/future/draft.ts';

const ctx = { chapterId: 'mine' as const, defaultArtifact: 'cage' as const };

describe('해석 상태 — 부정문', () => {
  it('파서가 부정문을 NEGATION_NOTE 로 알린다(전제 확인)', () => {
    const r = parseSentence('광부들은 이 새장에 어둠을 잡아두지 않았다', ctx);
    expect(r.unknown).toBe(true);
    expect(r.candidates).toEqual([]);
    expect(r.notes).toContain(NEGATION_NOTE);
  });

  it.each(['광부들은 이 새장에 어둠을 잡아두지 않았다', '광부들은 이 새장에 어둠을 못 담았다', '광부들은 이 새장에 어둠을 담을 수 없었다'])(
    '%s → 부정문 표시',
    (text) => {
      const p = safeParse(text, 'mine', 'cage');
      expect(p.ok).toBe(true);
      if (!p.ok) return;
      expect(parseKind(p.result)).toBe('negation');
      expect(parseSummary(p)).toBe('부정문 — 후보 없음');
      const line = parseStatusLine(p.result)!;
      expect(line.sym).toBe('≠');
      expect(line.text).toBe('부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.');
      expect(line.text).not.toMatch(/사전에 없는/);
    },
  );

  it('모르는 문구는 그대로 "사전에 없는 표현"', () => {
    const p = safeParse('이 물건은 아름다웠다', 'mine', 'cage');
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(parseKind(p.result)).toBe('unknown');
    expect(parseSummary(p)).toBe('사전에 없는 표현');
    expect(parseStatusLine(p.result)!.text).toMatch(/^사전에 없는 표현/);
  });

  it('긍정문은 후보, 금지 표현은 금지(부정문 판정과 섞이지 않는다)', () => {
    const ok = safeParse('광부들은 이 새장에 어둠을 잡아두었다', 'mine', 'cage');
    expect(ok.ok && parseKind(ok.result)).toBe('candidates');
    expect(ok.ok && parseStatusLine(ok.result)).toBeNull();
    const bad = safeParse('광부들은 이 새장으로 순간이동했다', 'mine', 'cage');
    expect(bad.ok && parseKind(bad.result)).toBe('forbidden');
    expect(parseSummary(bad)).toMatch(/^금지된 표현/);
  });

  it('빈 입력·사전 준비 중', () => {
    expect(parseSummary(null)).toBe('');
    expect(parseSummary({ ok: false })).toBe('사전 준비 중');
  });
});

// ── 최소 근거 미달(R3-CLIENT-SPARSE-STATUS) ─────────────────────
//  파서는 읽은 칸이 모자라면 unknown + [UNKNOWN_NOTE, '문장에서 읽은 것은 …뿐입니다 — {SPARSE_NOTE_TAIL}'] 를 낸다.
//  이때 '사전에 없는 표현'이라고 하면 바로 아래 메모('…를 읽었다')와 모순된다 → 'sparse' 로 따로 알린다.

const SPARSE_LINE = '읽은 뜻이 모자람 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';

/** 한 화면에 함께 나오는 안내 글자(상태 줄 + 보존 안내 + 보이는 메모) */
function screenTexts(r: ParseResult): string[] {
  const k = parseKind(r);
  const line = parseStatusLine(r);
  const preserved = r.forbidden.length > 0 || (r.unknown && r.candidates.length === 0);
  return [line ? `${line.sym} ${line.text}` : '', preserved ? preserveReason(k) : '', ...visibleNotes(r)].filter(Boolean);
}

describe('해석 상태 — 읽은 칸 부족(sparse)', () => {
  it('SPARSE_NOTE_TAIL 은 @cage/game 공개 export 다(전제)', () => {
    expect(typeof SPARSE_NOTE_TAIL).toBe('string');
    expect(SPARSE_NOTE_TAIL.length).toBeGreaterThan(5);
  });

  it('손으로 만든 결과: unknown + 메모 하나가 SPARSE_NOTE_TAIL 로 끝나면 sparse', () => {
    const r: ParseResult = {
      text: '울렸다',
      candidates: [],
      forbidden: [],
      unknown: true,
      notes: ['전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.', `문장에서 읽은 것은 ‘울렸다’(작용)뿐입니다 — ${SPARSE_NOTE_TAIL}`],
    };
    expect(parseKind(r)).toBe('sparse');
    expect(parseStatusLine(r)).toEqual({ sym: '△', text: SPARSE_LINE });
    expect(parseSummary({ ok: true, result: r })).toBe('읽은 칸 부족 — 후보 없음');
    // 부정문 메모가 함께 있으면 부정문이 먼저(부정문 판정은 파서가 따로 한다)
    expect(parseKind({ ...r, notes: [NEGATION_NOTE, ...r.notes] })).toBe('negation');
    // 후보가 있으면 sparse 가 아니다
    expect(parseKind({ ...r, unknown: false, candidates: [{} as ParseResult['candidates'][number]] })).toBe('candidates');
  });

  it.each([
    ['울렸다', 'belfry', 'plate'],
    ['넣었다', 'mine', 'cage'],
    ['새장을 부수었다', 'mine', 'cage'],
  ] as const)('실제 파서: %s → sparse 표시, 안내끼리 모순 없음', (text, ch, art) => {
    const p = safeParse(text, ch, art);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(parseKind(p.result)).toBe('sparse');
    expect(parseSummary(p)).toBe('읽은 칸 부족 — 후보 없음');
    const texts = screenTexts(p.result);
    expect(texts[0]).toBe(`△ ${SPARSE_LINE}`);
    // '사전에 없는'·'모릅니다'(=아무것도 못 읽음)와 '…를 읽었다'가 한 화면에 함께 나오지 않는다
    expect(texts.join('\n')).not.toMatch(/사전에 없는|뜻을 모릅니다/);
    // 무엇을 읽었는지 알려 주는 상세 메모는 남는다(같은 말을 되풀이하는 UNKNOWN_NOTE 는 숨김)
    expect(visibleNotes(p.result).some((n) => n.endsWith(SPARSE_NOTE_TAIL) && /읽은 것은/.test(n))).toBe(true);
    expect(visibleNotes(p.result)).not.toContain('전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.');
  });

  it('보존 안내 문구는 종류마다 따로 — sparse 는 읽은 칸이 모자라다고 말한다', () => {
    expect(preserveReason('sparse')).toBe('문장에서 읽은 칸이 모자라 해석 후보를 내지 않습니다. ');
    expect(preserveReason('unknown')).toBe('사전이 이 문장의 뜻을 모릅니다. ');
    expect(preserveReason('negation')).toMatch(/^부정문은/);
    expect(preserveReason('forbidden')).toMatch(/어떤 기능도 만들지 않습니다/);
  });

  it('모르는 문구(아무 칸도 못 읽음)는 그대로 unknown — 보이는 메모 없음', () => {
    const p = safeParse('이 물건은 아름다웠다', 'mine', 'cage');
    expect(p.ok && parseKind(p.result)).toBe('unknown');
    if (!p.ok) return;
    expect(screenTexts(p.result)).toEqual([`? 사전에 없는 표현 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.`, '사전이 이 문장의 뜻을 모릅니다. ']);
  });

  it('PaperComposer 는 상태 줄에 data-parse-kind 를, 메모는 visibleNotes 를, 보존 안내는 preserveReason 을 쓴다', () => {
    const src = readFileSync(fileURLToPath(new URL('../src/screens/future/PaperComposer.tsx', import.meta.url)), 'utf8');
    expect(src).toMatch(/data-parse-kind=\{kind\}/);
    expect(src).toMatch(/visibleNotes\(r\)/);
    expect(src).toMatch(/preserveReason\(props\.kind\)/);
    // 예전 인라인 필터·문구가 남아 있지 않다(한 곳에서만 정한다)
    expect(src).not.toMatch(/사전이 이 문장의 뜻을 모릅니다/);
  });
});

// ── 심사서 부족한 근거 ─────────────────────────────────────────

function play(keys: string[]): ReviewReport {
  let s: GameState = createInitialState({ seed: 8, practice: false });
  const act = (role: 'past' | 'future', type: string, payload: Record<string, unknown> = {}) => {
    const r = applyCommand(s, role, { type, payload } as GameCommand);
    if (!r.ok) throw new Error(`${type}: ${r.code} ${r.message}`);
    s = r.state;
  };
  const fv = () => projectView(s, 'future', { roomId: 'r', roomCode: 'ABCDE', version: 1, seatId: 'future', presence: {} }) as FutureView;
  act('past', 'makeTrace', { actionId: 'rubWickInner' });
  act('past', 'move', { to: 'tunnel' });
  act('past', 'move', { to: 'crossroads' });
  act('past', 'placeOnStand');
  for (const partId of ['latch', 'inner', 'site']) act('future', 'investigate', { artifactId: 'cage', partId });
  const id = (k: string) => fv().evidence.find((e) => e.key === k)!.id;
  act('future', 'draftPaper', { artifactId: 'cage', rawText: '광부들은 이 새장에 어둠을 잡아두었다', title: '', meaning: null, citedEvidenceIds: keys.map(id) });
  const pid = s.chapter.papers[s.chapter.papers.length - 1]!.id;
  act('future', 'reviewPaper', { paperId: pid });
  return fv().papers.find((p) => p.id === pid)!.review!;
}

describe('심사서 — 부족한 근거 / 정설까지 더 필요한 근거(선택)', () => {
  it('승인·정설 아님: missing 은 모두 선택 항목으로 간다(실패 목록이 비어 있다)', () => {
    const r = play(['cage.form.latched_hollow', 'soot@inner']);
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(false);
    const g = missingGroups(r);
    expect(g.required).toEqual([]);
    // 판정 작업자가 넣는 선택 항목(관련 출토 맥락)이 있으면 선택 쪽에만 보인다
    expect(g.optional).toEqual(r.missing);
    for (const m of g.optional) expect(m.kind).toBe('context');
  });

  it('승인·정설: 둘 다 비어 있다', () => {
    const r = play(['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads']);
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(true);
    expect(missingGroups(r)).toEqual({ required: [], optional: [] });
  });

  it('기각: missing 은 그대로 부족한 근거(필수)', () => {
    const r = play(['ctx.mine.crossroads']);
    expect(r.verdict).toBe('rejected');
    const g = missingGroups(r);
    expect(g.required.length).toBeGreaterThan(0);
    expect(g.required).toEqual(r.missing);
    expect(g.optional).toEqual([]);
  });

  it('손으로 만든 심사서: 승인이면 어떤 kind 든 선택, 기각이면 필수', () => {
    const base = { missing: [{ kind: 'context' as const, label: '관련 출토 맥락(정설 요건 — 선택)' }] };
    expect(missingGroups({ ...base, verdict: 'approved' })).toEqual({ required: [], optional: base.missing });
    expect(missingGroups({ ...base, verdict: 'rejected' })).toEqual({ required: base.missing, optional: [] });
  });
});
