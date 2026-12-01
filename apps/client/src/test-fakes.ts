/**
 * 클라이언트 단위 시험용 가짜 브라우저 환경(vitest node 환경). 앱 번들에는 들어가지 않는다(main.ts가 가져오지 않음).
 * - FakeLocalStorage: 탭 여러 개가 같은 저장소를 쓰는 상황을 흉내 낸다(같은 객체를 여러 모듈 인스턴스에 끼움)
 * - FakeWebSocket: net.ts가 쓰는 만큼만(readyState·send·close·onopen/onmessage/onclose). 서버 쪽 동작은 시험이 직접 한다
 * - installWindow: window·document·WebSocket 전역을 끼운다. 타이머는 호출 시점의 전역(가짜 타이머 포함)을 쓴다
 */

export class FakeLocalStorage {
  readonly map = new Map<string, string>();
  /** true면 setItem이 용량 초과처럼 예외를 던진다 */
  full = false;
  get length(): number {
    return this.map.size;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string): void {
    if (this.full) throw new Error('QuotaExceededError');
    this.map.set(k, String(v));
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

export class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static all: FakeWebSocket[] = [];
  readyState = FakeWebSocket.CONNECTING;
  readonly sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.all.push(this);
  }
  send(data: string): void {
    if (this.readyState !== FakeWebSocket.OPEN) throw new Error('not open');
    this.sent.push(data);
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }
  // ---- 시험이 서버 쪽을 흉내 낸다
  serverOpen(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({});
  }
  serverSend(obj: unknown): void {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
  /** 서버가 끊음(또는 망 단절): close 사건 */
  serverClose(code = 1006): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code });
  }
  sentMessages(): Array<Record<string, unknown>> {
    return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>);
  }
  static last(): FakeWebSocket {
    const ws = FakeWebSocket.all[FakeWebSocket.all.length - 1];
    if (!ws) throw new Error('소켓이 없다');
    return ws;
  }
}

export interface FakeEnv {
  ls: FakeLocalStorage;
  listeners: Map<string, Array<(e: unknown) => void>>;
  fire(type: string, e?: unknown): void;
}

const g = globalThis as unknown as Record<string, unknown>;

/** window·document·WebSocket 전역을 끼운다. ls를 넘기면 그 저장소를 같이 쓴다(다른 탭 흉내) */
export function installWindow(ls: FakeLocalStorage = new FakeLocalStorage()): FakeEnv {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const add = (t: string, f: (e: unknown) => void): void => {
    listeners.set(t, [...(listeners.get(t) ?? []), f]);
  };
  const remove = (t: string, f: (e: unknown) => void): void => {
    listeners.set(
      t,
      (listeners.get(t) ?? []).filter((x) => x !== f),
    );
  };
  g.window = {
    localStorage: ls,
    addEventListener: add,
    removeEventListener: remove,
    setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms),
    clearTimeout: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>),
    setInterval: (f: () => void, ms?: number) => setInterval(f, ms),
    clearInterval: (id: unknown) => clearInterval(id as ReturnType<typeof setInterval>),
  };
  g.document = { addEventListener: add, removeEventListener: remove, visibilityState: 'visible' };
  g.WebSocket = FakeWebSocket;
  FakeWebSocket.all = [];
  return {
    ls,
    listeners,
    fire(type: string, e: unknown = {}) {
      for (const f of listeners.get(type) ?? []) f(e);
    },
  };
}

export function uninstallWindow(): void {
  delete g.window;
  delete g.document;
  delete g.WebSocket;
}
