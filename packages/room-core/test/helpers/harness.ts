/**
 * 테스트 도구: 가짜 시계 + 수동 스케줄러, 메시지를 모으는 sink, 조용한 로거, 임시 디렉터리.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerMessage } from '../../src/contract';
import type { Logger, MessageSink, Scheduler } from '../../src/manager';

export class FakeTime {
  now: number;
  private seq = 1;
  readonly timers = new Map<number, { at: number; fn: () => void }>();

  constructor(start = 1_700_000_000_000) {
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

  /** 예약된 타이머의 기상 시각들(오름차순) */
  pending(): number[] {
    return [...this.timers.values()].map((t) => t.at).sort((a, b) => a - b);
  }

  /** 시계를 ms만큼 진행하며 그 사이 예정된 타이머를 시각 순으로 실행한다. */
  advance(ms: number): void {
    this.advanceTo(this.now + ms);
  }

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

/** 받은 메시지를 모두 기록하는 sink */
export class CaptureSink implements MessageSink {
  readonly messages: ServerMessage[] = [];
  closed = false;
  constructor(readonly label = '') {}
  send(msg: ServerMessage): void {
    // 실제 전송처럼 JSON 왕복(참조 공유로 인한 착시 방지)
    this.messages.push(JSON.parse(JSON.stringify(msg)) as ServerMessage);
  }
  close(): void {
    this.closed = true;
  }
  of<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }>[] {
    return this.messages.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];
  }
  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    const list = this.of(t);
    return list[list.length - 1];
  }
  clear(): void {
    this.messages.length = 0;
  }
  text(): string {
    return JSON.stringify(this.messages);
  }
}

export interface CapturedLogger extends Logger {
  errors: unknown[][];
  warnings: unknown[][];
}

export function quietLogger(): CapturedLogger {
  const errors: unknown[][] = [];
  const warnings: unknown[][] = [];
  return {
    errors,
    warnings,
    info: () => {},
    warn: (...a) => warnings.push(a),
    error: (...a) => errors.push(a),
  };
}

export function makeTempDir(prefix = 'room-core-test-'): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

let cmdSeq = 0;
export function newCommandId(prefix = 'c'): string {
  cmdSeq++;
  return `${prefix}_${cmdSeq}_${Math.random().toString(36).slice(2, 8)}`;
}
