/**
 * M1~M6 자동 인수 테스트 공용 도우미 — 실제 분석기·실제 사전·실제 어댑터·실제 room-core.
 *
 * packages/word-mass/src/adapter/testHarness.testutil.ts 의 makeHarness 는 가짜 분석기·가짜 사전을 고정으로 쓴다
 * (getDict·analyze 를 주입할 수 없다). 그래서 여기서 실제 엔진 하니스를 따로 만든다.
 * 가져다 쓰는 것은 엔진과 무관한 시계(FakeClock)와 고정 시드 난수(mulberry32)뿐이다.
 *
 * - 클라이언트 미리보기는 클라이언트 작성기(apps/client/src/composer.ts)와 같은 모듈로 만든다:
 *   analyzer/index.ts 의 analyze + dict/registry.ts 의 getCompiledDict(방의 사전 버전).
 * - WebSocket 테스트는 apps/server/src/main.ts 의 startServer(실제 언어 엔진 연결)를 port 0, ':memory:', 조작 가능한 시계로 띄운다.
 * - 보이지 않는 문자는 소스에 실제 문자로 넣지 않는다(ASCII 이스케이프만).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import type {
  CommandEnvelope,
  CommandResponse,
  JoinResult,
  Requester,
  ServerMessage,
} from '../../packages/room-core/src/contracts.ts';
import { createRoomCore, type RoomCore } from '../../packages/room-core/src/roomCore.ts';
import {
  GAME_ID,
  INITIAL_PER_SEAT,
  TOTAL_PER_LEXEME,
  type Analysis,
  type CompiledDict,
  type GoldenTurn,
  type MoveLine,
  type PendingSense,
  type Seat,
  type SendPayload,
  type SendReceipt,
  type SenseChoice,
  type WMView,
} from '../../packages/word-mass/src/contracts.ts';
import { analyze, choicesFor, formOptions } from '../../packages/word-mass/src/analyzer/index.ts';
import { CURRENT_DICT_VERSION, getCompiledDict } from '../../packages/word-mass/src/dict/registry.ts';
import { resolveChoices } from '../../packages/word-mass/src/dict/golden.ts';
import { createWordMassAdapter } from '../../packages/word-mass/src/adapter/wordMassAdapter.ts';
import { FakeClock, mulberry32 } from '../../packages/word-mass/src/adapter/fakeEngine.testutil.ts';
import { startServer } from '../../apps/server/src/main.ts';
import { RELAXED_LIMITS } from '../../apps/server/src/ws.ts';
import type { RunningServer } from '../../apps/server/src/app.ts';

export { FakeClock, mulberry32 };
export type { RunningServer };

/** 새 방에 쓰는 실제 사전 버전(wm-dict-1.1) */
export const DICT_VERSION = CURRENT_DICT_VERSION;
export const realDict = (version: string = CURRENT_DICT_VERSION): CompiledDict => getCompiledDict(version);

export type Pair = { A: number; B: number };
export type BalanceMap = Record<string, Pair>;

// ===========================================================================
// 1. 실제 엔진 하니스(in-process)
// ===========================================================================

export interface RealHarness {
  db: DatabaseSync;
  clock: FakeClock;
  core: RoomCore;
  /** 방별 접속 좌석(presence 주입용) */
  online: Map<string, Set<Seat>>;
}

export function makeRealHarness(opts: { allowDictOverride?: boolean; clock?: FakeClock } = {}): RealHarness {
  const db = new DatabaseSync(':memory:');
  const clock = opts.clock ?? new FakeClock();
  const online = new Map<string, Set<Seat>>();
  const adapter = createWordMassAdapter({
    analyze,
    getDict: getCompiledDict,
    currentDictVersion: CURRENT_DICT_VERSION,
    allowDictOverride: opts.allowDictOverride === true,
    presence: (roomId) => online.get(roomId) ?? new Set<Seat>(),
  });
  const core = createRoomCore({ db, clock });
  core.register(adapter);
  return { db, clock, core, online };
}

export interface Room {
  roomId: string;
  code: string;
  A: Requester;
  B: Requester;
  keys: Record<Seat, string>;
}

let cmdSeq = 0;
/** 명령 ID(1~64자 [A-Za-z0-9_-]) */
export function cid(prefix = 'acc'): string {
  cmdSeq += 1;
  return `${prefix}-${cmdSeq}`;
}

export function roomVersion(db: DatabaseSync, roomId: string): number {
  const row = db.prepare('SELECT version FROM core_rooms WHERE room_id = ?').get(roomId);
  return row ? Number(row.version) : -1;
}

/** A가 만들고 B가 코드로 들어온 로비 */
export function lobbyRoom(h: RealHarness, options: unknown = {}): Room {
  const a = h.core.create(GAME_ID, options, null);
  const code = (a.view as WMView).code;
  const b = h.core.join(GAME_ID, code);
  return {
    roomId: a.roomId,
    code,
    A: { gameId: GAME_ID, roomId: a.roomId, seatId: 'A' },
    B: { gameId: GAME_ID, roomId: a.roomId, seatId: 'B' },
    keys: { A: a.reconnectKey, B: b.reconnectKey },
  };
}

export function command(
  h: RealHarness,
  r: Room,
  seat: Seat,
  type: string,
  payload: unknown,
  o: { version?: number; commandId?: string } = {},
): CommandResponse {
  return h.core.command(r[seat], {
    gameId: GAME_ID,
    roomId: r.roomId,
    commandId: o.commandId ?? cid(),
    expectedVersion: o.version ?? roomVersion(h.db, r.roomId),
    type,
    payload,
  });
}

/** 둘 다 준비 → 서버 기준 20분 시작 */
export function activeRoom(h: RealHarness, options: unknown = {}): Room {
  const r = lobbyRoom(h, options);
  const ra = command(h, r, 'A', 'ready', { ready: true });
  const rb = command(h, r, 'B', 'ready', { ready: true });
  if (ra.outcome.status !== 'accepted' || rb.outcome.status !== 'accepted') throw new Error('시작 실패');
  return r;
}

export function viewOf(h: RealHarness, r: Room, seat: Seat): WMView {
  return h.core.view(GAME_ID, r.roomId, seat) as WMView;
}

// ===========================================================================
// 2. 클라이언트와 같은 모듈로 만든 미리보기
// ===========================================================================

export type GoldenChoices = GoldenTurn['choices'];

export interface Draft {
  /** 뜻 선택 전 분석(작성기의 base) */
  base: Analysis;
  /** 뜻 선택을 반영한 분석(작성기의 final, 화면에 보인 분석) */
  analysis: Analysis;
  /** 작성기가 서버로 보내는 send 페이로드 */
  payload: SendPayload;
}

function draftFrom(d: CompiledDict, text: string, base: Analysis, applied: SenseChoice[]): Draft {
  const analysis = applied.length ? analyze(text, d, { choices: applied }) : base;
  return {
    base,
    analysis,
    payload: {
      text,
      choices: applied.map((c) => ({ ...c })),
      preview: { canonical: analysis.canonical, moves: analysis.moves.map((m) => ({ ...m })) },
    },
  };
}

/**
 * 작성기(apps/client/src/composer.ts analyzeDraft/trySend)와 같은 순서:
 * analyze(원문) → 고른 뜻을 구간으로({표면형, 뜻} → resolveChoices) → analyze(원문, {choices}) → preview {canonical, moves}.
 */
export function clientDraft(d: CompiledDict, text: string, choices?: GoldenChoices): Draft {
  const base = analyze(text, d);
  const applied = choices && choices.length > 0 && base.pendingSenses.length > 0 ? resolveChoices(base, choices) : [];
  return draftFrom(d, text, base, applied);
}

/** 뜻 미선택 구간마다 pick이 고른 뜻으로 채운다(null이면 고르지 않음) */
export function clientDraftPick(d: CompiledDict, text: string, pick: (p: PendingSense, i: number) => string | null): Draft {
  const base = analyze(text, d);
  const applied: SenseChoice[] = [];
  base.pendingSenses.forEach((p, i) => {
    const id = pick(p, i);
    if (id !== null) applied.push({ start: p.start, end: p.end, surface: p.surface, lexemeId: id });
  });
  return draftFrom(d, text, base, applied);
}

export function sendText(
  h: RealHarness,
  r: Room,
  seat: Seat,
  text: string,
  o: { choices?: GoldenChoices; version?: number; commandId?: string; dict?: CompiledDict } = {},
): { draft: Draft; res: CommandResponse } {
  const draft = clientDraft(o.dict ?? realDict(), text, o.choices);
  const res = command(h, r, seat, 'send', draft.payload, { version: o.version, commandId: o.commandId });
  return { draft, res };
}

/** 이 표제어 하나만 ×1로 옮기는 짧은 문장(빌더 선택지 formOptions, 분석으로 검증된 것) */
const carrierCache = new Map<string, Draft | null>();
export function carrierDraft(d: CompiledDict, lexemeId: string): Draft | null {
  const key = `${d.version}|${lexemeId}`;
  if (carrierCache.has(key)) return carrierCache.get(key) ?? null;
  let found: Draft | null = null;
  for (const opt of formOptions(d, lexemeId)) {
    const base = analyze(opt.surface, d);
    const dr = draftFrom(d, opt.surface, base, base.pendingSenses.length ? choicesFor(base, lexemeId) : []);
    const m = dr.analysis.moves;
    if (dr.analysis.ok && m.length === 1 && m[0].lexemeId === lexemeId && m[0].count === 1) {
      found = dr;
      break;
    }
  }
  carrierCache.set(key, found);
  return found;
}

// ===========================================================================
// 3. DB 관측
// ===========================================================================

export function dbBalances(db: DatabaseSync, roomId: string): BalanceMap {
  const out: BalanceMap = {};
  for (const row of db.prepare('SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? ORDER BY lexeme_id').all(roomId)) {
    out[String(row.lexeme_id)] = { A: Number(row.a), B: Number(row.b) };
  }
  return out;
}

/** 불변식(a>=0, b>=0, a+b=2)을 어긴 잔액 행 수 */
export function badBalanceRows(db: DatabaseSync, roomId: string): number {
  return Number(
    db
      .prepare(`SELECT COUNT(*) AS n FROM wm_balances WHERE room_id = ? AND (a < 0 OR b < 0 OR a + b <> ${TOTAL_PER_LEXEME})`)
      .get(roomId)?.n,
  );
}

export function countRows(db: DatabaseSync, table: string, roomId?: string): number {
  const sql = roomId ? `SELECT COUNT(*) AS n FROM ${table} WHERE room_id = ?` : `SELECT COUNT(*) AS n FROM ${table}`;
  return Number((roomId ? db.prepare(sql).get(roomId) : db.prepare(sql).get())?.n);
}

export interface LedgerRowFull {
  seq: number;
  commandId: string;
  dictVersion: string;
  lexemeId: string;
  count: number;
  from: Seat;
  to: Seat;
}

export function ledgerRows(db: DatabaseSync, roomId: string): LedgerRowFull[] {
  return db
    .prepare(
      'SELECT seq, command_id, dict_version, lexeme_id, count, from_seat, to_seat FROM wm_ledger WHERE room_id = ? ORDER BY seq, lexeme_id',
    )
    .all(roomId)
    .map((r) => ({
      seq: Number(r.seq),
      commandId: String(r.command_id),
      dictVersion: String(r.dict_version),
      lexemeId: String(r.lexeme_id),
      count: Number(r.count),
      from: String(r.from_seat) as Seat,
      to: String(r.to_seat) as Seat,
    }));
}

/** "무변경" 비교용: 버전·잔액·원장·메시지·손 내밀기 전체 */
export function roomState(db: DatabaseSync, roomId: string): string {
  const q = (sql: string) => db.prepare(sql).all(roomId);
  return JSON.stringify({
    version: roomVersion(db, roomId),
    balances: q('SELECT lexeme_id, a, b FROM wm_balances WHERE room_id = ? ORDER BY lexeme_id'),
    ledger: q('SELECT * FROM wm_ledger WHERE room_id = ? ORDER BY seq, lexeme_id'),
    messages: q('SELECT * FROM wm_messages WHERE room_id = ? ORDER BY seq'),
    signals: q('SELECT * FROM wm_signals WHERE room_id = ? ORDER BY seat'),
  });
}

/** 모든 테이블의 모든 TEXT 열 */
export function textColumns(db: DatabaseSync): Array<{ table: string; column: string }> {
  const out: Array<{ table: string; column: string }> = [];
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => String(r.name));
  for (const t of tables) {
    for (const c of db.prepare(`PRAGMA table_info("${t.replace(/"/g, '""')}")`).all()) {
      const type = String(c.type ?? '').toUpperCase();
      if (type === '' || type.includes('TEXT') || type.includes('CHAR') || type.includes('CLOB')) {
        out.push({ table: t, column: String(c.name) });
      }
    }
  }
  return out;
}

/** 모든 TEXT 열에서 문자열을 찾는다(부분 일치). 찾은 곳만 돌려준다 */
export function findInTextColumns(
  db: DatabaseSync,
  needles: readonly string[],
): Array<{ table: string; column: string; needle: string; rows: number }> {
  const hits: Array<{ table: string; column: string; needle: string; rows: number }> = [];
  for (const { table, column } of textColumns(db)) {
    const st = db.prepare(`SELECT COUNT(*) AS n FROM "${table}" WHERE instr("${column}", ?) > 0`);
    for (const needle of needles) {
      const n = Number(st.get(needle)?.n);
      if (n > 0) hits.push({ table, column, needle, rows: n });
    }
  }
  return hits;
}

// ===========================================================================
// 4. 독립 계산(원장 재생·영수증 집계)
// ===========================================================================

export function initialMap(ids: readonly string[]): BalanceMap {
  const out: BalanceMap = {};
  for (const id of ids) out[id] = { A: INITIAL_PER_SEAT, B: INITIAL_PER_SEAT };
  return out;
}

/** 원장 행을 처음(모두 1:1)부터 재생한다. 음수가 되면 throw */
export function replayLedger(ids: readonly string[], rows: readonly LedgerRowFull[]): BalanceMap {
  const bal = initialMap(ids);
  for (const r of rows) {
    const b = bal[r.lexemeId];
    if (!b) throw new Error(`원장에 사전 밖 표제어: ${r.lexemeId}`);
    b[r.from] -= r.count;
    b[r.to] += r.count;
    if (b[r.from] < 0) throw new Error(`원장 재생 중 음수: ${r.lexemeId} seq ${r.seq}`);
  }
  return bal;
}

export interface IndependentLine {
  lexemeId: string;
  sentAtoB: number;
  sentBtoA: number;
  returned: number;
  firstDirection: 'AtoB' | 'BtoA';
  oneWay: boolean;
  final: Pair;
}

export interface IndependentAggregate {
  lines: IndependentLine[];
  oneWay: string[];
  totalMoved: { AtoB: number; BtoA: number };
  messageCount: Pair;
}

/** 종료 전 수락 영수증들(seq 순)만으로 집계를 다시 계산한다(서버 aggregate.ts를 쓰지 않음) */
export function aggregateFromReceipts(receipts: readonly SendReceipt[]): IndependentAggregate {
  const sorted = [...receipts].sort((x, y) => x.seq - y.seq);
  const acc = new Map<string, { ab: number; ba: number; first: 'AtoB' | 'BtoA' }>();
  const messageCount: Pair = { A: 0, B: 0 };
  for (const rc of sorted) {
    messageCount[rc.from] += 1;
    for (const m of rc.moves) {
      const dir = rc.from === 'A' ? 'AtoB' : 'BtoA';
      const a = acc.get(m.lexemeId) ?? { ab: 0, ba: 0, first: dir };
      if (dir === 'AtoB') a.ab += m.count;
      else a.ba += m.count;
      acc.set(m.lexemeId, a);
    }
  }
  const ids = [...acc.keys()].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  const lines: IndependentLine[] = ids.map((lexemeId) => {
    const a = acc.get(lexemeId)!;
    const returned = a.first === 'AtoB' ? a.ba : a.ab;
    return {
      lexemeId,
      sentAtoB: a.ab,
      sentBtoA: a.ba,
      returned,
      firstDirection: a.first,
      oneWay: returned === 0,
      final: { A: INITIAL_PER_SEAT - a.ab + a.ba, B: INITIAL_PER_SEAT + a.ab - a.ba },
    };
  });
  return {
    lines,
    oneWay: lines.filter((l) => l.oneWay).map((l) => l.lexemeId),
    totalMoved: { AtoB: lines.reduce((s, l) => s + l.sentAtoB, 0), BtoA: lines.reduce((s, l) => s + l.sentBtoA, 0) },
    messageCount,
  };
}

export const movesRecord = (moves: readonly MoveLine[]): Record<string, number> =>
  Object.fromEntries(moves.map((m) => [m.lexemeId, m.count]));

// ===========================================================================
// 5. 결과 파일(커밋 대상 아님: OS 임시 디렉터리)
// ===========================================================================

/** 테스트 산출물 디렉터리: <os.tmpdir()>/wm-acceptance */
export const OUT_DIR = join(tmpdir(), 'wm-acceptance');

export function writeOut(name: string, data: unknown): string {
  mkdirSync(OUT_DIR, { recursive: true });
  const p = join(OUT_DIR, name);
  writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`);
  return p;
}

// ===========================================================================
// 6. 기준 대화(ARCHITECTURE 6장)와 3.5 표
// ===========================================================================

export interface BaselineStep {
  label: string;
  seat: Seat;
  text: string;
  /** 거절 기대 코드(없으면 수락) */
  reject?: string;
  /** 이 단계 뒤 잔액(표에 적힌 표제어, A:B). 적지 않은 표제어는 직전 값 그대로 */
  after: Record<string, [number, number]>;
}

/** 6장 기준 대화 여섯 단계(⑥ 앞의 '1개로 두 번' 거절 시도 포함) */
export const BASELINE: readonly BaselineStep[] = [
  { label: '1', seat: 'A', text: '저녁 먹었어?', after: { 저녁: [0, 2], 먹다: [0, 2] } },
  { label: '2', seat: 'B', text: '응, 방금 먹었어', after: { 저녁: [0, 2], 먹다: [1, 1] } },
  { label: '3', seat: 'A', text: '조금만 더 기다려', after: { 조금: [0, 2], 기다리다: [0, 2] } },
  { label: '4', seat: 'B', text: '내가 얼마나 더 기다려야 해?', after: { 기다리다: [1, 1], 조금: [0, 2] } },
  { label: '5a', seat: 'A', text: '미안해', after: { 미안: [0, 2] } },
  { label: '5b', seat: 'B', text: '아직도 뭐가 미안한지 몰라?', after: { 미안: [1, 1], 아직: [2, 0], 모르다: [2, 0] } },
  { label: '6-거절', seat: 'A', text: '사랑해, 진짜 사랑해', reject: 'INSUFFICIENT', after: { 사랑: [1, 1] } },
  { label: '6a', seat: 'B', text: '사랑해', after: { 사랑: [2, 0] } },
  { label: '6b', seat: 'A', text: '사랑해, 진짜 사랑해', after: { 사랑: [0, 2] } },
];

/** 대안 문장: ④ 뒤 A '더 기다려', ⑤ 뒤 B '다 알아. 이리 와' */
export const ALT_AFTER_4: BaselineStep = { label: '4-대안', seat: 'A', text: '더 기다려', after: { 기다리다: [0, 2], 조금: [0, 2] } };
export const ALT_5B: BaselineStep = {
  label: '5b-대안',
  seat: 'B',
  text: '다 알아. 이리 와',
  after: { 미안: [0, 2], 다: [2, 0], 알다: [2, 0], 오다: [2, 0] },
};

export interface TableRow {
  text: string;
  /** 기대 이동(뜻 선택 뒤). error면 비움 */
  moves?: Record<string, number>;
  /** 기대 분석 오류 코드 */
  errors?: string[];
  /** 뜻 선택이 필요한 경우: 후보(정렬)와 고를 뜻 */
  sense?: { candidates: string[]; choose: Array<{ surface: string; lexemeId: string }> };
  note?: string;
}

/** ARCHITECTURE 3.5 표 전체 + 8장 추가 기대값 */
export const TABLE_3_5: readonly TableRow[] = [
  { text: '저녁 먹었어?', moves: { 저녁: 1, 먹다: 1 } },
  { text: '응, 방금 먹었어', moves: { 먹다: 1 } },
  { text: '조금만 더 기다려', moves: { 조금: 1, 기다리다: 1 } },
  { text: '내가 얼마나 더 기다려야 해?', moves: { 기다리다: 1 } },
  { text: '미안해', moves: { 미안: 1 } },
  { text: '아직도 뭐가 미안한지 몰라?', moves: { 아직: 1, 미안: 1, 모르다: 1 } },
  { text: '다 알아. 이리 와', moves: { 다: 1, 알다: 1, 오다: 1 } },
  { text: '사랑해', moves: { 사랑: 1 } },
  { text: '사랑해, 진짜 사랑해', moves: { 사랑: 2 }, note: '1:1 초기 상태에서는 INSUFFICIENT(필요 2 · 있음 1)' },
  { text: '더 기다려', moves: { 기다리다: 1 } },
  { text: '기다려', moves: { 기다리다: 1 } },
  { text: '기다려야', moves: { 기다리다: 1 } },
  { text: '기다렸어', moves: { 기다리다: 1 } },
  { text: '미안했어', moves: { 미안: 1 } },
  { text: '미안해하지 마', moves: { 미안: 1 } },
  { text: '미안한지', moves: { 미안: 1 } },
  { text: '사랑하지 마', moves: { 사랑: 1 } },
  { text: '사랑 안 해', moves: { 사랑: 1 } },
  { text: "'사랑'이라고 했어", moves: { 사랑: 1 } },
  {
    text: '사과 먹자',
    moves: { '사과#과일': 1, 먹다: 1 },
    sense: { candidates: ['사과#과일', '사과하다'], choose: [{ surface: '사과', lexemeId: '사과#과일' }] },
  },
  { text: '사과할게', moves: { 사과하다: 1 } },
  { text: '나가', moves: { 나가다: 1 } },
  {
    text: '꺼져',
    moves: { '꺼지다#사람': 1 },
    sense: { candidates: ['꺼지다#불', '꺼지다#사람'], choose: [{ surface: '꺼져', lexemeId: '꺼지다#사람' }] },
  },
  {
    text: '불이 꺼졌어',
    moves: { 불: 1, '꺼지다#불': 1 },
    sense: { candidates: ['꺼지다#불', '꺼지다#사람'], choose: [{ surface: '꺼졌어', lexemeId: '꺼지다#불' }] },
  },
  { text: '고마워', moves: { 고맙다: 1 } },
  { text: '싫어', moves: { 싫다: 1 } },
  { text: '기다려 줘', moves: { 기다리다: 1 } },
  { text: '그거 줘', moves: { 주다: 1 } },
  { text: '사\u200B랑해', moves: { 사랑: 1 }, note: '제로폭 공백 포함' },
  { text: 'ㅅㄹㅎ', errors: ['JAMO'] },
  { text: 'saranghae', errors: ['FOREIGN'] },
  { text: '사랑해\u2661', errors: ['EMOJI'] },
  { text: '사랑햏', errors: ['UNREGISTERED'] },
  // 8장 추가
  { text: '4랑해', errors: ['NUMBER_FORMAT'] },
  { text: '자기 전에', moves: { 자다: 1, 전: 1 } },
  { text: '일요일에 보자', errors: ['UNREGISTERED'], note: '보다×1은 분석되지만 오류 어절 때문에 전송 불가' },
  { text: '그런 거 아니야', moves: {} },
];

// ===========================================================================
// 7. 거절로 고정된 우회 입력 표본(tests/bypass.test.ts 에서 ok=false 로 단언한 것들)
// ===========================================================================

export const BYPASS_REJECTED: readonly string[] = [
  // B1 숫자 어절
  '4랑해', '5해', '5해하지 마', '2해해', '4랑하지 마', '3사랑', '4랑해요',
  // B1 조사 닫기
  '너랑해', '나랑해', '밥은먹었어', '집에가자', '나도사랑해', '저녁을먹었어',
  // B2 미등록 어절 / 용언 닫기
  '일요일에 보자', '일요일', '사이', '우리 사이', '사전에', '가전', '사일', '전날', '사랑해자기야',
  // B3·B4 부수·B6
  '사랑 거', '거', '맛있은', '없는다고', '들고 있어',
  // 구조 공격: 쪼개기
  '사 랑', '사 랑 해', '사.랑', '사.랑해', '사,랑해', '사~랑해', '사ㅋㅋ랑해', '사 ㅋㅋ 랑해', '미 안 해', '고 마 워', '기 다 려', '기다 려', '먹 었 어',
  // 구조 공격: 숫자 끼우기
  '사1랑', '사1랑해', '사"1"랑해', '사"1랑', '사(1)랑', '오늘10시에', '사랑2', '미1안해',
  // 조사·어미만
  '랑해', '랑', '를', '에서', '요', '이랑요', '랑해요', '해랑',
  // 보조 전용
  '싶어', '사 랑 해 요',
  // 유니코드(남은 자모·원문자·결합 기호·한자)
  '\uA960', '\uD7B0', '\uFFBB\uFFC2', '\u3260', '\u326E', '\u320E', '사\u0301', '\u611B', '사\u0301랑해',
];

// ===========================================================================
// 8. WebSocket 클라이언트(실제 서버)
// ===========================================================================

export async function startRealServer(o: {
  clock: FakeClock;
  allowDictOverride?: boolean;
  log?: (line: string) => void;
  /** 기본 ':memory:'. 파일 경로를 주면 서버와 같은 openDb(WAL·secure_delete)로 연다(M5 파일 잔존 검사) */
  dbPath?: string;
}): Promise<RunningServer> {
  return startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: o.dbPath ?? ':memory:',
    clock: o.clock,
    tickMs: 0,
    allowDictOverride: o.allowDictOverride === true,
    staticDir: join(tmpdir(), 'wm-acceptance-no-static'),
    // 인수 테스트는 한 IP(127.0.0.1)에서 방을 많이 만들고 명령을 몰아 보낸다 → 넉넉한 시험용 제한(운영 기본값은 그대로)
    limits: RELAXED_LIMITS,
    ...(o.log ? { log: o.log } : {}),
  });
}

export class WsClient {
  readonly msgs: ServerMessage[] = [];
  private readonly consumed = new Set<number>();
  private waiters: Array<() => boolean> = [];
  private reqSeq = 0;
  /** 지금 묶인 방(joined로 바뀐다. 새 판으로 다시 묶이면 버전 추적을 새로 시작) */
  roomId: string | null = null;
  /** 이 연결이 지금 방에서 본 가장 큰 방 버전(joined·cmdResult·view) */
  version = 0;
  /** 가장 최근 뷰(같은 버전이면 나중 것) */
  view: WMView | null = null;

  constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const m = JSON.parse(String(data)) as ServerMessage;
      this.msgs.push(m);
      if (m.t === 'joined') {
        if (m.result.roomId !== this.roomId) {
          this.roomId = m.result.roomId;
          this.version = 0;
          this.view = null;
        }
        this.see(m.result.version, m.result.view as WMView);
      } else if (m.t === 'cmdResult' && m.response.view) this.see(m.response.version, m.response.view as WMView);
      else if (m.t === 'view') this.see(m.version, m.view as WMView);
      for (const w of [...this.waiters]) w();
    });
  }

  private see(version: number, view: WMView): void {
    if (view.roomId !== this.roomId) return;
    if (version >= this.version) {
      this.version = version;
      this.view = view;
    }
  }

  static connect(port: number): Promise<WsClient> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const c = new WsClient(ws);
      ws.once('open', () => res(c));
      ws.once('error', rej);
    });
  }

  sendRaw(s: string): void {
    this.ws.send(s);
  }

  waitFor<T extends ServerMessage>(pred: (m: ServerMessage) => boolean, timeoutMs = 5000): Promise<T> {
    return new Promise((res, rej) => {
      const check = (): boolean => {
        for (let i = 0; i < this.msgs.length; i++) {
          if (!this.consumed.has(i) && pred(this.msgs[i])) {
            this.consumed.add(i);
            this.waiters = this.waiters.filter((w) => w !== check);
            clearTimeout(timer);
            res(this.msgs[i] as T);
            return true;
          }
        }
        return false;
      };
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== check);
        rej(new Error(`메시지 대기 시간 초과. 받은 종류: ${JSON.stringify(this.msgs.map((m) => m.t))}`));
      }, timeoutMs);
      if (!check()) this.waiters.push(check);
    });
  }

  nextReqId(): string {
    this.reqSeq += 1;
    return `q${this.reqSeq}`;
  }

  request<T extends ServerMessage>(msg: Record<string, unknown>): Promise<T> {
    const reqId = this.nextReqId();
    this.ws.send(JSON.stringify({ ...msg, reqId }));
    return this.waitFor<T>((m) => 'reqId' in m && m.reqId === reqId);
  }

  async joinLike(msg: Record<string, unknown>): Promise<JoinResult> {
    const m = await this.request(msg);
    if (m.t !== 'joined') throw new Error(`입장 실패: ${JSON.stringify(m)}`);
    return m.result;
  }

  async cmd(env: CommandEnvelope): Promise<CommandResponse> {
    const m = await this.request({ t: 'cmd', env });
    if (m.t !== 'cmdResult') throw new Error(`명령 실패: ${JSON.stringify(m)}`);
    return m.response;
  }

  /** 뷰(발행 또는 응답)로 version 이상을 볼 때까지 기다린다 */
  async waitVersion(version: number, timeoutMs = 5000): Promise<WMView> {
    const t0 = Date.now();
    while (this.version < version) {
      if (Date.now() - t0 > timeoutMs) throw new Error(`버전 ${version} 대기 시간 초과(현재 ${this.version})`);
      await new Promise<void>((r) => {
        const done = (): boolean => {
          this.waiters = this.waiters.filter((w) => w !== done);
          r();
          return true;
        };
        this.waiters.push(done);
        setTimeout(done, 50);
      });
    }
    return this.view as WMView;
  }

  waitView(pred: (v: WMView, version: number) => boolean, timeoutMs = 5000): Promise<Extract<ServerMessage, { t: 'view' }>> {
    return this.waitFor((m) => m.t === 'view' && pred(m.view as WMView, m.version), timeoutMs);
  }

  close(): Promise<void> {
    return new Promise((res) => {
      if (this.ws.readyState === WebSocket.CLOSED) return res();
      this.ws.once('close', () => res());
      this.ws.close();
    });
  }

  /** 응답을 기다리지 않고 연결을 끊는다(응답 유실 흉내) */
  terminate(): Promise<void> {
    return new Promise((res) => {
      if (this.ws.readyState === WebSocket.CLOSED) return res();
      this.ws.once('close', () => res());
      this.ws.terminate();
    });
  }
}

export function envOf(roomId: string, commandId: string, expectedVersion: number, type: string, payload: unknown): CommandEnvelope {
  return { gameId: GAME_ID, roomId, commandId, expectedVersion, type, payload };
}

export interface WsRoom {
  roomId: string;
  code: string;
  keys: Record<Seat, string>;
  /** 좌석별 연결 */
  c: Record<Seat, WsClient>;
}

/** A가 create, B가 join(소문자 코드) */
export async function wsLobby(port: number, options: unknown = {}, clients?: Record<Seat, WsClient>): Promise<WsRoom> {
  const a = clients?.A ?? (await WsClient.connect(port));
  const b = clients?.B ?? (await WsClient.connect(port));
  const ja = await a.joinLike({ t: 'create', gameId: GAME_ID, options });
  const code = (ja.view as WMView).code;
  const jb = await b.joinLike({ t: 'join', gameId: GAME_ID, code: code.toLowerCase() });
  await a.waitVersion(jb.version);
  return { roomId: ja.roomId, code, keys: { A: ja.reconnectKey, B: jb.reconnectKey }, c: { A: a, B: b } };
}

/** 두 연결이 모두 version 이상을 볼 때까지 */
export async function settle(room: WsRoom, version: number): Promise<void> {
  await Promise.all([room.c.A.waitVersion(version), room.c.B.waitVersion(version)]);
}

/** 둘 다 준비 → 시작. 시작 뒤 버전을 돌려준다 */
export async function wsStart(room: WsRoom): Promise<number> {
  const ra = await room.c.A.cmd(envOf(room.roomId, cid('ws-ready'), room.c.A.version, 'ready', { ready: true }));
  if (ra.outcome.status !== 'accepted') throw new Error(`A 준비 실패 ${ra.outcome.code}`);
  await room.c.B.waitVersion(ra.version);
  const rb = await room.c.B.cmd(envOf(room.roomId, cid('ws-ready'), room.c.B.version, 'ready', { ready: true }));
  if (rb.outcome.status !== 'accepted') throw new Error(`B 준비 실패 ${rb.outcome.code}`);
  await settle(room, rb.version);
  return rb.version;
}

/** 좌석 연결이 본 최신 버전으로 send(클라이언트 미리보기 포함) */
export async function wsSend(
  room: WsRoom,
  seat: Seat,
  text: string,
  o: { choices?: GoldenChoices; version?: number; commandId?: string; dict?: CompiledDict } = {},
): Promise<{ draft: Draft; res: CommandResponse; commandId: string }> {
  const draft = clientDraft(o.dict ?? realDict(), text, o.choices);
  const commandId = o.commandId ?? cid('ws-send');
  const client = room.c[seat];
  const res = await client.cmd(envOf(room.roomId, commandId, o.version ?? client.version, 'send', draft.payload));
  return { draft, res, commandId };
}
