/**
 * 미래 화면 상태 문구 (순수 함수) — 실제 파서·심사 엔진 결과로 확인한다. [담당: 클라이언트·UX]
 *  1) 부정문: 파서가 NEGATION_NOTE 로 후보를 내지 않으면 '사전에 없는 표현'이 아니라 '≠ 부정문'으로 보인다.
 *  2) 심사서 '부족한 근거': 승인됐지만 정설 미달인 심사서의 missing(관련 출토 맥락 — 선택)은 실패가 아니라
 *     '정설까지 더 필요한 근거(선택)'로 가른다. 기각 심사서의 missing 은 그대로 '부족한 근거'.
 */
import { describe, expect, it } from 'vitest';
import {
  NEGATION_NOTE,
  applyCommand,
  createInitialState,
  parseSentence,
  projectView,
  type FutureView,
  type GameCommand,
  type GameState,
  type ReviewReport,
} from '@cage/game';
import { missingGroups, parseKind, parseStatusLine, parseSummary } from '../src/screens/future/statusText.ts';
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
