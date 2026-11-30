/**
 * 보안 검수용 가짜 시계 + 수동 스케줄러.
 * createServerApp/RoomManager에 clock·scheduler로 넘기면 공방 180초를 즉시 돌릴 수 있다.
 * (속도 제한 토큰 버킷은 ws.ts가 실제 시계를 쓰므로 영향 없음)
 */
import type { Scheduler } from '@de/room-core';

export class FakeTime {
  now: number;
  private seq = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();

  constructor(start = 1_800_000_000_000) {
    this.now = start;
  }

  readonly clock = (): number => this.now;

  readonly scheduler: Scheduler = {
    setTimeout: (fn, ms) => {
      const id = this.seq++;
      this.timers.set(id, { at: this.now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout: (handle) => {
      this.timers.delete(handle as number);
    },
  };

  advance(ms: number): void {
    this.advanceTo(this.now + ms);
  }

  /** target까지 시계를 진행하며 예정된 타이머를 시각 순서대로 실행한다. */
  advanceTo(target: number): void {
    for (let guard = 0; guard < 100_000; guard++) {
      let nextId: number | null = null;
      let nextAt = Infinity;
      for (const [id, t] of this.timers) {
        if (t.at <= target && t.at < nextAt) {
          nextAt = t.at;
          nextId = id;
        }
      }
      if (nextId == null) break;
      const t = this.timers.get(nextId)!;
      this.timers.delete(nextId);
      if (t.at > this.now) this.now = t.at;
      t.fn();
    }
    if (target > this.now) this.now = target;
  }
}
