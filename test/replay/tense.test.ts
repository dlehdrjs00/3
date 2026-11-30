/**
 * 지층·도록 사건 문장의 시제 — 리플레이 러너가 쓰는 과거형 판정(scripts/lib/check.ts endsInPastTense)과
 * 3장 마지막 신호 상수(FINAL_SIGNAL_TEXT.action)·흔적 사건 상수(TRACE_EVENT_TEXT)를 상수 기준으로 고정한다.
 * [담당: 하네스·회귀 작업자]
 */
import { describe, expect, it } from 'vitest';
import { FINAL_SIGNAL_TEXT, TRACE_EVENT_TEXT } from '@cage/game';
import { endsInPastTense } from '../../scripts/lib/check.ts';

describe('과거형 판정(endsInPastTense)', () => {
  it.each([
    '청동판을 신호대에 매달아 울렸다',
    '청동판으로 노을빛을 던졌다',
    '부표가 일어서며 깃발 문양이 드러났다 (◆ 마름모)',
    '지난 지층의 새장 어둠을 나선 계단에서 풀었다 — 그 자리는 한낮에도 어두웠다',
    '저녁 무렵 청동판 소리가 정원 끝까지 갔다.',
    '관측 틈 안쪽이 한낮에도 밤 같았다.',
    '청동판을 신호대에 매달아 울렸다(종루에서 고착된 ◎ 공명) — 같은 문양의 기둥으로 마지막 신호가 닿았다 (★ 별)',
  ])('과거형: %s', (s) => {
    expect(endsInPastTense(s)).toBe(true);
  });

  it.each([
    '청동판을 신호대에 매달아 울린다',
    '청동판으로 노을빛을 던진다',
    '지난 지층의 새장 어둠을 종루 마당에서 풀었다 — 그 자리는 한낮에도 어둡다',
    '부표가 조금 흔들린다.',
    '등잔 심지를 새장 안쪽에 문지르기',
    '학계에서는 이것을 새장으로 본다.',
    '',
  ])('과거형 아님(음성 대조): %s', (s) => {
    expect(endsInPastTense(s)).toBe(false);
  });
});

describe('상수 기준 — 사건에 들어가는 문장은 과거형', () => {
  it('3장 마지막 신호 사건 앞부분(FINAL_SIGNAL_TEXT.action)은 두 기능 모두 과거형, 버튼 choice 는 그대로', () => {
    expect(FINAL_SIGNAL_TEXT.resonate.action).toBe('청동판을 신호대에 매달아 울렸다');
    expect(FINAL_SIGNAL_TEXT.reflect.action).toBe('청동판으로 노을빛을 던졌다');
    for (const fn of ['resonate', 'reflect'] as const) {
      expect(endsInPastTense(FINAL_SIGNAL_TEXT[fn].action), fn).toBe(true);
      expect(endsInPastTense(FINAL_SIGNAL_TEXT[fn].diary), `${fn} diary`).toBe(true);
    }
    expect(FINAL_SIGNAL_TEXT.resonate.choice).toBe('청동판을 울려');
    expect(FINAL_SIGNAL_TEXT.reflect.choice).toBe('청동판으로 빛을 던져');
  });

  it('흔적 사건 문장(TRACE_EVENT_TEXT)은 모두 과거형이고 버튼 라벨 꼴(…기)이 아니다', () => {
    const entries = Object.entries(TRACE_EVENT_TEXT);
    expect(entries.length).toBeGreaterThanOrEqual(6);
    for (const [id, text] of entries) {
      expect(endsInPastTense(text), `${id}: ${text}`).toBe(true);
      expect(text, id).not.toMatch(/기$/);
    }
  });
});
