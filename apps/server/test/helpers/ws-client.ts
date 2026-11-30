/**
 * 테스트용 WebSocket 클라이언트: 받은 메시지를 모두 기록하고, 조건에 맞는 메시지를 기다린다.
 */
import { request } from 'node:http';
import WebSocket from 'ws';
import type { ServerMessage } from '@de/room-core/contract';

export class TestClient {
  readonly messages: ServerMessage[] = [];
  private consumed = new Set<number>();
  private waiters: Array<{ pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }> = [];
  readonly closed: Promise<{ code: number; reason: string }>;
  isClosed = false;

  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString()) as ServerMessage;
      const idx = this.messages.push(msg) - 1;
      for (const w of this.waiters) {
        if (w.pred(msg)) {
          this.consumed.add(idx);
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(msg);
          break;
        }
      }
    });
    this.closed = new Promise((resolve) => {
      ws.on('close', (code, reason) => {
        this.isClosed = true;
        resolve({ code, reason: reason.toString() });
      });
    });
  }

  static connect(url: string): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const client = new TestClient(ws);
      ws.once('open', () => resolve(client));
      ws.once('error', reject);
    });
  }

  send(msg: unknown): void {
    this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  /** 아직 소비되지 않은 메시지 중 조건에 맞는 첫 메시지(이미 왔으면 즉시) */
  waitFor<T extends ServerMessage = ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs = 5_000): Promise<T> {
    for (let i = 0; i < this.messages.length; i++) {
      if (!this.consumed.has(i) && pred(this.messages[i]!)) {
        this.consumed.add(i);
        return Promise.resolve(this.messages[i] as T);
      }
    }
    return new Promise<T>((resolve, reject) => {
      const waiter = { pred, resolve: resolve as (m: ServerMessage) => void };
      this.waiters.push(waiter);
      setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          reject(new Error(`메시지를 기다리다 시간 초과: ${pred.toString()}\n받은 메시지: ${JSON.stringify(this.messages).slice(0, 2000)}`));
        }
      }, timeoutMs);
    });
  }

  waitType<T extends ServerMessage['t']>(t: T, extra: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true, timeoutMs?: number) {
    return this.waitFor<Extract<ServerMessage, { t: T }>>(
      (m) => m.t === t && extra(m as Extract<ServerMessage, { t: T }>),
      timeoutMs,
    );
  }

  of<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }>[] {
    return this.messages.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];
  }

  text(): string {
    return JSON.stringify(this.messages);
  }

  close(): Promise<{ code: number; reason: string }> {
    if (!this.isClosed) this.ws.close();
    return this.closed;
  }
}

/** 경로를 정규화하지 않고 그대로 보내는 HTTP GET (경로 탈출 시험용) */
export function rawGet(
  port: number,
  path: string,
  method = 'GET',
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }),
      );
    });
    req.on('error', reject);
    req.end();
  });
}
