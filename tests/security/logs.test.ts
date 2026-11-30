/**
 * [보안] 실제 실행 파일(apps/server/src/main.ts)을 별도 프로세스로 띄워 서버 로그(stdout·stderr)에
 * 재접속 키·키 해시가 찍히는지 본다. 보안 검수 전용 포트(19110~19119 중 SEC_LOG_PORT, 기본 19111)를 쓰고, 끝나면 반드시 종료한다.
 * 같은 실행의 DB 파일에도 키 원문이 없는지 확인한다.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_ID } from './helpers/table';
import { SecClient, rawHttp, type Msg } from './helpers/ws-client';

const REPO = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.SEC_LOG_PORT ?? 19111);
const TSX = path.join(REPO, 'node_modules', '.bin', 'tsx');

describe('[보안] 실서버 프로세스 로그·DB에 재접속 키가 남지 않는다', () => {
  let proc: ChildProcess | null = null;
  let out = '';
  let dir = '';
  let dbPath = '';
  const keys: string[] = [];
  let exitCode: number | null = null;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'sec-logs-'));
    dbPath = path.join(dir, 'main.sqlite');
    proc = spawn(TSX, ['apps/server/src/main.ts'], {
      cwd: REPO,
      env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DB_PATH: dbPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proc.stdout!.on('data', (d) => (out += d.toString()));
    proc.stderr!.on('data', (d) => (out += d.toString()));
    const exited = new Promise<void>((resolve) => proc!.once('exit', (code) => ((exitCode = code), resolve())));
    const started = Date.now();
    while (!out.includes('방 서버가 시작')) {
      if (exitCode !== null) throw new Error(`서버가 바로 종료됨(포트 ${PORT} 사용 중?):\n${out}`);
      if (Date.now() - started > 30_000) throw new Error(`서버 시작 대기 시간 초과:\n${out}`);
      await new Promise((r) => setTimeout(r, 100));
    }

    const url = `ws://127.0.0.1:${PORT}/ws`;
    const host = await SecClient.connect(url);
    host.send({ t: 'create', reqId: 'c1', gameId: GAME_ID, nickname: '로그방장' });
    const j0 = await host.waitFor((m) => m.reqId === 'c1');
    keys.push(j0.result.reconnectKey);
    const clients: SecClient[] = [host];
    const joined: Msg[] = [j0];
    for (const n of ['로그둘', '로그셋']) {
      const c = await SecClient.connect(url);
      c.send({ t: 'join', reqId: `j-${n}`, gameId: GAME_ID, roomCode: j0.result.roomCode, nickname: n });
      const j = await c.waitFor((m) => m.reqId === `j-${n}`);
      keys.push(j.result.reconnectKey);
      clients.push(c);
      joined.push(j);
    }
    // 잘못된 키 복귀(남의 키), 올바른 복귀, 쓰레기 입력, 명령·내보내기
    const atk = await SecClient.connect(url);
    atk.send({ t: 'resume', reqId: 'bad', gameId: GAME_ID, roomId: j0.result.roomId, seatId: j0.result.seatId, reconnectKey: keys[1] });
    await atk.waitFor((m) => m.reqId === 'bad');
    atk.send('{not json');
    atk.send({ t: 'command', envelope: { reconnectKey: keys[0] } });
    await atk.waitFor((m) => m.t === 'error' && m.code === 'no-session');
    await clients[1]!.close();
    const back = await SecClient.connect(url);
    back.send({ t: 'resume', reqId: 'ok', gameId: GAME_ID, roomId: j0.result.roomId, seatId: joined[1]!.result.seatId, reconnectKey: keys[1] });
    await back.waitFor((m) => m.reqId === 'ok');
    host.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: j0.result.roomId, commandId: 'log1', expectedVersion: 1, type: 'setRounds', payload: { rounds: 2, reconnectKey: keys[0] } } });
    await host.waitFor((m) => m.t === 'receipt');
    host.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: j0.result.roomId, commandId: 'log2', expectedVersion: 0, type: 'start', payload: {} } });
    await host.waitFor((m) => m.t === 'receipt');
    host.send({ t: 'export', reqId: 'ex' });
    await host.waitFor((m) => m.t === 'export');
    await rawHttp(PORT, '/healthz');
    for (const c of [...clients, atk, back]) await c.close();

    proc.kill('SIGTERM');
    await Promise.race([exited, new Promise((r) => setTimeout(r, 8_000))]);
  }, 60_000);

  afterAll(() => {
    if (proc && exitCode === null) proc.kill('SIGKILL');
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('서버가 정상 종료했다(포트 정리)', () => {
    expect(exitCode).toBe(0);
    expect(out).toContain('DB를 닫고 종료했어요');
  });

  it('stdout·stderr에 재접속 키 원문·키 해시가 없다', () => {
    expect(keys).toHaveLength(3);
    for (const k of keys) {
      expect(out).not.toContain(k);
      expect(out).not.toContain(createHash('sha256').update(k).digest('hex'));
    }
  });

  it('실제 실행의 DB 파일(+WAL)에도 키 원문이 없다', () => {
    for (const f of [dbPath, `${dbPath}-wal`]) {
      if (!existsSync(f)) continue;
      const bytes = readFileSync(f);
      for (const k of keys) expect(bytes.includes(Buffer.from(k))).toBe(false);
    }
  });
});
