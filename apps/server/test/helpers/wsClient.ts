/**
 * 테스트용 WS 클라이언트 — 받은 원문을 전부 기록하고, 조건에 맞는 메시지를 기다린다.
 */
import { WebSocket } from 'ws';
import type { ServerMessage } from '@cage/room-core';

export interface TestClient {
  ws: WebSocket;
  /** 받은 메시지 원문 전부 */
  raw: string[];
  messages: ServerMessage[];
  send(msg: unknown): void;
  sendRaw(text: string): void;
  /** 조건에 맞는, 아직 가져가지 않은 메시지(mark 이후, 이미 받은 것 포함)를 기다린다 */
  next<T extends ServerMessage = ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs?: number): Promise<T>;
  /** reqId 가 같은 응답 */
  reply<T extends ServerMessage = ServerMessage>(reqId: string, timeoutMs?: number): Promise<T>;
  /** 요청을 보내고 reqId 응답을 기다린다 */
  request<T extends ServerMessage = ServerMessage>(msg: { reqId: string } & Record<string, unknown>): Promise<T>;
  /** mark 이후 받은 것 중 조건에 맞는 것 개수 */
  count(pred: (m: ServerMessage) => boolean): number;
  /** 이후 next() 가 이 시점 이후 메시지만 보게 */
  mark(): void;
  close(): Promise<void>;
}

export async function connect(url: string): Promise<TestClient> {
  const ws = new WebSocket(url);
  const raw: string[] = [];
  const messages: ServerMessage[] = [];
  /** mark() 이전 메시지는 보지 않는다 */
  let base = 0;
  /** 이미 next() 로 가져간 메시지 번호 */
  const consumed = new Set<number>();
  const waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage, idx: number) => void; from: number }[] = [];

  ws.on('message', (data) => {
    const text = data.toString();
    raw.push(text);
    const m = JSON.parse(text) as ServerMessage;
    messages.push(m);
    const idx = messages.length - 1;
    for (const w of [...waiters]) {
      if (idx >= w.from && !consumed.has(idx) && w.pred(m)) {
        waiters.splice(waiters.indexOf(w), 1);
        consumed.add(idx);
        w.resolve(m, idx);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  const client: TestClient = {
    ws,
    raw,
    messages,
    send(msg) {
      ws.send(JSON.stringify(msg));
    },
    sendRaw(text) {
      ws.send(text);
    },
    next<T extends ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs = 3000) {
      const from = base;
      for (let i = from; i < messages.length; i++) {
        if (!consumed.has(i) && pred(messages[i]!)) {
          consumed.add(i);
          return Promise.resolve(messages[i] as T);
        }
      }
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          const i = waiters.findIndex((w) => w.resolve === done);
          if (i >= 0) waiters.splice(i, 1);
          reject(new Error(`메시지를 기다리다 시간 초과. 받은 것: ${raw.slice(-5).join(' | ')}`));
        }, timeoutMs);
        const done = (m: ServerMessage) => {
          clearTimeout(timer);
          resolve(m as T);
        };
        waiters.push({ pred, resolve: done, from });
      });
    },
    reply<T extends ServerMessage>(reqId: string, timeoutMs?: number) {
      return client.next<T>((m) => 'reqId' in m && m.reqId === reqId, timeoutMs);
    },
    request<T extends ServerMessage>(msg: { reqId: string } & Record<string, unknown>) {
      client.send(msg);
      return client.reply<T>(msg.reqId);
    },
    count(pred) {
      return messages.slice(base).filter(pred).length;
    },
    mark() {
      base = messages.length;
    },
    close() {
      return new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      });
    },
  };
  return client;
}

/** 조건이 참이 될 때까지 잠깐씩 기다린다 */
export async function waitFor(cond: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('조건을 기다리다 시간 초과');
    await new Promise((r) => setTimeout(r, 10));
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
