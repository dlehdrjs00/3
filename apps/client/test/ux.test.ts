/** UX 검토에서 추가한 순수 도우미: 화면 키보드 높이 계산, 받침에 따른 조사 */
import { describe, expect, it } from 'vitest';
import { josa, particle } from '../src/lib/format';
import { kbInset } from '../src/ui/hooks';

describe('kbInset (visualViewport로 화면 키보드에 가려진 높이)', () => {
  it('키보드가 없으면 0', () => {
    expect(kbInset(915, 915, 0)).toBe(0);
  });
  it('iOS Safari처럼 레이아웃 뷰포트는 그대로이고 보이는 영역만 줄면 그 차이', () => {
    expect(kbInset(915, 585, 0)).toBe(330);
  });
  it('보이는 영역이 아래로 밀려 있으면(offsetTop) 그만큼 뺀다', () => {
    expect(kbInset(800, 450, 120)).toBe(230);
  });
  it('Android Chrome resizes-content처럼 레이아웃 자체가 줄면 0', () => {
    expect(kbInset(585, 585, 0)).toBe(0);
  });
  it('음수는 0으로 (확대·스크롤 반올림 오차)', () => {
    expect(kbInset(800, 805, 0)).toBe(0);
  });
});

describe('particle / josa (끝의 부호·따옴표는 건너뛰고 받침 판단)', () => {
  it('받침 없음 → 가, 있음 → 이', () => {
    expect(particle('지수', '이', '가')).toBe('가');
    expect(particle('현준', '이', '가')).toBe('이');
  });
  it('물음표로 끝나는 질문 카드', () => {
    expect(particle('어젯밤 늦게 들어왔어?', '이', '가')).toBe('가');
    expect(particle('정산 영수증 봤어?', '이', '가')).toBe('가');
    expect(particle('지갑에 손댄 거 맞지?!', '이', '가')).toBe('가');
  });
  it('따옴표·괄호 안의 낱말', () => {
    expect(particle('‘응’', '이', '가')).toBe('이');
    expect(particle('(방장)', '은', '는')).toBe('은');
  });
  it('한글이 아니면 둘 다 적는다', () => {
    expect(particle('Kim', '이', '가')).toBe('이(가)');
    expect(josa('Kim', '이', '가')).toBe('Kim이(가)');
    expect(particle('', '이', '가')).toBe('이(가)');
  });
});
