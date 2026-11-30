/**
 * 서버 진입점. ARCHITECTURE 4.3.
 *
 * - 실제 언어 엔진(analyzer/index.ts의 analyze, dict/registry.ts)을 word-mass 어댑터에 연결한다.
 * - startServer({ port, dbPath, clock? ... })를 export 해서 E2E·테스트가 쓸 수 있게 한다.
 *   deps를 넘기면 그 분석기·사전을 쓴다(가짜 분석기로 서버 전체를 띄울 때).
 * - 파일을 직접 실행하면 환경변수로 서버를 띄운다:
 *   PORT(기본 8787), HOST(기본 0.0.0.0), WM_DB(기본 data/word-mass.sqlite, ':memory:' 허용),
 *   WM_ALLOW_DICT_OVERRIDE(테스트용, '1'·'true'·'yes' 중 하나면 켠다. 대소문자 무시, 그 밖의 값·빈 값은 꺼짐)
 */
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Clock } from '../../../packages/room-core/src/contracts.ts';
import type { WordMassDeps } from '../../../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { analyze } from '../../../packages/word-mass/src/analyzer/index.ts';
import { CURRENT_DICT_VERSION, getCompiledDict } from '../../../packages/word-mass/src/dict/registry.ts';
import { startAppServer, type HttpTimeouts, type RunningServer } from './app.ts';
import type { TransportLimits } from './ws.ts';

export interface StartServerOptions {
  port: number;
  host?: string;
  dbPath: string;
  clock?: Clock;
  tickMs?: number;
  allowDictOverride?: boolean;
  staticDir?: string;
  log?: (line: string) => void;
  /** 전송 계층 제한(ARCHITECTURE 9.1 S4·S5). 빠진 항목은 운영 기본값. 테스트·E2E는 ws.ts의 RELAXED_LIMITS */
  limits?: Partial<TransportLimits>;
  /** HTTP 서버 시간 제한(V1-R2). 빠진 항목은 운영값(app.ts DEFAULT_HTTP_TIMEOUTS). 시험에서 짧게 줄일 때만 넘긴다 */
  httpTimeouts?: Partial<HttpTimeouts>;
  /** 분석기·사전 주입(기본: 실제 언어 엔진) */
  deps?: Partial<WordMassDeps>;
}

export function realDeps(): WordMassDeps {
  return { analyze, getDict: getCompiledDict, currentDictVersion: CURRENT_DICT_VERSION };
}

export async function startServer(opts: StartServerOptions): Promise<RunningServer> {
  const deps: WordMassDeps = { ...realDeps(), ...(opts.deps ?? {}) };
  return startAppServer({ ...opts, deps });
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(resolve(entry)) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const port = Number.parseInt(process.env.PORT ?? '8787', 10);
  const host = process.env.HOST ?? '0.0.0.0';
  const dbPath = process.env.WM_DB ?? 'data/word-mass.sqlite';
  const allowDictOverride = /^(1|true|yes)$/i.test(process.env.WM_ALLOW_DICT_OVERRIDE ?? '');
  startServer({ port: Number.isFinite(port) ? port : 8787, host, dbPath, allowDictOverride })
    .then((server) => {
      console.log(`[server] 말의 질량 보존 메신저 서버 시작: http://${host}:${server.port} (WebSocket /ws, DB ${dbPath === ':memory:' ? ':memory:' : '파일'})`);
      const stop = (sig: string) => {
        console.log(`[server] ${sig} 받음, 종료합니다`);
        server.close().then(
          () => process.exit(0),
          () => process.exit(1),
        );
      };
      process.once('SIGINT', () => stop('SIGINT'));
      process.once('SIGTERM', () => stop('SIGTERM'));
    })
    .catch((e: unknown) => {
      console.error(`[server] 시작 실패: ${(e as Error)?.message ?? String(e)}`);
      process.exit(1);
    });
}
