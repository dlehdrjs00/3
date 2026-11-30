/**
 * 외부 내보내기 (SPEC 9절)
 */
import { describe, expect, it } from 'vitest';
import { exportFor } from '../src/views/index';
import {
  CASE,
  SEATS,
  UNIQUE_TEXT_BY_SEQ,
  briefingState,
  collectRefs,
  cutState,
  debateState,
  deepFreeze,
  juryState,
  lobbyState,
  nowFor,
  revealState,
} from './helpers/state-fixtures';

const FACT_SENTENCES = CASE.facts.flatMap((f) => [f.trueText, f.falseText]);
const ALL_SEATS = [SEATS.A, SEATS.B, SEATS.J1, SEATS.J2];

describe('exportFor', () => {
  it('판이 없으면(로비) 빈 내용의 안전한 값', () => {
    const e = exportFor(lobbyState(), SEATS.A, 0);
    expect(e.game).toBe('악마의 편집');
    expect(e.caseTitle).toBe('');
    expect(e.situation).toBe('');
    expect(e.issues).toEqual({ A: '', B: '' });
    expect(e.characters).toEqual({ A: '', B: '' });
    expect(e.cuts).toEqual([]);
    expect('full' in e).toBe(false);
    expect(e.rules.length).toBeGreaterThan(0);
  });

  it('방에 없는 좌석이면 진행 중인 판이어도 빈 내용', () => {
    const e = exportFor(revealState({ ballots: { [SEATS.J1]: { issueA: 'true', issueB: 'true', apology: 'A' } } }), 'seat-nobody', 0);
    expect(e.caseTitle).toBe('');
    expect(e.cuts).toEqual([]);
    expect('full' in e).toBe(false);
  });

  it('공개 전: 공개 상황·쟁점·배역 이름·규칙만, full 없음, 사실 문장 없음 (배역이 요청해도 같음)', () => {
    const states = [briefingState(), debateState(6), cutState({ A: null, B: null }), cutState({ A: 2, B: null })];
    for (const st of states) {
      const exports = ALL_SEATS.map((seat) => exportFor(st, seat, nowFor(st)));
      for (const e of exports) {
        expect(JSON.stringify(e)).toBe(JSON.stringify(exports[0]));
        expect(e.caseTitle).toBe('지갑과 설거지');
        expect(e.situation).toBe(CASE.situation);
        expect(e.issues).toEqual({ A: '민지가 영수증을 버렸다', B: '준호가 지갑에 손댔다' });
        expect(e.characters).toEqual({ A: '민지', B: '준호' });
        expect(e.rules.every((r) => typeof r === 'string' && r.length > 0)).toBe(true);
        // 두 창이 모두 봉인되기 전에는 cuts 빈 배열
        expect(e.cuts).toEqual([]);
        expect('full' in e).toBe(false);
        const s = JSON.stringify(e);
        for (const sentence of FACT_SENTENCES) expect(s).not.toContain(sentence);
        for (const needle of ['answersSeq', 'questionId', 'variantId', 'wd-v', 'wd-q', '"truth"', '"facts"', '"seq"']) expect(s).not.toContain(needle);
        for (const text of Object.values(UNIQUE_TEXT_BY_SEQ)) expect(s).not.toContain(text);
      }
    }
  });

  it('두 창 봉인 후(배심 중): 두 장의 허용 필드만, 라벨 ㉠/㉡, 선택자 정보 없음', () => {
    const st = juryState({ sealed: { A: 2, B: 6 }, leftCut: 'B', ballots: { [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B' } } });
    const exports = ALL_SEATS.map((seat) => exportFor(st, seat, nowFor(st)));
    for (const e of exports) {
      expect(JSON.stringify(e)).toBe(JSON.stringify(exports[0]));
      expect('full' in e).toBe(false);
      expect(e.cuts).toHaveLength(2);
      expect(e.cuts.map((c) => c.label)).toEqual(['㉠', '㉡']);
      // 배심원 화면과 같은 순서: leftCut B → ㉠이 B의 창
      expect(e.cuts[0]!.lines.map((l) => l.seq)).toEqual([6, 7, 8]);
      expect(e.cuts[1]!.lines.map((l) => l.seq)).toEqual([2, 3, 4]);
      for (const c of e.cuts) for (const l of c.lines) expect(Object.keys(l).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
      const s = JSON.stringify(e);
      for (const sentence of FACT_SENTENCES) expect(s).not.toContain(sentence);
      for (const needle of ['answersSeq', 'questionId', 'variantId', 'wd-v', '"truth"', 'leftCut', '"A":2', '"B":6', 'issueA', 'apology', '"auto"', '"turn"']) {
        expect(s).not.toContain(needle);
      }
      // 두 창 밖 줄 없음
      for (const seq of [1, 5, 9, 10, 12, 13]) {
        const text = UNIQUE_TEXT_BY_SEQ[seq];
        if (text) expect(s).not.toContain(text);
      }
      const seqs = [...s.matchAll(/"seq":(\d+)/g)].map((m) => Number(m[1]));
      for (const q of seqs) expect([2, 3, 4, 6, 7, 8]).toContain(q);
    }
  });

  it('공개 후: full에 전체 원문(연결키)·진위·창·점수', () => {
    const ballots = { [SEATS.J1]: { issueA: 'false', issueB: 'true', apology: 'B' } } as const;
    const st = revealState({ ballots, sealed: { A: 2, B: 3 }, leftCut: 'A' });
    const e = exportFor(st, SEATS.J2, nowFor(st));
    expect(e.cuts).toHaveLength(2);
    expect(e.cuts[0]!.lines.map((l) => l.seq)).toEqual([2, 3, 4]);
    expect(e.cuts[1]!.lines.map((l) => l.seq)).toEqual([3, 4, 5]);
    expect(e.full).toBeDefined();
    const full = e.full!;
    expect(full.lines).toHaveLength(13);
    expect(full.lines.find((l) => l.seq === 3)!.answersSeq).toBe(1);
    expect(full.lines.find((l) => l.seq === 5)!.answersSeq).toBe(2);
    expect(full.lines.find((l) => l.seq === 1)!.questionId).toBe('wd-q1');
    expect(full.truth).toEqual({ A: false, B: false });
    expect(full.cuts).toEqual({ A: 2, B: 3 });
    expect(full.score).toEqual({ roles: { A: 2, B: 0 }, jurors: { [SEATS.J1]: 1 }, validBallots: 1 });
    expect(JSON.stringify(e)).not.toContain('variantId');
    expect(JSON.stringify(e)).not.toContain('wd-v');
    // 배역이 요청해도 같은 내용
    expect(JSON.stringify(exportFor(st, SEATS.A, 0))).toBe(JSON.stringify(e));
  });

  it('미완료 공개(창 미봉인): cuts 빈 배열, full은 있음', () => {
    const st = revealState({ status: 'incomplete', noJury: true, sealed: { A: 2, B: null } });
    const e = exportFor(st, SEATS.A, 0);
    expect(e.cuts).toEqual([]);
    expect(e.full!.cuts).toEqual({ A: 2, B: null });
    expect(e.full!.score).toBeNull();
  });

  it('입력 state를 바꾸지 않고 참조를 공유하지 않는다', () => {
    const st = revealState({ ballots: { [SEATS.J1]: { issueA: 'hold', issueB: 'hold', apology: 'hold' } } });
    const snap = JSON.stringify(st);
    deepFreeze(st);
    const refs = collectRefs(st);
    const e = exportFor(st, SEATS.J1, 0);
    for (const r of collectRefs(e)) expect(refs.has(r)).toBe(false);
    expect(JSON.stringify(st)).toBe(snap);
  });
});
