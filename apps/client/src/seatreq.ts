/**
 * 좌석 요청 흐름(좌석 복구 계약 v2 R6·R7, ARCHITECTURE 10.2).
 *
 * 1. sendSeatRequest: 보내기 전에 보류 기록(pending.ts)을 적고, 그 요청 키로 create/join을 보낸다.
 *    - 응답 유실(보낸 뒤 끊김): 화면이 기다리는 동안 net.ts가 같은 메시지를 다시 보낸다. 끊긴 뒤 15초 안에 못 보내면 UNCONFIRMED.
 *    - joined(새로 실행했든 recovered든): 좌석을 먼저 저장하고 그 키의 기록을 모두 지운다.
 *    - 서버가 이 요청에 답한 거절(빈도 제한·일시 오류 제외): 실행되지 않았다 → 이 탭 기록만 지운다(같은 키를 기다리는 다른 탭 기록은 그 탭이 정리).
 *    - REQUEST_EXPIRED·REQUEST_KEY_REUSED: 그 키는 다시 쓸 수 없다 → 그 키 기록을 모두 지우고 새 키로 한 번만 다시 보낸다
 *      (포기했거나 지워진 요청을 되살리는 것이 아니라 사용자가 지금 누른 새 요청이다).
 *    - 한 번도 싣지 않고 끝남(연결 실패·의도한 떠남): 서버는 모른다 → 이 탭 기록을 지운다.
 *    - 그 밖(결과 미확인·떠남·일시 오류): 기록을 남긴다(released). 같은 화면의 [다시 시도]는 같은 키, 다른 화면은 recover로 확인.
 *    - 의도한 떠남(signal abort) 뒤에 늦게 온 joined는 좌석만 저장한다(자동 이동 없음, 홈 '이 기기에서 들어갔던 방'에 보인다).
 *
 * 2. sweepRecords: 주인 탭이 기다리지 않는 기록(떠남·새로 고침·탭 닫힘·결과 미확인)을 recover로 **확인만** 한다(실행하지 않음, R4).
 *    - 찾음 → 좌석 저장, 그 키 기록 삭제. REQUEST_EXPIRED → 삭제. REQUEST_NOT_FOUND(abandon=true로 묘비를 남김) → 삭제.
 *    - 연결 실패·빈도 제한·일시 오류 → 남겨 두고 나중에.
 *    - 다른 탭이 아직 기다리는 키는 건드리지 않는다. peekLive면 abandon 없이 읽기만 한다(그 탭의 요청을 막지 않음).
 *    - recover는 연결을 그 좌석에 묶으므로 화면의 연결(connection())이 아니라 잠깐 쓰는 확인 연결을 열고 끝나면 닫는다
 *      (지금 화면의 방 묶음·기다리는 요청을 깨지 않게). 화면 연결이 제한 벌점 중이면 열지 않는다(빈도 제한 존중).
 *    - 확인은 한 번에 하나씩 차례로(동시에 여러 확인 연결을 열지 않음), 한 번에 최대 8개 키.
 *
 * 3. findSameDeviceJoinSeat(R7 보완): 코드 입장이 ROOM_FULL로 끝났을 때, 같은 기기의 다른 탭이 같은 코드로 먼저 앉았는지 확인한다.
 *    - 기기 공유 키는 탭 사이 저장소 전파가 비동기라(Chromium은 렌더러마다 저장소 사본을 두고 바뀜을 나중에 전함) 두 탭이 거의 동시에
 *      기록을 열면 키가 둘이 될 수 있다. 그러면 먼저 처리된 키가 B 좌석을 얻고 다른 키는 ROOM_FULL이다(서버 좌석은 A·B 그대로).
 *    - 진 탭은 실패 화면 전에: 이 기기에 그 코드 좌석이 저장됐으면 그 좌석, 같은 코드의 다른 키 입장 기록이 보이면 recover로 **확인만**
 *      (실행하지 않음, 기다리는 탭이 있으면 abandon 없이). 아무것도 안 보이면 저장소 바뀜(storage 사건·짧은 주기)을 최대
 *      SAME_DEVICE_RECHECK_MS 기다리며 다시 본다. 남의 좌석을 되찾는 길이 아니다: 이 기기 저장소에 있는 키·좌석만 쓴다.
 *
 * 키·기록 원문은 로그에 남기지 않는다.
 */
import type { JoinResult, ServerMessage } from '../../../packages/room-core/src/contracts.ts';
import { Connection, connection, TransportError } from './net.ts';
import {
  beginWaiting,
  deleteKey,
  deleteRecord,
  endWaiting,
  groupByKey,
  joinPurpose,
  listRecords,
  openRecord,
  openSharedRecord,
  recordsFor,
  REC_PREFIX,
  tabLocks,
  type KeyGroup,
  type PendingRecord,
  type RecordSpec,
} from './pending.ts';
import { findSeatByCode, saveSeat, SEAT_PREFIX, storageAvailable, type StoredSeat } from './storage.ts';

/** 서버가 답했어도 결과 확정이 아닌 코드(실행 전 단계의 거절·일시 오류): 기록을 남긴다 */
export const TRANSIENT_REPLY = new Set(['RATE_LIMITED', 'INTERNAL', 'CLOSED']);
/** 이 키는 다시 쓸 수 없다(포기·방 삭제 묘비, 다른 내용에 쓰인 키) */
export const DEAD_KEY = new Set(['REQUEST_EXPIRED', 'REQUEST_KEY_REUSED']);
/** 한 번 확인에서 다루는 최대 키 수(확인 연결의 토큰 버킷 20 안) */
export const SWEEP_MAX_KEYS = 8;

/** 기록·좌석에 쓸 수 있는 최소 연결(시험에서 가짜로 바꾼다) */
export interface SeatConn {
  create(options: unknown, opts: { signal?: AbortSignal; requestKey?: string; onLate?: (m: ServerMessage) => void }): Promise<JoinResult>;
  join(code: string, opts: { signal?: AbortSignal; requestKey?: string; onLate?: (m: ServerMessage) => void }): Promise<JoinResult>;
}

export interface ProbeConn {
  recover(requestKey: string, abandon: boolean): Promise<JoinResult>;
  dispose(): void;
}

function viewCode(r: JoinResult): string | null {
  const v = r.view as { code?: unknown } | null;
  return v && typeof v.code === 'string' ? v.code : null;
}

export function seatFromResult(r: JoinResult, fallbackCode = ''): StoredSeat {
  return { roomId: r.roomId, seatId: r.seatId, reconnectKey: r.reconnectKey, code: viewCode(r) ?? fallbackCode };
}

function fallbackCode(rec: Pick<PendingRecord, 'kind' | 'params'>): string {
  return rec.kind === 'join' && typeof rec.params === 'string' ? rec.params : '';
}

export interface SeatRequest {
  spec: RecordSpec;
  /** R7 기기 공유 키('rematch:*'·'join:*') */
  shared: boolean;
  /** 이 화면이 앞서 연 기록(같은 탭 연타·[다시 시도]는 같은 기록·같은 키) */
  reuse?: PendingRecord | null;
  /** 화면이 떠날 때(의도한 떠남) abort */
  signal?: AbortSignal;
  conn?: SeatConn;
  /** 기록을 열 때마다 알린다(화면이 다음 [다시 시도]에 같은 기록을 쓰도록 보관) */
  onRecord?: (rec: PendingRecord) => void;
}

/** 늦게 온 응답(의도한 떠남 뒤) 또는 거절로 기록을 정리한다 */
function settleByReply(rec: PendingRecord, code: string): 'dead' | 'rejected' | 'transient' {
  if (DEAD_KEY.has(code)) {
    deleteKey(rec.key);
    return 'dead';
  }
  if (TRANSIENT_REPLY.has(code)) return 'transient';
  // 서버가 이 요청을 실행하지 않았다고 답했다(결과 확정): 이 탭 기록만 지운다
  deleteRecord(rec.id);
  return 'rejected';
}

/**
 * 보류 기록을 적고(보내기 전에) 그 키로 create/join을 보낸다. joined면 좌석을 저장하고 기록을 지운 뒤 결과를 돌려준다.
 * 실패하면 TransportError를 그대로 던진다(기록을 남길지는 위 규칙).
 */
export async function sendSeatRequest(req: SeatRequest): Promise<JoinResult> {
  const conn: SeatConn = req.conn ?? connection();
  // 기기 공유 기록은 탭 사이 잠금이 있으면 차례로 연다(키가 둘이 되는 일을 줄임). 없으면 지금 바로(동기) 연다
  const locks = req.shared ? tabLocks() : null;
  const open = (reuse: PendingRecord | null | undefined): PendingRecord | Promise<PendingRecord> =>
    locks ? openSharedRecord(locks, req.spec, { reuse }) : openRecord(req.spec, { shared: req.shared, reuse });
  let rec = locks ? await open(req.reuse) : (open(req.reuse) as PendingRecord);
  for (let attempt = 0; ; attempt++) {
    req.onRecord?.(rec);
    beginWaiting(rec.id);
    const cur = rec;
    const onLate = (m: ServerMessage): void => {
      if (m.t === 'joined') {
        // 떠난 뒤에 도착한 좌석: 저장만 한다(자동 이동 없음). 좌석 반납(leave)은 범위 밖(R9)
        saveSeat(seatFromResult(m.result, fallbackCode(cur)));
        deleteKey(cur.key);
      } else if (m.t === 'error') {
        settleByReply(cur, m.code);
      }
    };
    try {
      const opts = { signal: req.signal, requestKey: cur.key, onLate };
      const r = cur.kind === 'create' ? await conn.create(cur.params, opts) : await conn.join(String(cur.params), opts);
      endWaiting(cur.id);
      saveSeat(seatFromResult(r, fallbackCode(cur)));
      deleteKey(cur.key);
      return r;
    } catch (e) {
      endWaiting(cur.id);
      if (!(e instanceof TransportError)) throw e;
      if (e.info.reply) {
        const how = settleByReply(cur, e.code);
        if (how === 'dead' && attempt === 0 && !req.signal?.aborted) {
          // 그 키는 포기됐거나(다른 화면이 확인하며 묘비를 남김) 그 방이 지워졌다: 사용자가 지금 누른 요청을 새 키로 한 번 보낸다
          rec = locks ? await open(null) : (open(null) as PendingRecord);
          continue;
        }
      } else if (!e.info.maybeSent) {
        // 한 번도 싣지 않았다: 서버는 이 요청을 모른다
        deleteRecord(cur.id);
      }
      throw e;
    }
  }
}

export interface SweepOptions {
  /** 이 기록만 본다 */
  filter?: (r: PendingRecord) => boolean;
  /** 다른 탭이 아직 기다리는 키도 읽기만(abandon 없이) 확인한다 */
  peekLive?: boolean;
  /** 확인 연결(시험용). 기본은 잠깐 쓰는 새 Connection */
  openProbe?: () => ProbeConn;
  /** 제한 벌점 판정에 쓸 화면 연결(시험용). 기본 connection() */
  main?: { penalized(): boolean };
}

export interface SweepResult {
  /** 되찾아 이 기기에 저장한 좌석 */
  found: StoredSeat[];
  /** 서버에 기록이 없거나(포기 묘비를 남김) 만료되어 지운 키 수 */
  cleared: number;
  /** 확인하지 못해 남긴 키 수(연결 실패·빈도 제한·일시 오류·한도 초과) */
  unchecked: number;
  /** 다른 탭이 아직 기다려서 결과를 정하지 않은 키 수 */
  waitingElsewhere: number;
}

function defaultProbe(): ProbeConn {
  return new Connection();
}

let chain: Promise<unknown> = Promise.resolve();

/**
 * 주인 없는 보류 기록을 recover로 확인한다. 동시에 부르면 차례로 돈다(확인 연결을 한 번에 하나만).
 * 확인할 것이 없으면 연결을 열지 않는다.
 */
export function sweepRecords(opts: SweepOptions = {}): Promise<SweepResult> {
  const run = chain.then(
    () => doSweep(opts),
    () => doSweep(opts),
  );
  chain = run.catch(() => undefined);
  return run;
}

async function doSweep(opts: SweepOptions): Promise<SweepResult> {
  // 화면이 바뀌는 순간 앞 화면의 요청이 취소·해제되며 기록을 released로 바꾸는 처리(약속 반응)를 먼저 끝낸다
  await new Promise<void>((r) => window.setTimeout(r, 0));
  const res: SweepResult = { found: [], cleared: 0, unchecked: 0, waitingElsewhere: 0 };
  const now = Date.now();
  const filter = opts.filter ?? ((): boolean => true);
  const todo: Array<{ g: KeyGroup; abandon: boolean }> = [];
  for (const g of groupByKey(listRecords(now).filter(filter), now)) {
    // 이 탭이 지금 보내는 키는 그 화면이 다룬다
    if (g.waitingHere) continue;
    if (g.live) {
      if (opts.peekLive) todo.push({ g, abandon: false });
      else res.waitingElsewhere += 1;
      continue;
    }
    todo.push({ g, abandon: true });
  }
  if (todo.length === 0) return res;
  if (todo.length > SWEEP_MAX_KEYS) {
    res.unchecked += todo.length - SWEEP_MAX_KEYS;
    todo.length = SWEEP_MAX_KEYS;
  }
  if ((opts.main ?? connection()).penalized()) {
    // 서버가 이 IP를 제한하는 중: 확인 연결을 더 열지 않는다
    res.unchecked += todo.length;
    return res;
  }
  const probe = (opts.openProbe ?? defaultProbe)();
  try {
    for (const t of todo) {
      const fb = fallbackCode(t.g.records[0]);
      try {
        const r = await probe.recover(t.g.key, t.abandon);
        const seat = seatFromResult(r, fb);
        saveSeat(seat);
        deleteKey(t.g.key);
        res.found.push(seat);
      } catch (e) {
        const te = e instanceof TransportError ? e : null;
        if (!te || !te.info.reply) {
          // 연결 실패·끊김: 남겨 두고 나중에. 이번 확인은 여기서 멈춘다(같은 실패를 되풀이하지 않게)
          res.unchecked += 1;
          if (te && (te.code === 'CONNECT_TIMEOUT' || te.code === 'DISCONNECTED' || te.code === 'RELEASED')) {
            res.unchecked += todo.length - todo.indexOf(t) - 1;
            break;
          }
          continue;
        }
        if (te.code === 'REQUEST_EXPIRED' || (te.code === 'REQUEST_NOT_FOUND' && t.abandon)) {
          deleteKey(t.g.key);
          res.cleared += 1;
        } else if (te.code === 'REQUEST_NOT_FOUND') {
          // 다른 탭이 아직 보내는 중이고 서버에는 아직 없다: 그 탭이 정한다
          res.waitingElsewhere += 1;
        } else if (TRANSIENT_REPLY.has(te.code)) {
          res.unchecked += 1;
        } else {
          // 이 서버로는 확인할 수 없는 키(형식 오류·모르는 메시지 등): 남겨 두면 24시간 동안 '확인 중'에 묶이므로 지운다
          console.warn('[좌석 복구] 확인할 수 없는 보류 기록을 지웠어요', te.code);
          deleteKey(t.g.key);
          res.cleared += 1;
        }
      }
    }
  } finally {
    probe.dispose();
  }
  return res;
}

// ---------------------------------------------------------------- 같은 기기 두 탭 같은 코드 입장(R7 보완)

/** ROOM_FULL 뒤 같은 기기 다른 탭의 좌석·기록이 이 탭에 보이기를 기다리는 최대 시간 */
export const SAME_DEVICE_RECHECK_MS = 1500;
/** 그동안 storage 사건이 없어도 다시 보는 간격(사건을 놓치는 브라우저 대비) */
export const SAME_DEVICE_POLL_MS = 250;

export interface SameDeviceOptions {
  /** 이 탭이 보내 ROOM_FULL을 받은 요청 키(확인에서 뺀다: 서버가 실행하지 않았다) */
  exceptKey?: string | null;
  /** 최대 기다림(기본 SAME_DEVICE_RECHECK_MS) */
  waitMs?: number;
  /** 화면이 떠나면 abort: 곧바로 멈춘다 */
  signal?: AbortSignal;
  /** 확인(시험용). 기본 sweepRecords */
  sweep?: (o: SweepOptions) => Promise<SweepResult>;
  /** 저장소 바뀜 기다리기(시험용). 기본: storage 사건('wm:seat:*'·'wm:req:*') 또는 ms 지남 또는 abort */
  waitChange?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function waitStorageChange(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    let timer = 0;
    const done = (): void => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const onStorage = (e: Event): void => {
      const k = (e as StorageEvent).key;
      if (k === null || k === undefined || k.startsWith(SEAT_PREFIX) || k.startsWith(REC_PREFIX)) done();
    };
    window.addEventListener('storage', onStorage);
    signal?.addEventListener('abort', done);
    timer = window.setTimeout(done, Math.max(0, ms));
  });
}

/**
 * 코드 입장이 ROOM_FULL로 끝난 탭이 실패 화면을 보이기 전에 부른다(R7 '같은 기기 두 탭의 같은 코드 입장 → 한 좌석'의 보완).
 * 이 기기의 다른 탭이 같은 코드로 먼저 앉았으면 그 좌석(이 기기 저장소에 저장한 뒤)을, 아니면 null을 돌려준다.
 * - 이 기기에 그 코드 좌석이 저장돼 있다 → 그 좌석.
 * - 같은 코드의 다른 키 입장 기록이 있다 → sweepRecords(peekLive)로 recover 확인만(실행 없음). 찾으면 좌석이 저장된다.
 *   한 키는 한 번만 확인한다(연결 실패여도 다시 두드리지 않는다 — 실패 화면의 [다시 시도]가 공유 키로 같은 요청을 다시 보낸다).
 * - 둘 다 없으면 저장소 바뀜을 기다렸다 다시 본다(최대 waitMs). 저장소를 못 쓰는 브라우저는 탭끼리 나눌 것이 없으므로 기다리지 않는다.
 */
export async function findSameDeviceJoinSeat(rawCode: string, opts: SameDeviceOptions = {}): Promise<StoredSeat | null> {
  const code = rawCode.toUpperCase();
  const purpose = joinPurpose(code);
  const sweep = opts.sweep ?? sweepRecords;
  const waitChange = opts.waitChange ?? waitStorageChange;
  const deadline = Date.now() + (opts.waitMs ?? SAME_DEVICE_RECHECK_MS);
  const checked = new Set<string>();
  if (opts.exceptKey) checked.add(opts.exceptKey);
  const canShare = storageAvailable();
  for (;;) {
    if (opts.signal?.aborted) return null;
    const seat = findSeatByCode(code);
    if (seat) return seat;
    const fresh = new Set(recordsFor(purpose).map((r) => r.key).filter((k) => !checked.has(k)));
    if (fresh.size > 0) {
      for (const k of fresh) checked.add(k);
      const res = await sweep({ filter: (r) => r.purpose === purpose && fresh.has(r.key), peekLive: true });
      if (opts.signal?.aborted) return null;
      const got = res.found.find((s) => s.code.toUpperCase() === code) ?? findSeatByCode(code);
      if (got) return got;
      continue;
    }
    const left = deadline - Date.now();
    if (left <= 0 || !canShare) return null;
    await waitChange(Math.min(left, SAME_DEVICE_POLL_MS), opts.signal);
  }
}
