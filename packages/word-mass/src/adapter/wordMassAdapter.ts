/**
 * 《말의 질량 보존 메신저》 GameAdapter. ARCHITECTURE 4.2.
 *
 * - 분석기와 사전은 주입받는다(실제 서버: analyzer/index.ts의 analyze, dict/registry.ts의 getCompiledDict).
 * - 모든 쓰기는 room-core가 연 BEGIN IMMEDIATE 트랜잭션 안에서 한다. 거절은 쓰기 전에 결정한다.
 * - 영수증·거절 상세에는 원문(메시지 본문이나 그 일부)을 절대 넣지 않는다.
 */
import type { DatabaseSync } from 'node:sqlite';
import type {
  AdapterResult,
  CommandContext,
  GameAdapter,
  JoinCheck,
  Requester,
  RoomMeta,
  SeatId,
  Tx,
} from '../../../room-core/src/contracts.ts';
import {
  FRESH_VERSION_TYPES,
  GAME_ID,
  INITIAL_PER_SEAT,
  MAX_TEXT_LEN,
  RETENTION_MS,
  SEATS,
  SESSION_MS,
  otherSeat,
  type AggregateReceipt,
  type Analysis,
  type AnalyzeOptions,
  type CardId,
  type ChatMessageView,
  type CompiledDict,
  type EndReason,
  type MoveLine,
  type Seat,
  type SendPayload,
  type SendReceipt,
  type SenseChoice,
  type WMCreateOptions,
  type WMReceipt,
  type WMRejectCode,
  type WMView,
} from '../contracts.ts';
import { checkMoves, normalizeMoves, sameMoves, type Balances } from '../ledger/pure.ts';
import { dictFingerprint } from '../dict/fingerprint.ts';
import { computeAggregate } from './aggregate.ts';
import { migrateWordMass } from './schema.ts';
import { WmStore, type RoomRow } from './store.ts';

/** 시작하지 않은 로비 보관 시간(생성 후 6시간이 지나면 삭제) */
export const LOBBY_TTL_MS = 6 * 60 * 60 * 1000;
/** 정규화 전 원문 최대 길이(남용 방지용 상한. 정규화 후 상한은 분석기가 MAX_TEXT_LEN으로 검사) */
export const MAX_RAW_TEXT_LEN = MAX_TEXT_LEN * 10;
export const CARD_IDS: readonly CardId[] = ['last-train', 'apology-night', 'free-talk'];
const DEFAULT_CARD: CardId = 'free-talk';
const MAX_CHOICES = 64;
const MAX_PREVIEW_LINES = 256;
const MAX_ID_LEN = 128;

export interface WordMassDeps {
  getDict(version: string): CompiledDict;
  analyze(text: string, dict: CompiledDict, opts?: AnalyzeOptions): Analysis;
  currentDictVersion: string;
}

export interface WordMassAdapterOptions extends WordMassDeps {
  /** true면 create 옵션 dictVersion으로 사전 버전을 고를 수 있다(테스트·관리용) */
  allowDictOverride?: boolean;
  /** 방별 접속 중인 좌석(전송 계층이 주입). 없으면 모두 미접속으로 본다 */
  presence?: (roomId: string) => ReadonlySet<Seat>;
}

const MSG: Record<WMRejectCode, string> = {
  STALE_VERSION: '방 상태가 바뀌었어요. 최신 화면을 확인한 뒤 다시 보내 주세요.',
  INVALID_PAYLOAD: '명령 내용이 올바르지 않아요.',
  NOT_ACTIVE: '아직 대화가 시작되지 않았어요. 두 사람 모두 "시작"을 눌러야 해요.',
  ROOM_CLOSED: '이미 끝난 대화예요. 더 보내거나 바꿀 수 없어요.',
  NOT_LOBBY: '대화가 이미 시작되어 카드나 준비 상태를 바꿀 수 없어요.',
  PARTNER_MISSING: '상대가 아직 들어오지 않았어요. 초대 코드를 먼저 보내 주세요.',
  EMPTY_MESSAGE: '보낼 내용이 없어요.',
  ANALYSIS_ERROR: '등록되지 않았거나 쓸 수 없는 표현이 있어요. 표시된 부분을 고쳐 주세요.',
  SENSE_REQUIRED: '뜻을 골라야 하는 낱말이 있어요. 뜻을 고른 뒤 보내 주세요.',
  SENSE_INVALID: '고른 뜻이 문장과 맞지 않아요. 다시 골라 주세요.',
  PREVIEW_MISMATCH: '보여 드린 이동 내역과 서버 분석이 달라요. 새 내역을 확인하고 다시 보내 주세요.',
  INSUFFICIENT: '주머니에 남은 낱말이 모자라 문장 전체를 보낼 수 없어요. 초안은 그대로 남아 있어요.',
  UNKNOWN_LEXEME: '이 방 사전에 없는 낱말이에요.',
  SIGNAL_ACTIVE: '이미 손을 내밀고 있어요. 먼저 거둔 뒤 다시 내밀어 주세요.',
  NO_SIGNAL: '거두거나 숨길 손 내밀기가 없어요.',
  UNKNOWN_SEQ: '확인할 수 있는 받은 메시지가 아니에요.',
  MESSAGE_LIMIT: '이 방은 메시지 수 상한(300개)에 닿았어요. 대화를 끝내고 새 판을 열어 주세요.',
};

type Live = 'lobby' | 'active' | 'expired' | 'ended';

function reject(code: WMRejectCode, detail?: unknown, message?: string): AdapterResult<WMReceipt> {
  return detail === undefined
    ? { kind: 'reject', code, message: message ?? MSG[code] }
    : { kind: 'reject', code, message: message ?? MSG[code], detail };
}

function commit(receipt: WMReceipt, bumpVersion = true): AdapterResult<WMReceipt> {
  return bumpVersion ? { kind: 'commit', receipt } : { kind: 'commit', receipt, bumpVersion: false };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNatInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
}

function asSeat(seatId: SeatId): Seat {
  if (seatId === 'A' || seatId === 'B') return seatId;
  throw new Error('알 수 없는 좌석');
}

function livePhase(room: RoomRow, now: number): Live {
  if (room.phase === 'active' && room.endsAt !== null && now >= room.endsAt) return 'expired';
  return room.phase;
}

/** send 페이로드 형식 검사(내용 판단은 분석기가 한다) */
function parseSendPayload(p: unknown): SendPayload | null {
  if (!isObj(p)) return null;
  if (typeof p.text !== 'string') return null;
  const rawChoices = p.choices === undefined ? [] : p.choices;
  if (!Array.isArray(rawChoices) || rawChoices.length > MAX_CHOICES) return null;
  const choices: SenseChoice[] = [];
  for (const c of rawChoices) {
    if (!isObj(c)) return null;
    if (!isNatInt(c.start) || !isNatInt(c.end) || c.end <= c.start) return null;
    if (typeof c.surface !== 'string' || c.surface.length > MAX_RAW_TEXT_LEN) return null;
    if (typeof c.lexemeId !== 'string' || c.lexemeId.length === 0 || c.lexemeId.length > MAX_ID_LEN) return null;
    choices.push({ start: c.start, end: c.end, surface: c.surface, lexemeId: c.lexemeId });
  }
  const pv = p.preview;
  if (!isObj(pv) || typeof pv.canonical !== 'string' || pv.canonical.length > MAX_RAW_TEXT_LEN * 2) return null;
  if (!Array.isArray(pv.moves) || pv.moves.length > MAX_PREVIEW_LINES) return null;
  const moves: MoveLine[] = [];
  for (const m of pv.moves) {
    if (!isObj(m)) return null;
    if (typeof m.lexemeId !== 'string' || m.lexemeId.length === 0 || m.lexemeId.length > MAX_ID_LEN) return null;
    if (!isNatInt(m.count)) return null;
    moves.push({ lexemeId: m.lexemeId, count: m.count });
  }
  return { text: p.text, choices, preview: { canonical: pv.canonical, moves } };
}

export function createWordMassAdapter(opts: WordMassAdapterOptions): GameAdapter<WMView, WMReceipt> {
  const { getDict, analyze, currentDictVersion } = opts;
  const allowDictOverride = opts.allowDictOverride === true;
  const presence = opts.presence;

  function mustRoom(st: WmStore, roomId: string): RoomRow {
    const room = st.getRoom(roomId);
    if (!room) throw new Error('wm 방 행이 없습니다');
    return room;
  }

  /** 종료 처리: 집계 영수증 저장 → 원문·원장·손 내밀기·잔액 삭제 → phase ended */
  function finalize(st: WmStore, room: RoomRow, now: number, reason: EndReason, endedBy: Seat | null): AggregateReceipt {
    const dict = getDict(room.dictVersion);
    const agg = computeAggregate({
      dict,
      cardId: room.cardId,
      startedAt: room.startedAt,
      endedAt: now,
      reason,
      endedBy,
      ledger: st.ledger(room.roomId),
      balances: st.balances(room.roomId),
      messageCount: st.messageCounts(room.roomId),
    });
    st.finish(room.roomId, now, reason, endedBy, now + RETENTION_MS, JSON.stringify(agg));
    st.deleteLiveRows(room.roomId);
    return agg;
  }

  function handleSend(st: WmStore, room: RoomRow, ctx: CommandContext, seat: Seat, payload: unknown): AdapterResult<WMReceipt> {
    const live = livePhase(room, ctx.now);
    if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
    if (live === 'lobby') return reject('NOT_ACTIVE');
    // 지나치게 긴 원문은 다른 형식 검사보다 먼저 TOO_LONG으로 거절한다(분석 비용 상한)
    if (isObj(payload) && typeof payload.text === 'string' && payload.text.length > MAX_RAW_TEXT_LEN) {
      return reject('ANALYSIS_ERROR', { errors: [{ code: 'TOO_LONG', start: 0, end: 0 }] });
    }
    const p = parseSendPayload(payload);
    if (!p) return reject('INVALID_PAYLOAD');
    if (p.text.trim().length === 0) return reject('EMPTY_MESSAGE');

    // 서버가 원문을 방의 사전 버전으로 다시 분석한다(최종 권한)
    const dict = getDict(room.dictVersion);
    const a = analyze(p.text, dict, { choices: p.choices });

    if (a.errors.length > 0) {
      if (a.errors.every((e) => e.code === 'EMPTY')) return reject('EMPTY_MESSAGE');
      // 상세에는 오류 코드와 구간만 담는다(표면형·안내 문구에는 원문 일부가 들어 있으므로 제외)
      return reject('ANALYSIS_ERROR', { errors: a.errors.map((e) => ({ code: e.code, start: e.start, end: e.end })) });
    }
    if (a.invalidChoices.length > 0) {
      return reject('SENSE_INVALID', {
        invalid: a.invalidChoices.map((c) => ({ start: c.start, end: c.end, lexemeId: c.lexemeId })),
      });
    }
    if (a.pendingSenses.length > 0) {
      return reject('SENSE_REQUIRED', {
        pending: a.pendingSenses.map((ps) => ({
          start: ps.start,
          end: ps.end,
          candidates: ps.candidates.map((c) => c.lexemeId),
        })),
      });
    }
    if (!a.ok) return reject('ANALYSIS_ERROR', { errors: [] });
    if (a.canonical.length === 0) return reject('EMPTY_MESSAGE');

    const moves = normalizeMoves(a.moves);
    for (const m of moves) {
      if (!dict.moving.has(m.lexemeId)) return reject('UNKNOWN_LEXEME', { lexemeId: m.lexemeId });
    }
    if (!sameMoves(moves, p.preview.moves)) return reject('PREVIEW_MISMATCH', { moves });

    // 잔액 확인(문장 전체가 충분할 때만 진행)
    const bal: Balances = { A: {}, B: {} };
    for (const m of moves) {
      const b = st.balance(room.roomId, m.lexemeId);
      if (!b) return reject('UNKNOWN_LEXEME', { lexemeId: m.lexemeId });
      bal.A[m.lexemeId] = b.A;
      bal.B[m.lexemeId] = b.B;
    }
    const check = checkMoves(bal, seat, moves);
    if (!check.ok) return reject('INSUFFICIENT', { shortages: check.shortages });

    // ---- 여기부터 쓰기(한 트랜잭션) ----
    const to = otherSeat(seat);
    const seq = room.nextSeq;
    st.takeSeq(room.roomId, seq);
    for (const m of moves) {
      st.move(room.roomId, m.lexemeId, m.count, seat);
      st.insertLedger(room.roomId, seq, ctx.commandId, room.dictVersion, m.lexemeId, m.count, seat, to);
    }
    st.insertMessage(room.roomId, seq, seat, a.canonical, moves, ctx.now, ctx.commandId);
    const after: SendReceipt['after'] = {};
    for (const m of moves) {
      const b = st.balance(room.roomId, m.lexemeId);
      if (!b) throw new Error('잔액 행 없음');
      after[m.lexemeId] = { A: b.A, B: b.B };
    }
    const receipt: SendReceipt = {
      kind: 'send',
      seq,
      from: seat,
      to,
      moves,
      after,
      dictVersion: room.dictVersion,
      at: ctx.now,
    };
    return commit(receipt);
  }

  const adapter: GameAdapter<WMView, WMReceipt> = {
    gameId: GAME_ID,
    seatIds: SEATS,

    migrate(db: DatabaseSync) {
      migrateWordMass(db);
    },

    initRoom(tx: Tx, meta: RoomMeta, options: unknown, now: number, requester: Requester | null) {
      const st = new WmStore(tx.db);
      const o: Record<string, unknown> = options === undefined || options === null ? {} : (options as Record<string, unknown>);
      if (!isObj(o)) return { ok: false, code: 'INVALID_OPTIONS', message: '방 만들기 옵션이 올바르지 않아요.' };
      const co = o as WMCreateOptions;

      // 카드
      let cardId: CardId | undefined;
      if (co.cardId !== undefined) {
        if (!CARD_IDS.includes(co.cardId)) {
          return { ok: false, code: 'INVALID_OPTIONS', message: '알 수 없는 시작 카드예요.' };
        }
        cardId = co.cardId;
      }

      // 사전 버전(참가 시점 버전으로 고정)
      let dictVersion = currentDictVersion;
      if (co.dictVersion !== undefined) {
        if (!allowDictOverride) {
          return { ok: false, code: 'INVALID_OPTIONS', message: '사전 버전은 지정할 수 없어요.' };
        }
        if (typeof co.dictVersion !== 'string' || co.dictVersion.length === 0 || co.dictVersion.length > MAX_ID_LEN) {
          return { ok: false, code: 'INVALID_OPTIONS', message: '사전 버전 형식이 올바르지 않아요.' };
        }
        dictVersion = co.dictVersion;
      }
      let dict: CompiledDict;
      try {
        dict = getDict(dictVersion);
      } catch {
        if (dictVersion === currentDictVersion) throw new Error('현재 사전을 불러올 수 없습니다');
        return { ok: false, code: 'UNKNOWN_DICT', message: '그 사전 버전을 찾을 수 없어요.' };
      }

      // 새 판
      const changedRooms: string[] = [];
      if (co.rematchOf !== undefined) {
        if (typeof co.rematchOf !== 'string' || co.rematchOf.length === 0 || co.rematchOf.length > MAX_ID_LEN) {
          return { ok: false, code: 'INVALID_OPTIONS', message: '새 판 요청 형식이 올바르지 않아요.' };
        }
        if (!requester || requester.gameId !== GAME_ID || requester.roomId !== co.rematchOf) {
          return { ok: false, code: 'REMATCH_FORBIDDEN', message: '새 판은 끝난 방에 앉아 있던 사람만 열 수 있어요.' };
        }
        const old = st.getRoom(co.rematchOf);
        if (!old) return { ok: false, code: 'REMATCH_FORBIDDEN', message: '이전 방을 찾을 수 없어요.' };
        if (old.phase !== 'ended') {
          return { ok: false, code: 'REMATCH_NOT_ENDED', message: '대화가 끝난 뒤에 새 판을 열 수 있어요.' };
        }
        if (old.rematchCode !== null) {
          return {
            ok: false,
            code: 'REMATCH_EXISTS',
            message: `이미 새 판이 열렸어요. 초대 코드 ${old.rematchCode}로 들어가 주세요.`,
          };
        }
        if (!st.setRematch(old.roomId, meta.code)) throw new Error('새 판 기록 실패');
        changedRooms.push(old.roomId);
        if (cardId === undefined) cardId = old.cardId;
      }

      st.insertRoom(meta.roomId, dict.version, dict.rulesVersion, cardId ?? DEFAULT_CARD, now);
      // 새 지급: 모든 이동 표제어 A=1, B=1
      st.insertBalances(meta.roomId, dict.movingIds, INITIAL_PER_SEAT, INITIAL_PER_SEAT);
      return changedRooms.length ? { ok: true, changedRooms } : { ok: true };
    },

    canJoin(tx: Tx, meta: RoomMeta, now: number): JoinCheck {
      const room = new WmStore(tx.db).getRoom(meta.roomId);
      if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', message: '방을 찾을 수 없어요.' };
      if (room.phase !== 'lobby') return { ok: false, code: 'ROOM_CLOSED', message: '이미 시작했거나 끝난 방이에요.' };
      if (now >= room.createdAt + LOBBY_TTL_MS) {
        return { ok: false, code: 'ROOM_CLOSED', message: '초대 기한(6시간)이 지난 방이에요.' };
      }
      return { ok: true };
    },

    onSeatJoined(tx: Tx, meta: RoomMeta, seatId: SeatId) {
      new WmStore(tx.db).setJoined(meta.roomId, asSeat(seatId));
    },

    requiresFreshVersion(type: string): boolean {
      return (FRESH_VERSION_TYPES as readonly string[]).includes(type);
    },

    handle(tx: Tx, ctx: CommandContext, type: string, payload: unknown): AdapterResult<WMReceipt> {
      const st = new WmStore(tx.db);
      const seat = asSeat(ctx.seatId);
      const other = otherSeat(seat);
      const room = mustRoom(st, ctx.meta.roomId);
      const live = livePhase(room, ctx.now);
      const p = isObj(payload) ? payload : null;

      switch (type) {
        case 'selectCard': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'lobby') return reject('NOT_LOBBY');
          const cardId = p?.cardId;
          if (typeof cardId !== 'string' || !CARD_IDS.includes(cardId as CardId)) return reject('INVALID_PAYLOAD');
          st.setCard(room.roomId, cardId as CardId);
          return commit({ kind: 'selectCard', cardId: cardId as CardId });
        }

        case 'ready': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'lobby') return reject('NOT_LOBBY');
          if (typeof p?.ready !== 'boolean') return reject('INVALID_PAYLOAD');
          const ready = p.ready;
          if (ready && !room.joined[other]) return reject('PARTNER_MISSING');
          st.setReady(room.roomId, seat, ready);
          const bothReady = ready && room.ready[other];
          if (bothReady) {
            const endsAt = ctx.now + SESSION_MS;
            st.start(room.roomId, ctx.now, endsAt);
            return commit({ kind: 'ready', seat, ready, started: true, startedAt: ctx.now, endsAt });
          }
          return commit({ kind: 'ready', seat, ready, started: false });
        }

        case 'send':
          return handleSend(st, room, ctx, seat, payload);

        case 'signal': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'active') return reject('NOT_ACTIVE');
          const lexemeId = p?.lexemeId;
          if (typeof lexemeId !== 'string' || lexemeId.length === 0 || lexemeId.length > MAX_ID_LEN) {
            return reject('INVALID_PAYLOAD');
          }
          if (!getDict(room.dictVersion).moving.has(lexemeId)) return reject('UNKNOWN_LEXEME', { lexemeId });
          if (st.signals(room.roomId)[seat]) return reject('SIGNAL_ACTIVE');
          st.insertSignal(room.roomId, seat, lexemeId, ctx.now);
          return commit({ kind: 'signal', lexemeId }, false);
        }

        case 'withdrawSignal': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'active') return reject('NOT_ACTIVE');
          if (!st.signals(room.roomId)[seat]) return reject('NO_SIGNAL');
          st.deleteSignal(room.roomId, seat);
          return commit({ kind: 'withdrawSignal' }, false);
        }

        case 'hideSignal': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'active') return reject('NOT_ACTIVE');
          const theirs = st.signals(room.roomId)[other];
          if (!theirs || theirs.hidden) return reject('NO_SIGNAL');
          st.hideSignal(room.roomId, other);
          return commit({ kind: 'hideSignal' }, false);
        }

        case 'ack': {
          if (live === 'ended' || live === 'expired') return reject('ROOM_CLOSED');
          if (live !== 'active') return reject('NOT_ACTIVE');
          const seq = p?.seq;
          if (!isNatInt(seq)) return reject('INVALID_PAYLOAD');
          const msg = st.message(room.roomId, seq);
          if (!msg || msg.sender !== other) return reject('UNKNOWN_SEQ');
          if (!msg.acked) st.ack(room.roomId, seq);
          return commit({ kind: 'ack', seq }, false);
        }

        case 'end': {
          if (live === 'ended') return reject('ROOM_CLOSED');
          // 서버 시각으로 이미 20분이 지났으면 만료로 닫는다
          const reason: EndReason = live === 'expired' ? 'expired' : 'manual';
          finalize(st, room, ctx.now, reason, reason === 'manual' ? seat : null);
          return commit({ kind: 'end', at: ctx.now, reason });
        }

        default:
          return reject('INVALID_PAYLOAD', undefined, '알 수 없는 명령이에요.');
      }
    },

    view(db: DatabaseSync, meta: RoomMeta, seatId: SeatId, now: number): WMView {
      const st = new WmStore(db);
      const you = asSeat(seatId);
      const other = otherSeat(you);
      const room = mustRoom(st, meta.roomId);
      const dict = getDict(room.dictVersion);
      const live = livePhase(room, now);
      const online = presence ? presence(meta.roomId) : new Set<Seat>();

      // 주머니: 모든 이동 표제어 키. 종료 뒤에는 집계 영수증의 최종 잔액(움직이지 않은 표제어는 1:1)
      const mine: Record<string, number> = {};
      const theirs: Record<string, number> = {};
      let receipt: AggregateReceipt | null = null;
      if (room.phase === 'ended') {
        receipt = room.aggregateJson ? (JSON.parse(room.aggregateJson) as AggregateReceipt) : null;
        const finals = new Map((receipt?.lines ?? []).map((l) => [l.lexemeId, l.final] as const));
        for (const id of dict.movingIds) {
          const f = finals.get(id) ?? { A: INITIAL_PER_SEAT, B: INITIAL_PER_SEAT };
          mine[id] = f[you];
          theirs[id] = f[other];
        }
      } else {
        const bal = st.balances(room.roomId);
        for (const id of dict.movingIds) {
          const b = bal.get(id) ?? { A: INITIAL_PER_SEAT, B: INITIAL_PER_SEAT };
          mine[id] = b[you];
          theirs[id] = b[other];
        }
      }

      // 메시지·손 내밀기: 진행 중일 때만(서버 시각으로 20분이 지나면 읽기도 닫는다)
      const open = live === 'active';
      const messages: ChatMessageView[] = open
        ? st.messages(room.roomId).map((m) => ({
            seq: m.seq,
            from: m.sender,
            text: m.text,
            moves: m.moves,
            at: m.at,
            acked: m.acked,
          }))
        : [];
      const sig = open ? st.signals(room.roomId) : {};
      const mySig = sig[you];
      const theirSig = sig[other];

      return {
        gameId: GAME_ID,
        roomId: meta.roomId,
        code: meta.code,
        you,
        version: meta.version,
        phase: room.phase,
        dictVersion: room.dictVersion,
        rulesVersion: room.rulesVersion,
        dictHash: dictFingerprint(dict.def),
        roleNames: { A: dict.def.roleNames.A, B: dict.def.roleNames.B },
        cardId: room.cardId,
        seats: {
          A: { joined: room.joined.A, connected: online.has('A'), ready: room.ready.A },
          B: { joined: room.joined.B, connected: online.has('B'), ready: room.ready.B },
        },
        serverNow: now,
        startedAt: room.startedAt,
        endsAt: room.endsAt,
        pockets: { mine, theirs },
        messages,
        signals: {
          // 내 손 내밀기는 상대의 숨김 여부와 무관하게 보인다(상대의 숨김은 내 뷰에 드러나지 않는다)
          mine: mySig ? { lexemeId: mySig.lexemeId, at: mySig.at } : null,
          theirs: theirSig && !theirSig.hidden ? { lexemeId: theirSig.lexemeId, at: theirSig.at } : null,
        },
        ended:
          room.phase === 'ended' && receipt && room.endedAt !== null && room.endReason !== null && room.purgeAt !== null
            ? {
                reason: room.endReason,
                by: room.endedBy,
                at: room.endedAt,
                purgeAt: room.purgeAt,
                receipt,
                rematchCode: room.rematchCode,
              }
            : null,
      };
    },

    tick(tx: Tx, now: number) {
      const st = new WmStore(tx.db);
      const changed: string[] = [];
      for (const roomId of st.expiredRoomIds(now)) {
        // 방 하나의 실패(예: 사전 버전을 불러올 수 없음)가 다른 방의 만료를 막지 않도록 방마다 SAVEPOINT
        tx.db.exec('SAVEPOINT wm_tick_room');
        try {
          finalize(st, mustRoom(st, roomId), now, 'expired', null);
          tx.db.exec('RELEASE SAVEPOINT wm_tick_room');
          changed.push(roomId);
        } catch {
          tx.db.exec('ROLLBACK TO SAVEPOINT wm_tick_room');
          tx.db.exec('RELEASE SAVEPOINT wm_tick_room');
          console.error('[word-mass] 만료 처리 실패(다음 tick에 다시 시도)');
        }
      }
      const purge = st.purgeableRoomIds(now, now - LOBBY_TTL_MS);
      return { changed, purge };
    },

    purgeRoom(tx: Tx, roomId: string) {
      new WmStore(tx.db).purge(roomId);
    },
  };
  return adapter;
}
