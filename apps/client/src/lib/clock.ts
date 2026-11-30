/**
 * 서버 시계 오프셋 추정 (순수 로직).
 *  - ping/pong 표본: offset = serverNow + RTT/2 − 받은 시각
 *  - 최근 표본 몇 개의 이동 평균. RTT가 유난히 긴 표본(최소 RTT의 2배 + 여유 초과)은 버린다.
 *  - pong 표본이 아직 없으면 state 메시지의 serverNow로 만든 거친 추정치를 쓴다.
 */
export interface ClockSample {
  offset: number;
  rtt: number;
}

export function sampleFromPong(clientSentAt: number, serverNow: number, clientReceivedAt: number): ClockSample {
  const rtt = Math.max(0, clientReceivedAt - clientSentAt);
  return { offset: serverNow + rtt / 2 - clientReceivedAt, rtt };
}

export class ClockEstimator {
  private samples: ClockSample[] = [];
  private rough: number | null = null;

  constructor(
    private readonly windowSize = 8,
    private readonly rttSlackMs = 40,
  ) {}

  /** pong 표본 추가 */
  add(sample: ClockSample): void {
    if (!Number.isFinite(sample.offset) || !Number.isFinite(sample.rtt)) return;
    this.samples.push(sample);
    if (this.samples.length > this.windowSize) this.samples.splice(0, this.samples.length - this.windowSize);
  }

  /** RTT를 모르는 거친 표본 (state/receipt/joined 메시지의 serverNow) */
  addRough(serverNow: number, clientReceivedAt: number): void {
    if (!Number.isFinite(serverNow)) return;
    const o = serverNow - clientReceivedAt;
    this.rough = this.rough === null ? o : this.rough * 0.7 + o * 0.3;
  }

  get sampleCount(): number {
    return this.samples.length;
  }

  offset(): number {
    if (this.samples.length === 0) return this.rough ?? 0;
    const minRtt = Math.min(...this.samples.map((s) => s.rtt));
    const good = this.samples.filter((s) => s.rtt <= minRtt * 2 + this.rttSlackMs);
    const sum = good.reduce((a, s) => a + s.offset, 0);
    return sum / good.length;
  }

  serverNow(clientNow: number): number {
    return clientNow + this.offset();
  }

  reset(): void {
    this.samples = [];
    this.rough = null;
  }
}
