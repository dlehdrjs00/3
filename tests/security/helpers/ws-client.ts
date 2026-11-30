/**
 * 공격용 WebSocket 클라이언트: 받은 메시지를 전부 기록하고(누출 검사 대상), 조건 메시지를 기다린다.
 * 원시 문자열·이진 프레임도 그대로 보낼 수 있다(입력 악용 시험).
 */
import { connect as netConnect } from 'node:net';
import WebSocket from 'ws';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Msg = Record<string, any>;

export class SecClient {
  /** 이 클라이언트가 받은 모든 메시지 (JSON 파싱 결과) */
  readonly messages: Msg[] = [];
  /** 원문 프레임 (문자열 검색용) */
  readonly raw: string[] = [];
  private readonly consumed = new Set<number>();
  private waiters: Array<{ pred: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];
  readonly closed: Promise<{ code: number; reason: string }>;
  isClosed = false;
  closeCode: number | null = null;

  private constructor(readonly ws: WebSocket, readonly label: string) {
    ws.on('message', (data) => {
      const text = data.toString();
      this.raw.push(text);
      let msg: Msg;
      try {
        msg = JSON.parse(text) as Msg;
      } catch {
        msg = { t: '__unparsable__', text };
      }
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
        this.closeCode = code;
        resolve({ code, reason: reason.toString() });
      });
    });
    ws.on('error', () => {
      /* close에서 처리 */
    });
  }

  static connect(url: string, label = ''): Promise<SecClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const client = new SecClient(ws, label);
      ws.once('open', () => resolve(client));
      ws.once('error', reject);
    });
  }

  send(msg: unknown): void {
    this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  sendBinary(buf: Buffer): void {
    this.ws.send(buf, { binary: true });
  }

  waitFor(pred: (m: Msg) => boolean, timeoutMs = 5_000): Promise<Msg> {
    for (let i = 0; i < this.messages.length; i++) {
      if (!this.consumed.has(i) && pred(this.messages[i]!)) {
        this.consumed.add(i);
        return Promise.resolve(this.messages[i]!);
      }
    }
    return new Promise<Msg>((resolve, reject) => {
      const waiter = { pred, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          reject(new Error(`[${this.label}] 메시지 대기 시간 초과: ${pred.toString()}\n최근: ${JSON.stringify(this.messages.slice(-5)).slice(0, 1500)}`));
        }
      }, timeoutMs);
    });
  }

  /** 지금까지 받은 것 중 아직 소비되지 않은 조건 메시지 수 (기다리지 않음) */
  count(pred: (m: Msg) => boolean): number {
    return this.messages.filter(pred).length;
  }

  /** 서버가 이 연결에 보낸 앞선 메시지가 모두 도착했음을 보장한다(같은 연결은 순서 보존). */
  async settle(): Promise<void> {
    const clientTime = Math.floor(Math.random() * 1e9) + 1;
    this.send({ t: 'ping', clientTime });
    await this.waitFor((m) => m.t === 'pong' && m.clientTime === clientTime);
  }

  close(): Promise<{ code: number; reason: string }> {
    if (!this.isClosed) this.ws.close();
    return this.closed;
  }

  terminate(): Promise<{ code: number; reason: string }> {
    if (!this.isClosed) this.ws.terminate();
    return this.closed;
  }
}

/** URL을 정규화하지 않고 요청 줄을 그대로 보내는 HTTP 요청 (경로 탈출 시험용) */
export function rawHttp(
  port: number,
  target: string,
  method = 'GET',
): Promise<{ status: number; head: string; body: string }> {
  return new Promise((resolve, reject) => {
    const sock = netConnect(port, '127.0.0.1');
    const chunks: Buffer[] = [];
    sock.on('data', (c) => chunks.push(c));
    sock.on('error', reject);
    sock.on('close', () => {
      const all = Buffer.concat(chunks).toString('latin1');
      const idx = all.indexOf('\r\n\r\n');
      const head = idx >= 0 ? all.slice(0, idx) : all;
      const body = idx >= 0 ? Buffer.from(all.slice(idx + 4), 'latin1').toString('utf8') : '';
      const m = /^HTTP\/1\.[01] (\d{3})/.exec(head);
      resolve({ status: m ? Number(m[1]) : 0, head, body });
    });
    sock.write(`${method} ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
  });
}
