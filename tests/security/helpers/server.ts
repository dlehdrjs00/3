/**
 * 보안 검수용 실서버: createServerApp(포트 0) + 실제 devilsEditAdapter.
 * 기본은 SQLite ':memory:'·가짜 시계. 속도 제한 시험이 아닌 곳에서는 제한을 넉넉히 푼다.
 */
import { createServerApp, type ServerApp } from '../../../apps/server/src/app';
import { devilsEditAdapter } from '@de/devils-edit/adapter';
import type { AttachOptions, Logger } from '@de/room-core';
import { FakeTime } from './fake-time';

export interface CapturedLog extends Logger {
  lines: string[];
}

/** 서버 로그를 모두 문자열로 모은다(재접속 키 출력 여부 검사) */
export function captureLogger(): CapturedLog {
  const lines: string[] = [];
  const fmt = (level: string, a: unknown[]) =>
    lines.push(
      `${level} ` +
        a
          .map((x) => (x instanceof Error ? `${x.message}\n${x.stack ?? ''}` : typeof x === 'string' ? x : JSON.stringify(x)))
          .join(' '),
    );
  return {
    lines,
    info: (...a) => fmt('info', a),
    warn: (...a) => fmt('warn', a),
    error: (...a) => fmt('error', a),
  };
}

export interface SecServer {
  app: ServerApp;
  port: number;
  url: string;
  ft: FakeTime | null;
  log: CapturedLog;
  close(): Promise<void>;
}

export interface SecServerOptions {
  /** 가짜 시계 사용(기본 true). false면 실제 시계 */
  fakeTime?: boolean;
  /** 속도 제한을 기본값 그대로 쓸지(기본 false = 넉넉히 풂) */
  realRateLimits?: boolean;
  dbPath?: string;
  clientDist?: string;
  ws?: Omit<AttachOptions, 'path'>;
}

const RELAXED: Omit<AttachOptions, 'path'> = {
  rateLimit: { perSecond: 100_000, burst: 100_000 },
  connectionRateLimit: { perSecond: 100_000, burst: 100_000 },
};

export async function startSecServer(opts: SecServerOptions = {}): Promise<SecServer> {
  const ft = opts.fakeTime === false ? null : new FakeTime();
  const log = captureLogger();
  const app = createServerApp({
    port: 0,
    host: '127.0.0.1',
    dbPath: opts.dbPath ?? ':memory:',
    adapters: [devilsEditAdapter],
    clientDist: opts.clientDist,
    clock: ft?.clock,
    scheduler: ft?.scheduler,
    logger: log,
    ws: opts.ws ?? (opts.realRateLimits ? undefined : RELAXED),
    sweepIntervalMs: 3_600_000,
  });
  const { port } = await app.listen();
  return {
    app,
    port,
    url: `ws://127.0.0.1:${port}/ws`,
    ft,
    log,
    close: () => app.close(),
  };
}
