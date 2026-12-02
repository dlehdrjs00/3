/**
 * 적대적 검토: 기록 도구(tools/playtest-report.ts)의 "원문 공개 경계"
 *
 * 요구(사용자 지시): 서버가 원문 공개를 확정한 판만 상세 보고서에 넣는다. 현재 미공개 판의 사실표·원문·답변 연결·
 * 봉인·배심표는 제외. 다음 판이 진행 중이어도 이전에 공개된 판은 출력. 현재 판도 공개 후에는 정상 출력.
 * archive가 없는 구형 DB에도 같은 제한. 판 요약·사람별 비교·표준 출력·파일 출력에 동일하게 적용. 경고 문구로 대신하지 않음.
 *
 * 구현자 테스트(tests/tools/playtest-report.test.ts)와 독립적으로, 이 파일은 각본(fake-playtest의 고정 문구)을 쓰지 않고
 * openFakeRoom 위에 직접 진행기를 얹어 판마다 "그 판에만 있는 자유 줄"(표식)을 넣는다. 그리고 다음을 확인한다.
 *  1. 표식 검사: 공개 전 판의 표식은 어느 보고서(보관 있음·키 없음·null·빈 배열, CLI 표준 출력·--out·npm run)에도 없고,
 *     공개된 판의 표식은 있다(양성 대조 — 표식 검사가 실제로 잡아낼 수 있음을 보인다).
 *  2. 비간섭(noninterference): 공개 전 현재 판의 비밀 필드(변형·원문·답 연결·봉인·배심표·좌우 배치·시각 …)를
 *     전부 바꿔도 보고서가 한 글자도 바뀌지 않는다 → 어떤 경로로도 그 판의 비밀이 출력에 흘러들지 않는다.
 *  3. 불변: 같은 판의 공개 전 체크포인트끼리 보고서(시각·버전 줄 제외)가 같고, 상세 구역(판 목록 이후)은 직전 공개 시점과 같다.
 *  4. 기권·장기 이탈·창 미봉인·유효표 0: 서버가 공개 단계로 넘긴 뒤에만 상세가 나온다.
 *  5. 재경기 뒤 index가 겹치는 판(경기 1·2의 1번째 판)의 중복·누락이 없다.
 *  6. 손상된 상태 JSON(보관 null·빈 배열·잘못된 항목, stage/reveal 불일치)에서도 안전한 쪽으로 동작한다.
 *
 * 검토 때 결함 재현(it.fails)으로 남긴 5건은 통합 책임자가 고친 뒤 it으로 바꿨다. ⚠ 진행은 자동 입력이며 사람 플레이가 아니다.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCase } from '../../packages/devils-edit/src/content/index';
import { speakerOf, validStarts } from '../../packages/devils-edit/src/engine/rules';
import type { ArchivedRound, GameState, LineInput, RoundState } from '../../packages/devils-edit/src/types';
import { RoomStore as RoomStoreCtor } from '../../packages/room-core/src/store';
import { openFakeRoom, type FakePlaytest, type FakeSeat } from '../../tools/fake-playtest';
import { isRevealed, pendingRounds, renderReport, roundEntries, type RoomRecord } from '../../tools/playtest-report';

const GAME = 'devils-edit';
const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/u, '');
const TSX = join(REPO, 'node_modules', '.bin', 'tsx');

/* ═════════════════════════ 진행기 ═════════════════════════ */

interface RoundReg {
  key: string;
  match: number;
  index: number;
  caseId: string;
  variantId: string;
  /** 이 판에 실제로 커밋된 고유 자유 줄 */
  markers: string[];
  /** 진행기가 공개를 일으킨 뒤(엔진 상태로 확인) true */
  revealed: boolean;
}

class Drv {
  readonly rounds = new Map<string, RoundReg>();
  private n = 0;
  constructor(readonly pt: FakePlaytest) {}

  state(): GameState {
    return this.pt.state();
  }
  seat(id: string): FakeSeat {
    const s = this.pt.seats.find((x) => x.seatId === id);
    if (!s) throw new Error(`좌석 없음: ${id}`);
    return s;
  }
  active(seat: FakeSeat): boolean {
    return this.pt.manager.isActive(seat.session);
  }
  room(): RoomRecord {
    const snap = this.pt.manager.snapshot(GAME, this.pt.roomId)!;
    return {
      roomId: snap.roomId,
      roomCode: snap.roomCode,
      version: snap.version,
      createdAt: snap.createdAt,
      updatedAt: snap.updatedAt,
      state: structuredClone(snap.state as GameState),
      parseError: null,
    };
  }
  /** 거절이면 false */
  try(seat: FakeSeat, type: string, payload: unknown): boolean {
    const version = this.pt.manager.snapshot(GAME, this.pt.roomId)!.version;
    const rc = this.pt.manager.command(seat.session, {
      gameId: GAME,
      roomId: this.pt.roomId,
      commandId: `rv_${++this.n}`,
      expectedVersion: version,
      type,
      payload,
    });
    return !!rc && rc.status === 'accepted';
  }
  cmd(seat: FakeSeat, type: string, payload: unknown): void {
    if (!this.try(seat, type, payload)) throw new Error(`[검토 진행] ${type} 거절`);
  }
  /** 방장 동작을 할 수 있는 좌석(방장이 접속 중이면 방장, 아니면 접속 중인 아무나) */
  hostish(): FakeSeat {
    const host = this.seat(this.state().hostSeatId);
    if (this.active(host)) return host;
    return this.pt.seats.find((s) => this.active(s))!;
  }
  cur(): RoundReg {
    const s = this.state();
    const r = s.round!;
    const key = `${s.match}:${r.index}`;
    if (!this.rounds.has(key)) {
      this.rounds.set(key, { key, match: s.match, index: r.index, caseId: r.caseId, variantId: r.variantId, markers: [], revealed: false });
    }
    return this.rounds.get(key)!;
  }
  markRevealed(): void {
    const r = this.state().round!;
    if (r.stage !== 'reveal' || !r.reveal) throw new Error(`[검토 진행] 공개 단계가 아님: ${r.stage}`);
    this.cur().revealed = true;
  }
  toDebate(): void {
    const r = this.state().round!;
    this.cur();
    this.pt.clock.advanceTo(this.pt.clock.now + 5_000);
    this.cmd(this.seat(r.roles.A), 'ready', { ready: true });
    this.cmd(this.seat(r.roles.B), 'ready', { ready: true });
    if (this.state().round!.stage !== 'debate') throw new Error('[검토 진행] 공방이 시작되지 않음');
  }
  /**
   * 현재 턴 하나: 가능하면 고유 자유 줄(표식)을 넣는다(밀린 답·강제 질문이면 그것과 함께 연타로).
   * skip이거나 발언자가 끊겨 있으면 제출하지 않아 자동 확정된다. 턴 마감까지 시계를 돌린다.
   */
  turn(tag: string, skip = false): void {
    const s = this.state();
    const r = s.round!;
    const d = r.debate!;
    const t = d.turnIndex;
    const open = d.startedAt + t * d.turnMs;
    const sp = speakerOf(t, d.firstSpeaker);
    const seat = this.seat(r.roles[sp]);
    if (!skip && this.active(seat)) {
      this.pt.clock.advanceTo(open + 2_000);
      const mk = `${tag}T${String(t).padStart(2, '0')}`;
      const card = getCase(r.caseId);
      const used = new Set(d.lines.map((l) => l.questionId).filter((x): x is string => typeof x === 'string'));
      const q = card.questions.find((x) => x.askedBy === sp && !used.has(x.id))?.id ?? card.neutralQuestion[sp];
      const free: LineInput = { kind: 'free', text: mk };
      const tries: LineInput[][] = [
        [free],
        [{ kind: 'answer' }, free],
        [{ kind: 'answer' }],
        [{ kind: 'question', questionId: q }, free],
        [{ kind: 'question', questionId: q }],
      ];
      const before = d.lines.length;
      for (const lines of tries) if (this.try(seat, 'submitTurn', { turnIndex: t, lines })) break;
      const added = this.state().round!.debate!.lines.slice(before);
      if (added.some((l) => l.kind === 'free' && l.text === mk)) this.cur().markers.push(mk);
    }
    this.pt.clock.advanceTo(open + d.turnMs);
  }
}

/* ═════════════════════════ 보고서 보조 ═════════════════════════ */

type Variant = 'archive' | 'no-archive' | 'archive-null' | 'archive-empty';
const VARIANTS: Variant[] = ['archive', 'no-archive', 'archive-null', 'archive-empty'];

function withVariant(s: GameState, v: Variant): GameState {
  const c = structuredClone(s);
  if (v === 'no-archive') delete c.archive;
  else if (v === 'archive-null') (c as unknown as { archive: null }).archive = null;
  else if (v === 'archive-empty') c.archive = [];
  return c;
}

function recordOf(state: GameState, base?: RoomRecord): RoomRecord {
  return {
    roomId: base?.roomId ?? 'r_review',
    roomCode: base?.roomCode ?? 'RVW1',
    version: base?.version ?? 1,
    createdAt: base?.createdAt ?? 1,
    updatedAt: base?.updatedAt ?? 2,
    state,
    parseError: null,
  };
}

function render(state: GameState, base?: RoomRecord): string {
  return renderReport({ room: recordOf(state, base), generatedAt: 3 });
}

/** '## 판 N — ' 상세 머리 줄 */
function detailHeads(md: string): string[] {
  return md.split('\n').filter((l) => /^## 판 \d+ — /u.test(l));
}

/** 시각·버전처럼 판 진행과 무관하게 바뀌는 줄을 빼고, 공개 전 판 표의 '현재 단계' 칸을 지운다 */
function norm(md: string): string {
  return md
    .split('\n')
    .filter((l) => !/^- (생성 시각|DB|방 코드|방 만든 시각|서버는 마지막 활동)/u.test(l))
    .map((l) => l.replace(/^(\| \d+ \| \d+번째 \| .+ \| )(브리핑|공방|발췌|배심|공개)( \|)$/u, '$1(단계)$3'))
    .join('\n');
}

/** 판 목록부터 끝까지(판 목록·판 상세·사람별 비교) */
function detailPart(md: string): string {
  const i = md.indexOf('## 판 목록');
  return i < 0 ? '' : md.slice(i);
}

/**
 * 공개 전 판의 비밀 필드를 전부 다른 값으로 바꾼다(공개 정보인 caseId·index·stage만 그대로).
 * 보고서가 이 판에서 무엇이든 읽어 출력한다면 결과가 달라진다.
 */
function scramble(r: RoundState, keepReveal = false): void {
  const card = getCase(r.caseId);
  r.variantId = card.variants.find((v) => v.id !== r.variantId)!.id;
  r.roles = { A: r.roles.B, B: r.roles.A };
  r.jurors = [...r.jurors].reverse().concat('zz_fake_juror');
  r.firstSpeaker = r.firstSpeaker === 'A' ? 'B' : 'A';
  r.unrankedReason = r.unrankedReason === null ? 'no-manual-line' : null;
  r.forfeitedBy = 'B';
  r.briefing = {
    ...r.briefing,
    startedAt: r.briefing.startedAt + 777,
    deadline: r.briefing.deadline + 777,
    ready: { A: !r.briefing.ready.A, B: !r.briefing.ready.B },
    accessibility: { A: !r.briefing.accessibility.A, B: !r.briefing.accessibility.B },
    tutorial: !r.briefing.tutorial,
  };
  if (r.debate) {
    const d = r.debate;
    d.accessible = !d.accessible;
    d.turnMs += 10_000;
    d.startedAt += 1_234;
    d.lines = d.lines.map((l) => ({ ...l, text: `뒤섞${l.seq}`, auto: !l.auto, answersSeq: typeof l.answersSeq === 'number' ? l.answersSeq + 1 : 1, at: l.at + 99 }));
    d.turns = d.turns.map((t) => ({ ...t, auto: !t.auto, burst: !t.burst, at: t.at + 55 }));
    d.tokens = { A: 0, B: 1 };
    d.questionsAsked = { A: 4, B: 3 };
    d.manualLines = { A: 9, B: 8 };
  }
  if (r.cut) r.cut = { ...r.cut, sealed: { A: 1, B: 4 }, graceUsed: !r.cut.graceUsed, deadline: r.cut.deadline + 1 };
  if (r.jury) {
    const ballots: typeof r.jury.ballots = {};
    for (const k of [...Object.keys(r.jury.ballots), 'zz_fake_juror']) ballots[k] = { issueA: 'hold', issueB: 'false', apology: 'both', at: 42 };
    r.jury = { ...r.jury, leftCut: r.jury.leftCut === 'A' ? 'B' : 'A', ballots, deadline: r.jury.deadline + 1, graceUsed: !r.jury.graceUsed };
  }
  if (keepReveal && r.reveal) {
    r.reveal = { at: r.reveal.at + 1, apologyFirst: { zz: 'A' }, apologyRevised: { zz: 'B' }, score: { roles: { A: 9, B: 9 }, jurors: { zz: 9 }, validBallots: 9 } };
  }
}

function runCli(args: string[]) {
  return spawnSync(TSX, ['tools/playtest-report.ts', ...args], { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
}

const dropGenerated = (t: string) =>
  t
    .split('\n')
    .filter((l) => !l.startsWith('- 생성 시각'))
    .join('\n');

/* ═════════════════════════ 1. 전 단계 체크포인트(재경기 포함) ═════════════════════════ */

interface Cp {
  label: string;
  room: RoomRecord;
  state: GameState;
  /** 판 진행 중이거나 종료 화면의 현재 판 키(match:index). 로비면 null */
  curKey: string | null;
  regs: RoundReg[];
}

interface CliRun {
  label: string;
  stdout: string;
  file: string;
  outMsg: string;
  list: string;
  npm?: string;
  inProcess: string;
  regs: RoundReg[];
}

describe('검토: 원문 공개 경계 — 4인, 경기 1(2판) → 종료 → 재경기 → 경기 2(1판 공개 + 2판 진행 중)', () => {
  const cps: Cp[] = [];
  const cli: CliRun[] = [];
  let dir: string;
  let dbPath: string;
  let drv: Drv;

  const regsCopy = () => [...drv.rounds.values()].map((r) => ({ ...r, markers: [...r.markers] }));
  const cp = (label: string) => {
    const room = drv.room();
    const s = room.state!;
    const curKey = s.round && s.phase !== 'lobby' ? `${s.match}:${s.round.index}` : null;
    cps.push({ label, room, state: s, curKey, regs: regsCopy() });
  };
  const cliAt = (label: string, withNpm = false) => {
    const out = join(dir, `${label.replace(/[^a-z0-9]/giu, '_')}.md`);
    const a = runCli(['--db', dbPath, '--room', drv.pt.roomCode]);
    const b = runCli(['--db', dbPath, '--room', drv.pt.roomCode, '--out', out]);
    const l = runCli(['--db', dbPath, '--list']);
    expect(a.status, a.stderr).toBe(0);
    expect(b.status, b.stderr).toBe(0);
    expect(l.status, l.stderr).toBe(0);
    let npm: string | undefined;
    if (withNpm) {
      const n = spawnSync('npm', ['run', '--silent', 'playtest:report', '--', '--db', dbPath, '--room', drv.pt.roomCode], {
        cwd: REPO,
        encoding: 'utf8',
        timeout: 90_000,
      });
      expect(n.status, n.stderr).toBe(0);
      npm = n.stdout;
    }
    const inProcess = renderReport({ room: drv.room(), dbPath, generatedAt: 0 });
    cli.push({ label, stdout: a.stdout, file: readFileSync(out, 'utf8'), outMsg: b.stdout, list: l.stdout, npm, inProcess, regs: regsCopy() });
  };

  /** 지금 브리핑 중인 판 하나를 공개·사과표 변경까지(체크포인트: 모든 단계) */
  const playRound = (tag: string, hooks: Record<string, () => void> = {}) => {
    const reg = drv.cur();
    const p = `m${reg.match}r${reg.index}`;
    const at = (name: string) => {
      cp(`${p}:${name}`);
      hooks[name]?.();
    };
    at('briefing');
    drv.toDebate();
    at('debate-start');
    for (let t = 0; t < 12; t++) {
      drv.turn(tag, t === 5 || t === 9); // 5·9턴은 미제출 → 자동 확정
      at(`debate-t${String(t).padStart(2, '0')}`);
    }
    let s = drv.state();
    expect(s.round!.stage).toBe('cut');
    const r = s.round!;
    const starts = validStarts(r.debate!.lines);
    drv.pt.clock.advanceTo(drv.pt.clock.now + 4_000);
    drv.cmd(drv.seat(r.roles.A), 'sealCut', { start: starts[0] });
    at('cut-one-seal');
    drv.pt.clock.advanceTo(drv.pt.clock.now + 4_000);
    drv.cmd(drv.seat(r.roles.B), 'sealCut', { start: starts[starts.length - 1] });
    s = drv.state();
    expect(s.round!.stage).toBe('jury');
    at('jury-0');
    const [j0, j1] = s.round!.jurors;
    drv.pt.clock.advanceTo(drv.pt.clock.now + 6_000);
    drv.cmd(drv.seat(j0!), 'submitBallot', { issueA: 'true', issueB: 'hold', apology: 'A' });
    expect(drv.state().round!.stage).toBe('jury');
    at('jury-1');
    drv.pt.clock.advanceTo(drv.pt.clock.now + 6_000);
    drv.cmd(drv.seat(j1!), 'submitBallot', { issueA: 'false', issueB: 'true', apology: 'B' });
    drv.markRevealed();
    at('reveal');
    drv.pt.clock.advanceTo(drv.pt.clock.now + 5_000);
    drv.cmd(drv.seat(j0!), 'reviseApology', { apology: 'both' });
    at('revised');
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'de-report-review-'));
    dbPath = join(dir, 'review.sqlite');
    drv = new Drv(openFakeRoom({ dbPath, nicks: ['가온', '나봄', '다슬', '라희'], randomSeed: 777 }));
    const host = drv.seat(drv.state().hostSeatId);
    drv.cmd(host, 'setRounds', { rounds: 2 });
    cp('m0:lobby');
    drv.cmd(host, 'start', {});
    playRound('밀M0R0');
    drv.cmd(drv.hostish(), 'nextRound', {});
    playRound('밀M0R1', { 'jury-1': () => cliAt('m0r1:jury-1') });
    drv.cmd(drv.hostish(), 'nextRound', {});
    expect(drv.state().phase).toBe('ended');
    cp('m0:ended');
    drv.cmd(drv.hostish(), 'rematch', {});
    cp('m1:lobby');
    drv.cmd(drv.hostish(), 'start', {});
    playRound('밀M1R0', { 'debate-t06': () => cliAt('m1r0:debate-t06', true) });
    drv.cmd(drv.hostish(), 'nextRound', {});
    // 경기 2의 2번째 판: 공방 몇 턴까지만(진행 중으로 남긴다)
    drv.cur();
    cp('m1r1:briefing');
    drv.toDebate();
    for (let t = 0; t < 4; t++) {
      drv.turn('밀M1R1');
      cp(`m1r1:debate-t0${t}`);
    }
    cliAt('m1r1:debate-t03');
  }, 240_000);

  afterAll(() => {
    drv?.pt.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('진행기 확인: 판마다 고유 자유 줄이 여러 개 커밋되었고, 공개는 진행기가 일으킨 시점에만 일어났다', () => {
    expect([...drv.rounds.keys()]).toEqual(['0:0', '0:1', '1:0', '1:1']);
    for (const r of drv.rounds.values()) expect(r.markers.length, r.key).toBeGreaterThanOrEqual(r.key === '1:1' ? 2 : 6);
    for (const c of cps) {
      const cur = c.curKey ? c.regs.find((r) => r.key === c.curKey) : undefined;
      if (c.state.round && c.curKey) expect(isRevealed(c.state.round), c.label).toBe(!!cur?.revealed);
    }
    // 재경기 뒤 1번째 판은 경기 1의 1번째 판과 같은 사건·같은 index다(겹침 공격의 전제)
    expect(drv.rounds.get('1:0')!.caseId).toBe(drv.rounds.get('0:0')!.caseId);
  });

  it('모든 체크포인트 × 보관 변형 4종: 공개 전 판의 고유 자유 줄은 어디에도 없고, 공개된 판의 고유 자유 줄은 있다(양성 대조)', () => {
    for (const c of cps) {
      for (const v of VARIANTS) {
        const md = render(withVariant(c.state, v), c.room);
        const where = `${c.label} / ${v}`;
        for (const reg of c.regs) {
          if (!reg.revealed) {
            for (const mk of reg.markers) expect(md, `${where}: 공개 전 판 ${reg.key}의 ${mk}`).not.toContain(mk);
          } else if (v === 'archive' || reg.key === c.curKey) {
            for (const mk of reg.markers) expect(md, `${where}: 공개된 판 ${reg.key}의 ${mk}`).toContain(mk);
          }
        }
        // 상세 판 수 = (보관 있음) 공개된 판 전부 / (보관 없음·null·빈 배열) 공개된 현재 판 하나 또는 0
        const revealed = c.regs.filter((r) => r.revealed);
        const curRevealed = !!c.curKey && revealed.some((r) => r.key === c.curKey);
        expect(detailHeads(md), where).toHaveLength(v === 'archive' ? revealed.length : curRevealed ? 1 : 0);
        expect(md, where).not.toMatch(/undefined|NaN|\[object Object\]/u);
      }
    }
  });

  it('비간섭: 공개 전 현재 판의 비밀 필드(변형·원문·답 연결·봉인·배심표·좌우·시각·배역)를 전부 바꿔도 보고서가 한 글자도 안 바뀐다', () => {
    let checked = 0;
    for (const c of cps) {
      const cur = c.curKey ? c.regs.find((r) => r.key === c.curKey) : undefined;
      if (!c.curKey || cur?.revealed) continue;
      for (const v of VARIANTS) {
        const base = withVariant(c.state, v);
        const changed = structuredClone(base);
        scramble(changed.round!);
        expect(isRevealed(changed.round)).toBe(false);
        expect(render(changed, c.room), `${c.label} / ${v}`).toBe(render(base, c.room));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(60);
  });

  it('불변: 같은 판의 공개 전 체크포인트(브리핑→공방 12턴→봉인 1개→배심표 0·1장)끼리 보고서가 같다(시각·버전·단계 칸 제외)', () => {
    const groups = new Map<string, Cp[]>();
    for (const c of cps) {
      const cur = c.curKey ? c.regs.find((r) => r.key === c.curKey) : undefined;
      if (!c.curKey || cur?.revealed) continue;
      groups.set(c.curKey, [...(groups.get(c.curKey) ?? []), c]);
    }
    expect([...groups.keys()]).toEqual(['0:0', '0:1', '1:0', '1:1']);
    for (const [key, list] of groups) {
      expect(list.length, key).toBeGreaterThanOrEqual(key === '1:1' ? 5 : 17);
      for (const v of VARIANTS) {
        const first = norm(render(withVariant(list[0]!.state, v), list[0]!.room));
        for (const c of list.slice(1)) expect(norm(render(withVariant(c.state, v), c.room)), `${c.label} / ${v}`).toBe(first);
      }
    }
  });

  it('불변: 공개 전 체크포인트(다음 판 진행 중·종료·재경기 로비 포함)의 상세 구역은 직전 공개 시점과 같다', () => {
    let last: string | null = null;
    let compared = 0;
    for (const c of cps) {
      const md = render(c.state, c.room);
      const cur = c.curKey ? c.regs.find((r) => r.key === c.curKey) : undefined;
      if (cur?.revealed) {
        last = detailPart(md);
      } else if (last !== null) {
        expect(detailPart(md), c.label).toBe(last);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(40);
  });

  it('이전에 공개된 판은 다음 판이 진행 중이어도(경기 1의 2번째 판, 재경기 로비, 경기 2) 상세가 나온다', () => {
    const at = (label: string) => cps.find((c) => c.label === label)!;
    const m0r1 = render(at('m0r1:jury-1').state);
    expect(detailHeads(m0r1)).toEqual([expect.stringContaining('(경기 1 · 1번째 판)')]);
    const lobby = render(at('m1:lobby').state);
    expect(detailHeads(lobby)).toHaveLength(2);
    expect(lobby).not.toContain('## 공개 전 판');
    expect(lobby).not.toContain('아직 시작한 판이 없습니다');
    const m1r1 = render(at('m1r1:debate-t03').state);
    expect(detailHeads(m1r1).map((h) => h.replace(/^## 판 \d+ — .+ \(/u, '('))).toEqual([
      '(경기 1 · 1번째 판)',
      '(경기 1 · 2번째 판)',
      '(경기 2 · 1번째 판)',
    ]);
    expect(pendingRounds(at('m1r1:debate-t03').state)).toEqual([
      { match: 1, index: 1, caseTitle: getCase(drv.rounds.get('1:1')!.caseId).title, stage: 'debate' },
    ]);
  });

  it('재경기 뒤 index 겹침(경기 1·2의 1번째 판, 같은 사건): 공개 전에는 경기 2 판 상세 없음, 공개 뒤 정확히 한 번씩(중복·누락 없음)', () => {
    const at = (label: string) => cps.find((c) => c.label === label)!;
    for (const label of ['m1r0:briefing', 'm1r0:debate-t11', 'm1r0:cut-one-seal', 'm1r0:jury-1']) {
      const md = render(at(label).state);
      const heads = detailHeads(md);
      expect(heads.filter((h) => h.includes('(경기 1 · 1번째 판)')), label).toHaveLength(1);
      expect(heads.filter((h) => h.includes('(경기 2 ·')), label).toHaveLength(0);
      expect(md, label).toContain('| 2 | 1번째 |');
    }
    for (const label of ['m1r0:reveal', 'm1r0:revised']) {
      const s = at(label).state;
      const md = render(s);
      const heads = detailHeads(md);
      expect(heads.filter((h) => h.includes('(경기 1 · 1번째 판)')), label).toHaveLength(1);
      expect(heads.filter((h) => h.includes('(경기 2 · 1번째 판)')), label).toHaveLength(1);
      expect(heads, label).toHaveLength(3);
      expect(roundEntries(s).map((e) => `${e.match}:${e.round.index}:${e.source}`)).toEqual(['0:0:archive', '0:1:archive', '1:0:archive']);
      const old = render(withVariant(s, 'no-archive'));
      expect(detailHeads(old)).toEqual([expect.stringContaining('(경기 2 · 1번째 판)')]);
    }
    // 공개 후 사과표 변경은 보관본에 반영된다(경기 2 판의 배심표 행에서 '사과표 바뀜 예')
    const revised = render(at('m1r0:revised').state);
    const sec = revised.split(/\n(?=## 판 \d+ — )/u).find((x) => x.includes('(경기 2 · 1번째 판)'))!;
    expect(sec).toMatch(/\| 둘 다 \| 예 \|/u);
  });

  it('history 요약(구형 DB·보관 없음)과 참가자 합계에 공개 전 판이 들어가지 않는다', () => {
    for (const c of cps) {
      const s = c.state;
      const revealedNow = c.regs.filter((r) => r.revealed && r.match === s.match).length;
      for (const v of ['no-archive', 'archive-null', 'archive-empty'] as const) {
        const md = render(withVariant(s, v), c.room);
        const hist = (md.split('## history 요약')[1] ?? '').split('\n## ')[0]!;
        const rows = hist.split('\n').filter((l) => /^\| \d+ \| /u.test(l));
        expect(rows, `${c.label} / ${v}`).toHaveLength(revealedNow);
      }
    }
  });

  it('CLI: 표준 출력·--out 파일·npm run 본문이 같고(생성 시각 줄만 다름), 공개 전 판의 고유 줄은 어디에도 없다(완료 메시지·--list 포함)', () => {
    expect(cli.map((x) => x.label)).toEqual(['m0r1:jury-1', 'm1r0:debate-t06', 'm1r1:debate-t03']);
    expect(cli.filter((x) => x.npm !== undefined).map((x) => x.label)).toEqual(['m1r0:debate-t06']); // npm run 경로도 실제로 돌았다
    for (const run of cli) {
      expect(dropGenerated(run.stdout), run.label).toBe(dropGenerated(run.file));
      expect(dropGenerated(run.stdout), run.label).toBe(dropGenerated(run.inProcess));
      if (run.npm !== undefined) expect(dropGenerated(run.npm), run.label).toBe(dropGenerated(run.stdout));
      for (const reg of run.regs) {
        for (const text of [run.stdout, run.file, run.outMsg, run.list, run.npm ?? '']) {
          if (!reg.revealed) for (const mk of reg.markers) expect(text, `${run.label}: ${reg.key} ${mk}`).not.toContain(mk);
        }
        if (reg.revealed) for (const mk of reg.markers) expect(run.file, `${run.label}: 공개된 ${reg.key} ${mk}`).toContain(mk);
      }
      const nRevealed = run.regs.filter((r) => r.revealed).length;
      expect(run.outMsg).toContain(`원문 공개된 판 ${nRevealed}개, 공개 전 판 1개는 상세 제외`);
      expect(detailHeads(run.file)).toHaveLength(nRevealed);
    }
  });
});

/* ═════════════════════════ 2. 기권·장기 이탈·창 미봉인·유효표 0 ═════════════════════════ */

describe('검토: 미완료 경로 — 서버가 공개 단계로 넘긴 뒤에만 상세', () => {
  const cps: Cp[] = [];
  let drv: Drv;

  beforeAll(() => {
    drv = new Drv(openFakeRoom({ dbPath: ':memory:', nicks: ['마루', '바다', '사랑'], randomSeed: 4242 }));
    const regsCopy = () => [...drv.rounds.values()].map((r) => ({ ...r, markers: [...r.markers] }));
    const cp = (label: string) => {
      const room = drv.room();
      const s = room.state!;
      cps.push({ label, room, state: s, curKey: s.round && s.phase !== 'lobby' ? `${s.match}:${s.round.index}` : null, regs: regsCopy() });
    };
    const host = drv.seat(drv.state().hostSeatId);
    drv.cmd(host, 'setRounds', { rounds: 4 });
    drv.cmd(host, 'start', {});

    // 판 1: 브리핑 중 기권
    let r = drv.state().round!;
    drv.cur();
    cp('r0:briefing');
    drv.cmd(drv.seat(r.roles.A), 'forfeit', {});
    drv.markRevealed();
    cp('r0:forfeit-reveal');
    drv.cmd(drv.hostish(), 'nextRound', {});

    // 판 2: 공방 도중 기권
    drv.toDebate();
    for (let t = 0; t < 5; t++) drv.turn('숨R1');
    cp('r1:debate');
    r = drv.state().round!;
    drv.cmd(drv.seat(r.roles.B), 'forfeit', {});
    drv.markRevealed();
    cp('r1:forfeit-reveal');
    drv.cmd(drv.hostish(), 'nextRound', {});

    // 판 3: 배역 A가 공방 시작 직후 끊김 → 장기 이탈(진행은 계속) → A는 봉인 못 함 → 유예까지 지나 창 미봉인
    drv.toDebate();
    r = drv.state().round!;
    const gone = drv.seat(r.roles.A);
    drv.pt.manager.disconnect(gone.session);
    for (let t = 0; t < 12; t++) {
      drv.turn('숨R2');
      if (t === 6) {
        expect(drv.state().round!.unrankedReason).toBe('absence');
        cp('r2:absence-debate');
      }
    }
    expect(drv.state().round!.stage).toBe('cut');
    const starts = validStarts(drv.state().round!.debate!.lines);
    drv.cmd(drv.seat(r.roles.B), 'sealCut', { start: starts[0] });
    cp('r2:cut-one-seal');
    drv.pt.clock.advanceTo(drv.state().round!.cut!.deadline + 1); // 첫 마감 → 유예
    expect(drv.state().round!.stage).toBe('cut');
    cp('r2:cut-grace');
    drv.pt.clock.advanceTo(drv.state().round!.cut!.deadline + 1); // 유예 마감 → 창 미봉인
    drv.markRevealed();
    expect(drv.state().round!.incompleteReason).toBe('cut-missing');
    cp('r2:cut-missing-reveal');
    drv.cmd(drv.hostish(), 'nextRound', {});

    // 판 4: 끊긴 사람이 배심원 → 표 없음 → 유예까지 지나 유효표 0
    drv.toDebate();
    for (let t = 0; t < 12; t++) drv.turn('숨R3');
    r = drv.state().round!;
    const st = validStarts(r.debate!.lines);
    drv.cmd(drv.seat(r.roles.A), 'sealCut', { start: st[0] });
    drv.cmd(drv.seat(r.roles.B), 'sealCut', { start: st[st.length - 1] });
    expect(drv.state().round!.stage).toBe('jury');
    expect(drv.state().round!.jurors).toEqual([gone.seatId]);
    cp('r3:jury');
    drv.pt.clock.advanceTo(drv.state().round!.jury!.deadline + 1);
    expect(drv.state().round!.stage).toBe('jury');
    cp('r3:jury-grace');
    drv.pt.clock.advanceTo(drv.state().round!.jury!.deadline + 1);
    drv.markRevealed();
    expect(drv.state().round!.incompleteReason).toBe('no-ballots');
    cp('r3:no-ballots-reveal');
    drv.cmd(drv.hostish(), 'nextRound', {});
    expect(drv.state().phase).toBe('ended');
    cp('ended');
  }, 120_000);

  afterAll(() => drv?.pt.close());

  it('공개 단계 진입 전(브리핑·공방·장기 이탈 표시 후·봉인 1개·유예 중·배심): 상세 없음, 고유 줄 없음, 비간섭', () => {
    const pendingLabels = ['r0:briefing', 'r1:debate', 'r2:absence-debate', 'r2:cut-one-seal', 'r2:cut-grace', 'r3:jury', 'r3:jury-grace'];
    for (const label of pendingLabels) {
      const c = cps.find((x) => x.label === label)!;
      const cur = c.regs.find((r) => r.key === c.curKey)!;
      expect(cur.revealed, label).toBe(false);
      for (const v of VARIANTS) {
        const base = withVariant(c.state, v);
        const md = render(base, c.room);
        for (const mk of cur.markers) expect(md, `${label} / ${v}: ${mk}`).not.toContain(mk);
        expect(detailHeads(md).filter((h) => h.includes(`(경기 1 · ${cur.index + 1}번째 판)`)), `${label} / ${v}`).toHaveLength(0);
        expect(md).toContain('## 공개 전 판 — 상세 제외');
        const changed = structuredClone(base);
        scramble(changed.round!);
        expect(render(changed, c.room), `${label} / ${v} 비간섭`).toBe(md);
      }
    }
  });

  it('공개 단계 진입 뒤(기권·창 미봉인·유효표 0): 그 판 상세가 나오고 미완료 사유가 적힌다 — 서버 공개 화면과 같은 범위', () => {
    const cases: [string, number, string][] = [
      ['r0:forfeit-reveal', 0, '미완료(순위 제외 — 기권(배역 A))'],
      ['r1:forfeit-reveal', 1, '미완료(순위 제외 — 기권(배역 B))'],
      ['r2:cut-missing-reveal', 2, '미완료(순위 제외 — 창 미봉인)'],
      ['r3:no-ballots-reveal', 3, '미완료(순위 제외 — 유효표 0)'],
    ];
    for (const [label, index, status] of cases) {
      const c = cps.find((x) => x.label === label)!;
      const reg = c.regs.find((r) => r.key === `0:${index}`)!;
      for (const v of VARIANTS) {
        const md = render(withVariant(c.state, v), c.room);
        const sec = md.split(/\n(?=## 판 \d+ — )/u).find((x) => x.includes(`(경기 1 · ${index + 1}번째 판)`));
        expect(sec, `${label} / ${v}`).toBeDefined();
        expect(sec!, label).toContain(`- 판 상태: ${status}`);
        expect(sec!, label).toContain(`- 사실표 변형: ${reg.variantId}`);
        for (const mk of reg.markers) expect(sec!, `${label}: ${mk}`).toContain(mk);
        expect(md).not.toContain('## 공개 전 판');
      }
    }
    // 종료: 네 판 모두 상세(보관)
    expect(detailHeads(render(cps.find((x) => x.label === 'ended')!.state))).toHaveLength(4);
  });
});

/* ═════════════════════════ 3. 손상된 상태 JSON ═════════════════════════ */

describe('검토: 손상된 상태 JSON — 안전한 쪽으로', () => {
  // 기준 상태: 3인, 판 1 공개(보관) → 판 2 배심 중(봉인 2개, 표 0장 — 3인이면 배심원 1명이라 표 1장이면 공개된다)
  let base: GameState;
  let prev: ArchivedRound;
  let curMarkers: string[];
  let prevMarkers: string[];

  beforeAll(() => {
    const drv = new Drv(openFakeRoom({ dbPath: ':memory:', nicks: ['아라', '자람', '차오'], randomSeed: 99 }));
    try {
      const host = drv.seat(drv.state().hostSeatId);
      drv.cmd(host, 'setRounds', { rounds: 2 });
      drv.cmd(host, 'start', {});
      for (const tag of ['깨R0', '깨R1']) {
        drv.toDebate();
        for (let t = 0; t < 12; t++) drv.turn(tag);
        const r = drv.state().round!;
        const st = validStarts(r.debate!.lines);
        drv.cmd(drv.seat(r.roles.A), 'sealCut', { start: st[0] });
        drv.cmd(drv.seat(r.roles.B), 'sealCut', { start: st[st.length - 1] });
        if (tag === '깨R1') break;
        drv.cmd(drv.seat(r.jurors[0]!), 'submitBallot', { issueA: 'true', issueB: 'true', apology: 'A' });
        drv.markRevealed();
        drv.cmd(drv.hostish(), 'nextRound', {});
      }
      base = drv.state();
      expect(base.round!.stage).toBe('jury');
      prev = base.archive![0]!;
      prevMarkers = drv.rounds.get('0:0')!.markers;
      curMarkers = drv.rounds.get('0:1')!.markers;
      expect(prevMarkers.length).toBeGreaterThan(3);
      expect(curMarkers.length).toBeGreaterThan(3);
    } finally {
      drv.pt.close();
    }
  }, 60_000);

  const noCurSecrets = (md: string, label: string) => {
    for (const mk of curMarkers) expect(md, `${label}: ${mk}`).not.toContain(mk);
    expect(md, label).not.toContain(`- 사실표 변형: ${base.round!.variantId}`);
  };

  it('보관 키 없음·null·빈 배열·배열 아닌 값: 현재 판(배심 중) 상세 없음, 공개된 판 1은 보관이 있을 때만', () => {
    const variants: [string, (s: GameState) => void, number][] = [
      ['키 없음', (s) => delete s.archive, 0],
      ['null', (s) => ((s as unknown as { archive: null }).archive = null), 0],
      ['빈 배열', (s) => (s.archive = []), 0],
      ['객체', (s) => ((s as unknown as { archive: object }).archive = { 0: prev }), 0],
      ['정상', () => {}, 1],
    ];
    for (const [label, f, heads] of variants) {
      const s = structuredClone(base);
      f(s);
      const md = render(s);
      noCurSecrets(md, label);
      expect(detailHeads(md), label).toHaveLength(heads);
      if (heads) for (const mk of prevMarkers) expect(md, label).toContain(mk);
    }
  });

  it('현재 판 stage는 reveal인데 reveal이 null / reveal은 있는데 stage가 jury: 공개로 보지 않는다(보관 유무 모두, 비간섭)', () => {
    const a = structuredClone(base);
    a.round!.stage = 'reveal';
    const b = structuredClone(base);
    b.round!.reveal = { at: 1, apologyFirst: {}, apologyRevised: {}, score: null };
    for (const [label, s] of [
      ['stage만 reveal', a],
      ['reveal만 있음', b],
    ] as const) {
      expect(isRevealed(s.round)).toBe(false);
      for (const v of VARIANTS) {
        const vs = withVariant(s, v);
        const md = render(vs);
        noCurSecrets(md, `${label} / ${v}`);
        expect(detailHeads(md).filter((h) => h.includes('2번째 판')), `${label} / ${v}`).toHaveLength(0);
        const changed = structuredClone(vs);
        scramble(changed.round!, true);
        expect(render(changed), `${label} / ${v} 비간섭`).toBe(md);
      }
    }
  });

  it('보관 항목이 공개 전 상태(stage jury, reveal 있음/없음)로 손상: 상세에 넣지 않고 비간섭', () => {
    for (const [label, f] of [
      ['stage jury + reveal null', (r: RoundState) => ((r.stage = 'jury'), (r.reveal = null))],
      ['stage jury + reveal 있음', (r: RoundState) => (r.stage = 'jury')],
      ['stage reveal + reveal null', (r: RoundState) => (r.reveal = null)],
    ] as const) {
      const s = structuredClone(base);
      f(s.archive![0]!.round);
      const md = render(s);
      for (const mk of prevMarkers) expect(md, `${label}: ${mk}`).not.toContain(mk);
      noCurSecrets(md, label);
      expect(detailHeads(md), label).toHaveLength(0);
      const changed = structuredClone(s);
      scramble(changed.archive![0]!.round, true);
      expect(render(changed), `${label} 비간섭`).toBe(md);
    }
  });

  it('보관에 round가 숫자인 항목·다른 경기의 round 없는 항목이 섞여도 비밀은 안 나온다(던지지도 않는다)', () => {
    const s = structuredClone(base);
    (s.archive as unknown[]).push({ match: 0, round: 5, closedAt: 1 }, { match: 7, closedAt: 1 });
    const md = render(s);
    noCurSecrets(md, '숫자 round');
    expect(detailHeads(md)).toHaveLength(1);
  });

  // ── 검토 발견 결함 — 통합 책임자가 고침(it.fails → it) ──

  it('보관 맨 앞에 null 항목이 있어도 보고서를 낸다(현재 경기 history가 있을 때) — 검토 발견 수정', () => {
    const s = structuredClone(base);
    (s.archive as unknown[]).unshift(null);
    expect(() => render(s)).not.toThrow();
  });

  it('현재 경기 번호의 round 없는 보관 항목이 앞에 있어도 보고서를 낸다 — 검토 발견 수정', () => {
    const s = structuredClone(base);
    (s.archive as unknown[]).unshift({ match: s.match, closedAt: 1 });
    expect(() => render(s)).not.toThrow();
  });

  it('CLI도 같은 손상 DB에서 종료 코드 0으로 보고서를 낸다 — 검토 발견 수정', () => {
    const dir = mkdtempSync(join(tmpdir(), 'de-report-review-cli-'));
    try {
      const s = structuredClone(base);
      (s.archive as unknown[]).unshift(null);
      const dbPath = join(dir, 'broken.sqlite');
      const store = new RoomStoreCtor(dbPath);
      store.insertRoom(
        { gameId: GAME, roomId: 'r_broken', roomCode: 'BRKN', version: 3, seed: 'x', stateJson: JSON.stringify(s), createdAt: 1, updatedAt: 2 },
        { gameId: GAME, roomId: 'r_broken', seatId: s.players[0]!.seatId, nickname: '아라', keyHash: 'h', createdAt: 1 },
      );
      store.close();
      const r = runCli(['--db', dbPath, '--room', 'BRKN']);
      expect(r.stderr).not.toMatch(/TypeError|at renderReport/u);
      expect(r.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('보관에는 공개본, 현재 상태에는 같은 (경기, 판)이 공개 전(배심)인 모순 상태: 현재 상태 기준으로 상세 제외 — 검토 발견 수정', () => {
    const s = structuredClone(base);
    // 현재 판(경기 1·2번째 판, 배심 중)의 "공개본"이 보관에 들어 있는 손상 — 엔진 정상 흐름에서는 생기지 않는다
    const fake = structuredClone(s.round!);
    fake.stage = 'reveal';
    fake.status = 'ranked';
    fake.reveal = { at: 5, apologyFirst: {}, apologyRevised: {}, score: null };
    s.archive!.push({ match: s.match, round: fake, closedAt: 5 });
    const md = render(s);
    noCurSecrets(md, '모순 상태');
    expect(pendingRounds(s).filter((p) => p.match === s.match && p.index === s.round!.index)).toHaveLength(1);
  });

  it('status가 live인데 stage reveal + reveal 기록이 있는 손상 상태는 공개 전으로 본다(세 신호가 모두 공개여야 공개) — 검토 발견 수정', () => {
    const s = structuredClone(base);
    s.round!.stage = 'reveal';
    s.round!.reveal = { at: 5, apologyFirst: {}, apologyRevised: {}, score: null };
    expect(s.round!.status).toBe('live');
    expect(isRevealed(s.round)).toBe(false);
    const md = render(withVariant(s, 'no-archive'));
    noCurSecrets(md, 'status live 손상');
    expect(detailHeads(md)).toHaveLength(0);
  });

  it('history에 null이 섞인 구형 DB도 보고서를 낸다 — 검토 발견 수정', () => {
    const s = withVariant(base, 'no-archive');
    (s.history as unknown[]).push(null);
    expect(() => render(s)).not.toThrow();
  });
});

