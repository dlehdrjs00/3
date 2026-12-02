/**
 * 가짜 시계 자동 진행: 3인 3판을 실제 방 서버 계층(RoomManager + devilsEditAdapter + SQLite 파일)으로 돌린다.
 *
 * 용도: 기록 도구(tools/playtest-report.ts)의 테스트와 샘플 보고서(docs/playtest-report-sample.md) 생성.
 * ⚠ 이 진행은 정해진 각본대로 움직이는 자동 입력이다. 사람의 플레이·선택·의도와 무관하며,
 *   재미·균형·이해도에 대한 근거로 쓰지 않는다(사람 관찰을 대체하지 않는다).
 *
 * 각본(판마다 같은 틀, 사건 카드의 질문만 바꿔 씀). X = 그 판의 첫 발언 배역, Y = 상대
 *  턴 0  X: 연타로 선서 질문 두 개(덫)              턴 1  Y: 선서 답(첫 질문의 답)
 *  턴 2  X: 자유 줄                                 턴 3  Y: 연타 — 선서 답(둘째 질문의 답) + 선서 질문
 *  턴 4  X: 선서 답                                 턴 5  Y: 미제출 → 시간 초과 자동 확정
 *  턴 6  X: 앞뒤 공백이 있는 자유 줄(마감 1초 전)   턴 7  Y: 자유 줄
 *  턴 8  X: 선서 질문                               턴 9  Y: 미제출 → 자동 확정(밀린 답)
 *  턴 10 X: 자유 줄(마감 2초 전)                    턴 11 Y: 자유 줄
 *  셋째 판은 두 배역이 접근성 모드(25초/턴)를 요청한다. 봉인·배심표·사과표 변경도 각본대로 낸다.
 */
import { getCase } from '../packages/devils-edit/src/content/index';
import { devilsEditAdapter } from '../packages/devils-edit/src/adapter';
import { speakerOf, validStarts } from '../packages/devils-edit/src/engine/rules';
import type { Apology, GameState, LineInput, Role, RoundStage, Verdict } from '../packages/devils-edit/src/types';
import type { ServerMessage } from '../packages/room-core/src/contract';
import type { RandomBytes } from '../packages/room-core/src/ids';
import { RoomManager, type MessageSink, type Scheduler, type Session } from '../packages/room-core/src/manager';
import { RoomStore } from '../packages/room-core/src/store';

const GAME = 'devils-edit';

/** 가짜 시계 + 수동 스케줄러: advanceTo가 그 사이 예약된 타이머를 시각 순서대로 실행한다 */
export class FakeClock {
  now: number;
  private seq = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();
  constructor(start: number) {
    this.now = start;
  }
  readonly clock = (): number => this.now;
  readonly scheduler: Scheduler = {
    setTimeout: (fn, ms) => {
      const id = this.seq++;
      this.timers.set(id, { at: this.now + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout: (h) => {
      this.timers.delete(h as number);
    },
  };
  advanceTo(target: number): void {
    for (let guard = 0; guard < 100_000; guard++) {
      let id: number | null = null;
      let at = Infinity;
      for (const [k, t] of this.timers) if (t.at <= target && t.at < at) (at = t.at), (id = k);
      if (id === null) break;
      const t = this.timers.get(id)!;
      this.timers.delete(id);
      if (t.at > this.now) this.now = t.at;
      t.fn();
    }
    if (target > this.now) this.now = target;
  }
}

/** 결정적 난수 바이트(mulberry32) — 방 코드·시드·좌석 id를 재현 가능하게 */
export function seededBytes(seed: number): RandomBytes {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  return (size) => {
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) out[i] = next() & 0xff;
    return out;
  };
}

const nullSink: MessageSink = { send: (_m: ServerMessage) => {} };
const quiet = { info: () => {}, warn: () => {}, error: (...a: unknown[]) => console.error(...a) };

export interface FakeSeat {
  nick: string;
  seatId: string;
  session: Session;
}

export interface FakePlaytest {
  store: RoomStore;
  manager: RoomManager;
  clock: FakeClock;
  roomId: string;
  roomCode: string;
  seats: FakeSeat[];
  state(): GameState;
  /** 명령 하나 (거절이면 throw) */
  cmd(seat: FakeSeat, type: string, payload: unknown): void;
  close(): void;
}

export interface FakePlaytestOptions {
  /** SQLite 파일 경로(':memory:' 가능) */
  dbPath: string;
  /** 3명 닉네임(첫째가 방장) */
  nicks?: string[];
  /** 시작 시각(ms) */
  startAt?: number;
  randomSeed?: number;
  /** 판 수(기본 3, 최대 3 — 각본은 세 판까지) */
  rounds?: number;
  /**
   * 단계별 체크포인트(테스트용): r{k}:briefing · r{k}:debate · r{k}:cut-one-seal · r{k}:jury-ballot-{i} · r{k}:reveal · ended.
   * 콜백 안에서 pt.state()·DB 파일을 읽어 그 순간의 보고서를 만들어 볼 수 있다(진행에는 영향 없음).
   */
  onCheckpoint?: (label: string, pt: FakePlaytest) => void;
}

/** 방을 만들고 3명이 입장한 상태까지 */
export function openFakeRoom(opts: FakePlaytestOptions): FakePlaytest {
  const nicks = opts.nicks ?? ['하나', '두리', '세찌'];
  const clock = new FakeClock(opts.startAt ?? Date.UTC(2026, 11, 1, 1, 0, 0));
  const store = new RoomStore(opts.dbPath);
  const manager = new RoomManager({
    store,
    adapters: [devilsEditAdapter],
    clock: clock.clock,
    scheduler: clock.scheduler,
    randomBytes: seededBytes(opts.randomSeed ?? 20261201),
    logger: quiet,
  });
  const seats: FakeSeat[] = [];
  const r0 = manager.create(GAME, nicks[0], nullSink);
  if (!r0.ok) throw new Error(`방 생성 실패: ${r0.code}`);
  seats.push({ nick: nicks[0]!, seatId: r0.result.seatId, session: r0.session });
  const roomId = r0.result.roomId;
  const roomCode = r0.result.roomCode;
  for (let i = 1; i < nicks.length; i++) {
    clock.advanceTo(clock.now + 4_000);
    const r = manager.join(GAME, roomCode, nicks[i], nullSink);
    if (!r.ok) throw new Error(`입장 실패: ${r.code}`);
    seats.push({ nick: nicks[i]!, seatId: r.result.seatId, session: r.session });
  }
  let n = 0;
  const pt: FakePlaytest = {
    store,
    manager,
    clock,
    roomId,
    roomCode,
    seats,
    state: () => manager.snapshot(GAME, roomId)!.state as GameState,
    cmd(seat, type, payload) {
      const version = manager.snapshot(GAME, roomId)!.version;
      const receipt = manager.command(seat.session, {
        gameId: GAME,
        roomId,
        commandId: `fake_${++n}`,
        expectedVersion: version,
        type,
        payload,
      });
      if (!receipt || receipt.status !== 'accepted') {
        throw new Error(`[가짜 진행] ${type} 거절: ${receipt?.status} ${receipt?.code ?? ''} ${receipt?.message ?? ''}`);
      }
    },
    close() {
      manager.shutdown();
      store.close();
    },
  };
  return pt;
}

const FREE_LINES = ['실망이다', '그건 오해야', '증거 있어?', '나도 억울해', '그만하자', '진짜라니까'];
const EDGE_LINE = ' 그건 아니고 ';

/** 첫 발언 배역 X가 쓸 덫 질문 두 개 + 셋째 질문(중립 질문이 아닌 것부터) */
function questionPlan(caseId: string, x: Role): { trap: [string, string]; third: string; reply: string } {
  const card = getCase(caseId);
  const y: Role = x === 'A' ? 'B' : 'A';
  const mine = card.questions.filter((q) => q.askedBy === x && q.id !== card.neutralQuestion[x]).map((q) => q.id);
  const theirs = card.questions.filter((q) => q.askedBy === y && q.id !== card.neutralQuestion[y]).map((q) => q.id);
  return { trap: [mine[0]!, mine[1]!], third: mine[2] ?? card.neutralQuestion[x], reply: theirs[0]! };
}

/** 판 k의 턴 t 각본: [제출할 줄(null이면 미제출), 턴이 열린 뒤 제출 시각(ms)] */
function scriptFor(s: GameState, k: number, t: number): { lines: LineInput[] | null; delay: number } {
  const r = s.round!;
  const d = r.debate!;
  const x = d.firstSpeaker;
  const plan = questionPlan(r.caseId, x);
  const free = (i: number): LineInput => ({ kind: 'free', text: FREE_LINES[(i + k) % FREE_LINES.length]! });
  switch (t) {
    case 0:
      return { lines: [{ kind: 'question', questionId: plan.trap[0] }, { kind: 'question', questionId: plan.trap[1] }], delay: 6_000 };
    case 1:
      return { lines: [{ kind: 'answer' }], delay: 3_000 };
    case 2:
      return { lines: [free(0)], delay: 5_000 };
    case 3:
      return { lines: [{ kind: 'answer' }, { kind: 'question', questionId: plan.reply }], delay: 8_000 };
    case 4:
      return { lines: [{ kind: 'answer' }], delay: 2_000 };
    case 5:
      return { lines: null, delay: 0 };
    case 6:
      return { lines: [{ kind: 'free', text: EDGE_LINE }], delay: d.turnMs - 1_000 };
    case 7:
      return { lines: [free(1)], delay: 4_000 };
    case 8:
      return { lines: [{ kind: 'question', questionId: plan.third }], delay: 7_000 };
    case 9:
      return { lines: null, delay: 0 };
    case 10:
      return { lines: [free(2)], delay: d.turnMs - 2_000 };
    default:
      return { lines: [free(3)], delay: 9_000 };
  }
}

const BALLOTS: { issueA: Verdict; issueB: Verdict; apology: Apology; revised: Apology | null }[] = [
  { issueA: 'true', issueB: 'false', apology: 'B', revised: 'both' },
  { issueA: 'hold', issueB: 'true', apology: 'A', revised: null },
  { issueA: 'false', issueB: 'hold', apology: 'hold', revised: 'A' },
];

function seatOf(pt: FakePlaytest, seatId: string): FakeSeat {
  const s = pt.seats.find((x) => x.seatId === seatId);
  if (!s) throw new Error(`좌석 없음: ${seatId}`);
  return s;
}

function expectStage(pt: FakePlaytest, stage: RoundStage): void {
  const now = pt.state().round?.stage;
  if (now !== stage) throw new Error(`[가짜 진행] 단계가 ${stage}가 아님: ${now}`);
}

type CheckpointFn = (label: string, pt: FakePlaytest) => void;

/**
 * 지금 브리핑 중인 판 k를 공개·사과표 변경까지 진행.
 * cp(체크포인트)는 단계마다 불린다: r{k}:briefing → r{k}:debate(턴 6 직전) → r{k}:cut-one-seal → r{k}:jury-ballot-{i} → r{k}:reveal
 */
function playRound(pt: FakePlaytest, k: number, cp: CheckpointFn = () => {}): void {
  let s = pt.state();
  cp(`r${k}:briefing`, pt);
  const r = s.round!;
  const A = seatOf(pt, r.roles.A);
  const B = seatOf(pt, r.roles.B);
  pt.clock.advanceTo(pt.clock.now + 20_000);
  if (k === 2) {
    pt.cmd(A, 'setAccessibility', { want: true });
    pt.cmd(B, 'setAccessibility', { want: true });
  }
  pt.cmd(A, 'ready', { ready: true });
  pt.clock.advanceTo(pt.clock.now + 3_000);
  pt.cmd(B, 'ready', { ready: true });
  for (let t = 0; t < 12; t++) {
    if (t === 6) cp(`r${k}:debate`, pt);
    s = pt.state();
    const d = s.round!.debate!;
    const open = d.startedAt + t * d.turnMs;
    const { lines, delay } = scriptFor(s, k, t);
    if (lines) {
      pt.clock.advanceTo(open + delay);
      const sp = speakerOf(t, d.firstSpeaker);
      pt.cmd(sp === 'A' ? A : B, 'submitTurn', { turnIndex: t, lines });
    }
    pt.clock.advanceTo(open + d.turnMs);
  }
  s = pt.state();
  expectStage(pt, 'cut');
  const starts = validStarts(s.round!.debate!.lines);
  const x = s.round!.debate!.firstSpeaker;
  const xSeat = x === 'A' ? A : B;
  const ySeat = x === 'A' ? B : A;
  // X(덫을 놓은 쪽)는 둘째 질문부터의 창, Y는 판마다 다른 합법 창(첫 창 / 넷째 / 마지막)
  const xStart = starts.includes(2) ? 2 : starts[0]!;
  const yStart = [starts[0]!, starts[Math.min(3, starts.length - 1)]!, starts[starts.length - 1]!][k % 3]!;
  pt.clock.advanceTo(pt.clock.now + 9_000);
  pt.cmd(xSeat, 'sealCut', { start: xStart });
  cp(`r${k}:cut-one-seal`, pt);
  pt.clock.advanceTo(pt.clock.now + 6_000);
  pt.cmd(ySeat, 'sealCut', { start: yStart });
  s = pt.state();
  expectStage(pt, 'jury');
  const b = BALLOTS[k % 3]!;
  s.round!.jurors.forEach((j, i) => {
    pt.clock.advanceTo(pt.clock.now + 17_000);
    pt.cmd(seatOf(pt, j), 'submitBallot', { issueA: b.issueA, issueB: b.issueB, apology: b.apology });
    cp(`r${k}:jury-ballot-${i}`, pt);
  });
  s = pt.state();
  expectStage(pt, 'reveal');
  if (b.revised) {
    pt.clock.advanceTo(pt.clock.now + 40_000);
    for (const j of s.round!.jurors) pt.cmd(seatOf(pt, j), 'reviseApology', { apology: b.revised });
  }
  pt.clock.advanceTo(pt.clock.now + 60_000);
  cp(`r${k}:reveal`, pt);
}

/** 방 만들기 → 3명 입장 → 시작 → 판마다 각본 진행 → 다음 사건 … → 종료(ended). 방은 열린 채로 돌려준다. */
export function runFakePlaytest(opts: FakePlaytestOptions): FakePlaytest {
  const pt = openFakeRoom(opts);
  const host = pt.seats[0]!;
  const rounds = Math.min(3, Math.max(1, opts.rounds ?? 3));
  if (rounds !== 3) pt.cmd(host, 'setRounds', { rounds });
  pt.clock.advanceTo(pt.clock.now + 5_000);
  pt.cmd(host, 'start', {});
  for (let k = 0; k < rounds; k++) {
    playRound(pt, k, opts.onCheckpoint);
    pt.cmd(host, 'nextRound', {});
  }
  opts.onCheckpoint?.('ended', pt);
  if (pt.state().phase !== 'ended') throw new Error('[가짜 진행] 종료 상태가 아님');
  return pt;
}
