import { describe, expect, it } from 'vitest';
import type { ExportData } from '@de/devils-edit/client-safe';
import { fmtRemaining, fmtScore, formatExport, josa, rankedText } from '../src/lib/format';
import { SESSION_KEY, clearSession, loadSession, saveSession, type KeyValueStorage } from '../src/lib/session';
import { createStore } from '../src/lib/store';

function memStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

const throwing: KeyValueStorage = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('blocked');
  },
  removeItem() {
    throw new Error('blocked');
  },
};

const S = { gameId: 'devils-edit', roomId: 'r1', seatId: 's1', reconnectKey: 'k1', roomCode: 'ABCD' };

describe('세션 저장 (de:session)', () => {
  it('저장·불러오기·삭제', () => {
    const st = memStorage();
    saveSession(S, st);
    expect(JSON.parse(st.data.get(SESSION_KEY)!)).toEqual(S);
    expect(loadSession(st)).toEqual(S);
    clearSession(st);
    expect(loadSession(st)).toBeNull();
  });
  it('깨진 값·빠진 필드는 무시', () => {
    const st = memStorage();
    st.setItem(SESSION_KEY, '{nope');
    expect(loadSession(st)).toBeNull();
    st.setItem(SESSION_KEY, JSON.stringify({ ...S, reconnectKey: '' }));
    expect(loadSession(st)).toBeNull();
  });
  it('저장소가 예외를 던져도 터지지 않는다', () => {
    expect(() => saveSession(S, throwing)).not.toThrow();
    expect(loadSession(throwing)).toBeNull();
    expect(() => clearSession(throwing)).not.toThrow();
    expect(loadSession(null)).toBeNull();
  });
});

describe('상태 저장소', () => {
  it('값이 바뀔 때만 알린다', () => {
    const s = createStore({ a: 1, b: 'x' });
    let n = 0;
    const un = s.subscribe(() => n++);
    s.set({ a: 1 });
    expect(n).toBe(0);
    s.set({ a: 2 });
    s.set((st) => ({ b: st.b + 'y' }));
    expect(n).toBe(2);
    expect(s.get()).toEqual({ a: 2, b: 'xy' });
    un();
    s.set({ a: 3 });
    expect(n).toBe(2);
  });
});

describe('표기', () => {
  it('조사', () => {
    expect(josa('지수', '이', '가')).toBe('지수가');
    expect(josa('현준', '이', '가')).toBe('현준이');
    expect(josa('Kim', '이', '가')).toBe('Kim이(가)');
  });
  it('점수·남은 시간', () => {
    expect(fmtScore(1)).toBe('1');
    expect(fmtScore(0.5)).toBe('0.5');
    expect(fmtScore(2 / 3)).toBe('0.67');
    expect(fmtScore(null)).toBe('–');
    expect(fmtRemaining(9_001)).toBe('10초');
    expect(fmtRemaining(75_000)).toBe('1:15');
    expect(fmtRemaining(-5)).toBe('0초');
  });
  it('순위 반영 문구', () => {
    expect(rankedText('ranked', true, null)).toContain('반영');
    expect(rankedText('practice', false, 'no-manual-line')).toContain('연습');
    expect(rankedText('incomplete', false, 'cut-missing')).toContain('캡처');
  });
});

describe('내보내기 텍스트', () => {
  const base: ExportData = {
    game: '악마의 편집',
    caseTitle: '사건',
    situation: '상황',
    issues: { A: '가 쟁점', B: '나 쟁점' },
    characters: { A: '가', B: '나' },
    rules: ['규칙 하나'],
    cuts: [{ label: '\u{3260}', lines: [{ seq: 2, speaker: 'A', kind: 'question', text: '질문?', sworn: true }] }],
  };
  it('공개 전: 공개 상황·쟁점·규칙·두 장만, 답변 연결 없음', () => {
    const t = formatExport(base);
    expect(t).toContain('상황');
    expect(t).toContain('2. 가(A \u{25B2}) \u{2696}선서: 질문?');
    expect(t).toContain('원문 공개 전');
    expect(t).not.toContain('전체 원문');
  });
  it('공개 후: 전체 원문·연결·진위·점수', () => {
    const t = formatExport({
      ...base,
      full: {
        lines: [
          { seq: 1, turn: 0, speaker: 'A', kind: 'question', text: 'Q', sworn: true, auto: false, questionId: 'q' },
          { seq: 2, turn: 1, speaker: 'B', kind: 'answer', text: '응', sworn: true, auto: false, answersSeq: 1 },
        ],
        truth: { A: false, B: true },
        cuts: { A: 1, B: null },
        score: { roles: { A: 1, B: 0.5 }, jurors: {}, validBallots: 2 },
      },
    });
    expect(t).toContain('1번 질문에 대한 답');
    expect(t).toContain('쟁점 A 거짓');
    expect(t).toContain('B: 없음');
    expect(t).toContain('A 1 · B 0.5');
  });
});
