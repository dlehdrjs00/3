/**
 * 클라이언트 메시지 해석·검증 (protocol.ts 의 ClientMessage 그대로).
 * 잘못된 JSON·모르는 t·필드 형식 오류는 모두 bad_request.
 */
import { isClaimNonce, type ClientMessage } from '@cage/room-core';

/** 처리하는 메시지 최대 크기(바이트) */
export const MESSAGE_LIMIT = 64 * 1024;

export type ParseResult = { ok: true; msg: ClientMessage } | { ok: false; reqId?: string; message: string };

const LIMITS = {
  reqId: 200,
  gameId: 64,
  roomId: 64,
  roomCode: 32,
  seatId: 64,
  reconnectKey: 256,
  commandId: 200,
  type: 100,
  claimNonce: 128,
} as const;

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function str(o: Record<string, unknown>, key: keyof typeof LIMITS, required = true): string | undefined | Error {
  const v = o[key];
  if (v === undefined || v === null) return required ? new Error(`'${key}' 가 필요하다.`) : undefined;
  if (typeof v !== 'string') return new Error(`'${key}' 는 문자열이어야 한다.`);
  if (required && v.length === 0) return new Error(`'${key}' 가 비어 있다.`);
  if (v.length > LIMITS[key]) return new Error(`'${key}' 가 너무 길다(최대 ${LIMITS[key]}자).`);
  return v;
}

export function parseClientMessage(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, message: 'JSON 형식이 아니다.' };
  }
  if (!isObject(data)) return { ok: false, message: '메시지는 JSON 객체여야 한다.' };
  const t = data.t;
  const reqIdRaw = str(data, 'reqId', false);
  const reqId = typeof reqIdRaw === 'string' ? reqIdRaw : undefined;
  const fail = (message: string): ParseResult => ({ ok: false, reqId, message });
  if (reqIdRaw instanceof Error) return fail(reqIdRaw.message);
  if (typeof t !== 'string') return fail("메시지 종류 't' 가 없다.");

  const need = (...keys: (keyof typeof LIMITS)[]): Record<string, string> | Error => {
    const out: Record<string, string> = {};
    for (const k of keys) {
      const v = str(data as Record<string, unknown>, k);
      if (v instanceof Error) return v;
      out[k] = v as string;
    }
    return out;
  };

  /** 선택 필드 claimNonce (RR-13): 없거나 null 이면 undefined, 형식이 틀리면 오류 */
  const nonce = (): string | undefined | Error => {
    const v = (data as Record<string, unknown>).claimNonce;
    if (v === undefined || v === null) return undefined;
    if (!isClaimNonce(v)) return new Error("'claimNonce' 는 소문자 16진수 32~128자여야 한다.");
    return v;
  };

  switch (t) {
    case 'ping':
      return { ok: true, msg: reqId === undefined ? { t: 'ping' } : { t: 'ping', reqId } };
    case 'create': {
      const f = need('reqId', 'gameId');
      if (f instanceof Error) return fail(f.message);
      const options = data.options;
      if (options !== undefined && options !== null && !isObject(options)) return fail("'options' 는 객체여야 한다.");
      const claimNonce = nonce();
      if (claimNonce instanceof Error) return fail(claimNonce.message);
      const msg: Extract<ClientMessage, { t: 'create' }> = { t: 'create', reqId: f.reqId!, gameId: f.gameId!, options: (options ?? {}) as Record<string, unknown> };
      if (claimNonce !== undefined) msg.claimNonce = claimNonce;
      return { ok: true, msg };
    }
    case 'join': {
      const f = need('reqId', 'gameId', 'roomCode', 'seatId');
      if (f instanceof Error) return fail(f.message);
      const claimNonce = nonce();
      if (claimNonce instanceof Error) return fail(claimNonce.message);
      const msg: Extract<ClientMessage, { t: 'join' }> = { t: 'join', reqId: f.reqId!, gameId: f.gameId!, roomCode: f.roomCode!, seatId: f.seatId! };
      if (claimNonce !== undefined) msg.claimNonce = claimNonce;
      return { ok: true, msg };
    }
    case 'resume': {
      const f = need('reqId', 'gameId', 'roomId', 'seatId', 'reconnectKey');
      if (f instanceof Error) return fail(f.message);
      return {
        ok: true,
        msg: {
          t: 'resume',
          reqId: f.reqId!,
          gameId: f.gameId!,
          roomId: f.roomId!,
          seatId: f.seatId!,
          reconnectKey: f.reconnectKey!,
        },
      };
    }
    case 'cmd': {
      const f = need('gameId', 'roomId', 'commandId', 'type');
      // 명령은 reqId 가 없으면 commandId 로 오류를 짝지을 수 있게 돌려준다
      const cmdReq = reqId ?? (typeof data.commandId === 'string' && data.commandId.length <= LIMITS.commandId ? data.commandId : undefined);
      if (f instanceof Error) return { ok: false, reqId: cmdReq, message: f.message };
      const ev = data.expectedVersion;
      if (typeof ev !== 'number' || !Number.isSafeInteger(ev) || ev < 0) {
        return { ok: false, reqId: cmdReq, message: "'expectedVersion' 은 0 이상의 정수여야 한다." };
      }
      const msg: ClientMessage = {
        t: 'cmd',
        gameId: f.gameId!,
        roomId: f.roomId!,
        commandId: f.commandId!,
        expectedVersion: ev,
        type: f.type!,
        payload: data.payload === undefined ? {} : data.payload,
      };
      if (reqId !== undefined) msg.reqId = reqId;
      return { ok: true, msg };
    }
    default:
      return fail(`모르는 메시지 종류다: ${t.slice(0, 40)}`);
  }
}
