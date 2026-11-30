import { describe, expect, it } from 'vitest';
import { ClockEstimator, sampleFromPong } from '../src/lib/clock';

describe('서버 시계 오프셋', () => {
  it('pong 표본: RTT/2 보정', () => {
    // 클라이언트 1000에 보냄, 서버 시각 5100, 클라이언트 1200에 받음 → RTT 200, 서버가 응답한 순간 클라 ≈ 1100 → 오프셋 4000
    expect(sampleFromPong(1000, 5100, 1200)).toEqual({ offset: 4000, rtt: 200 });
  });

  it('음수 RTT(시계 역행)는 0으로', () => {
    expect(sampleFromPong(1000, 2000, 990).rtt).toBe(0);
  });

  it('표본이 없으면 거친 추정치, 그것도 없으면 0', () => {
    const c = new ClockEstimator();
    expect(c.offset()).toBe(0);
    c.addRough(10_000, 9_000);
    expect(c.offset()).toBe(1000);
    expect(c.serverNow(100)).toBe(1100);
  });

  it('이동 평균 + RTT가 유난히 긴 표본은 제외', () => {
    const c = new ClockEstimator(8, 40);
    c.add({ offset: 1000, rtt: 50 });
    c.add({ offset: 1010, rtt: 60 });
    c.add({ offset: 990, rtt: 40 });
    c.add({ offset: 1600, rtt: 900 }); // 느린 표본: 버림
    expect(c.offset()).toBeCloseTo(1000, 5);
    // pong 표본이 생기면 거친 추정치보다 우선
    c.addRough(99_999, 0);
    expect(c.offset()).toBeCloseTo(1000, 5);
  });

  it('창 크기를 넘으면 오래된 표본부터 버린다', () => {
    const c = new ClockEstimator(3, 1000);
    for (const o of [0, 0, 0, 300, 300, 300]) c.add({ offset: o, rtt: 10 });
    expect(c.sampleCount).toBe(3);
    expect(c.offset()).toBe(300);
  });

  it('NaN 표본은 무시', () => {
    const c = new ClockEstimator();
    c.add({ offset: Number.NaN, rtt: 10 });
    expect(c.sampleCount).toBe(0);
  });
});
