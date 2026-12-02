/**
 * 플레이테스트 기록 도구(tools/playtest-report.ts) 검사
 *
 * 임시 SQLite 파일에 실제 방 서버 계층(RoomManager + devilsEditAdapter, 가짜 시계)으로 3인 3판을 진행·저장한 뒤,
 * 서버(매니저)가 DB를 연 채로 보고서를 만든다. ⚠ 진행은 각본대로의 자동 입력이며 사람 플레이가 아니다.
 *
 *  - 판 3개, 판마다 합법 창 전체 목록·A/B가 고른 창·겹침·㉠/㉡, 자동 확정(시간 초과), 앞뒤 공백 표시와 원문 값,
 *    연타, 배심표·사과표(1차/변경), 관찰 빈칸, '의도 미확인' 안내, 관찰자 전용 경고, 사람별 비교 표
 *  - 도구는 의도를 채우지 않는다(관찰 칸은 비어 있다)
 *  - CLI: 읽기 전용으로 열어 --out 파일 생성, 방 코드 대소문자 무시, --list, 서버가 계속 쓸 수 있음
 *  - 보관 없는 예전 DB: 공개된 현재 판과 history 요약만 출력하고 그 사실을 알린다
 *  - 원문 공개 경계: 서버가 원문 공개를 확정한 판만 상세(판 목록·판 상세·사람별 비교·표준 출력·파일 출력).
 *    공개 전 판의 사실표·원문·답변 연결·봉인·배심표는 어디에도 없다(보관 유무와 무관).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCase } from '../../packages/devils-edit/src/content/index';
import { validStarts } from '../../packages/devils-edit/src/engine/rules';
import type { GameState } from '../../packages/devils-edit/src/types';
import { RoomStore } from '../../packages/room-core/src/store';
import { openFakeRoom, runFakePlaytest, type FakePlaytest } from '../../tools/fake-playtest';
import {
  esc,
  parseArgs,
  isRevealed,
  pendingRounds,
  pickRoom,
  readRooms,
  renderReport,
  roundEntries,
  visibleSpaces,
  type RoomRecord,
} from '../../tools/playtest-report';

const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/u, '');
const TSX = join(REPO, 'node_modules', '.bin', 'tsx');
const NICKS = ['하나', '두리', '세|찌'];

function runCli(args: string[]) {
  return spawnSync(TSX, ['tools/playtest-report.ts', ...args], { cwd: REPO, encoding: 'utf8', timeout: 60_000 });
}

/** '## 판 N' 단위로 자른 구역 */
function sections(md: string): string[] {
  return md.split(/\n(?=## 판 \d+ — )/u).slice(1).map((s) => s.split(/\n(?=## 사람별 비교)/u)[0]!);
}

/** 이스케이프되지 않은 | 로 표 행을 칸으로 나눈다 */
function cells(row: string): string[] {
  return row.split(/(?<!\\)\|/u).slice(1, -1).map((c) => c.trim());
}

describe('기록 도구: 가짜 시계 3인 3판 → 사실 보고서', () => {
  let dir: string;
  let dbPath: string;
  let pt: FakePlaytest;
  let state: GameState;
  let room: RoomRecord;
  let md: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'de-report-test-'));
    dbPath = join(dir, 'game.sqlite');
    pt = runFakePlaytest({ dbPath, nicks: NICKS });
    state = pt.state();
    const read = readRooms(dbPath); // 서버(매니저)가 DB를 연 채로 읽는다
    expect(read.mode).toBe('readonly');
    room = pickRoom(read.rooms, pt.roomCode)!;
    md = renderReport({ room, dbPath, generatedAt: pt.clock.now });
  });

  afterAll(() => {
    pt?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('DB에서 읽은 상태 = 서버 상태, 끝난 판 3개가 보관되어 있다', () => {
    expect(room.state).toEqual(state);
    expect(state.phase).toBe('ended');
    expect(state.archive).toHaveLength(3);
    expect(roundEntries(state).map((e) => e.source)).toEqual(['archive', 'archive', 'archive']);
  });

  it('판 3개(세 사건)와 판 목록·참가자·경고 문구', () => {
    expect(md).toContain('## 판 1 — 지갑과 설거지');
    expect(md).toContain('## 판 2 — 단체 과제 파일');
    expect(md).toContain('## 판 3 — 합주실 예약');
    expect(sections(md)).toHaveLength(3);
    expect(md).toContain('관찰자·진행자 전용');
    expect(md).toContain('참가자에게 보여 주지 마세요');
    expect(md).toContain(`방 ${pt.roomCode}`);
    for (const n of NICKS) expect(md).toContain(esc(n));
    expect(md).toContain('세\\|찌'); // 닉네임의 | 는 표를 깨지 않게 이스케이프
    expect(md).not.toMatch(/undefined|NaN|\[object Object\]/u);
  });

  it('판마다 합법 창 전체 목록, A·B가 고른 창(✔), 겹침 줄, ㉠/㉡ 배치', () => {
    const secs = sections(md);
    state.archive!.forEach((a, k) => {
      const sec = secs[k]!;
      const lines = a.round.debate!.lines;
      const starts = validStarts(lines);
      expect(starts.length).toBeGreaterThan(1);
      expect(sec).toContain(`합법 창 **${starts.length}개**`);
      const rows = sec.split('\n').filter((l) => /^\| \d+–\d+ \|/u.test(l));
      expect(rows.map((r) => cells(r)[0])).toEqual(starts.map((s) => `${s}–${s + 2}`));
      const sealed = a.round.cut!.sealed;
      for (const row of rows) {
        const c = cells(row);
        const start = Number(c[0]!.split('–')[0]);
        expect(c[3]).toBe(sealed.A === start ? '✔' : '');
        expect(c[4]).toBe(sealed.B === start ? '✔' : '');
      }
      expect(sec).toContain(`가 고른 창: **${sealed.A}–${sealed.A! + 2}번 줄** (고를 수 있던 다른 합법 창 ${starts.length - 1}개)`);
      expect(sec).toContain(`가 고른 창: **${sealed.B}–${sealed.B! + 2}번 줄**`);
      expect(sec).toContain('- 두 창 겹침 줄: ');
      expect(sec).toMatch(/배심원 화면 배치: ㉠ = [AB]·\S+의 창\(\d+–\d+\), ㉡ = [AB]·\S+의 창\(\d+–\d+\)/u);
    });
  });

  it('원문 표: 모든 줄, 자동 확정은 "시간 초과", 답의 연결, 앞뒤 공백 표시(␣)와 원문 값(따옴표)', () => {
    const secs = sections(md);
    state.archive!.forEach((a, k) => {
      const sec = secs[k]!;
      for (const l of a.round.debate!.lines) {
        const row = sec.split('\n').find((r) => r.startsWith(`| ${l.seq} | ${l.turn + 1} | `));
        expect(row, `판 ${k + 1} 줄 ${l.seq}`).toBeDefined();
        const c = cells(row!);
        expect(c[6]).toBe(l.auto ? '예' : '아니');
        if (l.auto) expect(c[9]).toBe('시간 초과(자동 확정)');
        else expect(c[9]).toMatch(/^\d+\.\d초 \(마감 \d+\.\d초 전\)$/u);
        expect(c[7]).toBe(typeof l.answersSeq === 'number' ? `${l.answersSeq}번` : '—');
      }
      expect(a.round.debate!.lines.some((l) => l.auto)).toBe(true);
      expect(sec).toContain('| ␣그건 아니고␣ | " 그건 아니고 " |');
    });
  });

  it('턴 요약: 연타 턴·시간 초과 턴·마감 3초 이내 제출 수(단서일 뿐이라는 안내 포함)', () => {
    const [s1] = sections(md);
    expect(s1).toContain('턴 1(줄 1·2)'); // 첫 발언자의 연타(질문 둘)
    expect(s1).toContain('| 6 | B·준호 | 8 | 시간 초과(자동 확정) |');
    expect(s1).toContain('물어볼 단서');
    expect(s1).toMatch(/마감 3초 이내 제출 \|/u);
  });

  it('배심: 배심원별 판정·정답 여부·1차/변경 사과표·판 점수', () => {
    const secs = sections(md);
    state.archive!.forEach((a, k) => {
      const sec = secs[k]!;
      const j = a.round.jurors[0]!;
      const nick = state.players.find((p) => p.seatId === j)!.nickname;
      const row = sec.split('\n').find((r) => r.startsWith(`| ${esc(nick)} | `) && cells(r).length === 10);
      expect(row, `판 ${k + 1} 배심 행`).toBeDefined();
      const changed = a.round.reveal!.apologyFirst[j] !== a.round.reveal!.apologyRevised[j];
      expect(cells(row!)[7]).toBe(changed ? '예' : '아니');
      expect(sec).toContain('- 판 점수: ');
    });
  });

  it('사람 관찰 칸은 비어 있고(도구가 의도를 채우지 않음) ‘의도 미확인’ 안내가 있다', () => {
    const secs = sections(md);
    for (const sec of secs) {
      expect(sec).toContain('### 사람 관찰');
      expect(sec).toContain('**참가자 설명이 없으면 ‘의도 미확인’으로 기록합니다.**');
      expect(sec).toContain('최종 캡처의 겹침만으로 선택 의도를 단정하지 마세요');
      for (const label of [
        '고려한 다른 캡처 후보(줄 번호)',
        '최종 선택 이유(참가자 말 그대로)',
        '포기한 대안(해명·맞폭로)과 포기한 이유',
        '연타를 쓴 의도(덫·방어·기타) 또는 안 쓴 이유',
        '15초(접근성 25초) 체감: 입력을 놓쳤나 / 일부러 기다렸나',
        '공방 대기(3분) 체감',
        '원문 공개 후 질문·답 연결을 이해했나',
      ]) {
        const row = sec.split('\n').find((r) => r.startsWith(`| ${label} |`));
        expect(row, label).toBeDefined();
        expect(cells(row!).slice(1).every((c) => c === '')).toBe(true);
      }
    }
    expect(secs[0]).toContain('| 튜토리얼 뒤 첫 ‘응’이 어느 질문의 답인지 맞혔나 |');
    expect(secs[1]).not.toContain('튜토리얼 뒤 첫 ‘응’');
    expect(md).not.toContain('의도: ');
  });

  it('사람별 비교: 사람 × 판 표와, 배역을 맡은 1·2회차(고른 창·합법 창 수) 비교 빈칸', () => {
    const cmp = md.split('## 사람별 비교')[1]!;
    for (const p of state.players) {
      const row = cmp.split('\n').find((r) => r.startsWith(`| ${esc(p.nickname)} | `))!;
      expect(row).toBeDefined();
      const c = cells(row).slice(1);
      expect(c).toHaveLength(3);
      expect(c.filter((x) => x === '배심원')).toHaveLength(1); // 3인 3판: 사람마다 배심원 1번, 배역 2번
      expect(c.filter((x) => /고른 창 \d+–\d+ · 합법 창 \d+개/u.test(x))).toHaveLength(2);
      expect(cmp).toContain(`### ${esc(p.nickname)}`);
    }
    expect(cmp).toContain('| | 배역 1회차 | 배역 2회차 |');
    expect(cmp).toContain('| 고려한 캡처 후보(참가자 설명) |');
  });

  it('CLI: 서버가 연 DB를 읽기 전용으로 읽어 --out 파일을 만들고(방 코드 소문자 허용), 서버는 계속 쓸 수 있다', () => {
    const out = join(dir, 'out', 'report.md');
    const before = readRooms(dbPath).rooms.find((r) => r.roomId === pt.roomId)!.version;
    const r = runCli(['--db', dbPath, '--room', pt.roomCode.toLowerCase(), '--out', out]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('보고서를 썼어요');
    expect(r.stdout).toContain('읽기 전용');
    expect(existsSync(out)).toBe(true);
    const file = readFileSync(out, 'utf8');
    expect(file).toContain('## 판 3 — 합주실 예약');
    expect(file).toContain('## 사람별 비교');
    // 읽기만 했으므로 버전 그대로, 서버는 이어서 커밋할 수 있다(마지막 판 사과표 변경 → 보관본에도 반영)
    expect(readRooms(dbPath).rooms.find((x) => x.roomId === pt.roomId)!.version).toBe(before);
    const juror = pt.seats.find((s) => s.seatId === state.round!.jurors[0])!;
    pt.cmd(juror, 'reviseApology', { apology: 'hold' });
    const after = readRooms(dbPath).rooms.find((x) => x.roomId === pt.roomId)!;
    expect(after.version).toBe(before + 1);
    expect(after.state!.archive![2]!.round.reveal!.apologyRevised[juror.seatId]).toBe('hold');
  });

  it('--room 생략 시 가장 최근에 갱신된 방, --list는 방 목록', () => {
    pt.clock.advanceTo(pt.clock.now + 5_000);
    const r2 = pt.manager.create('devils-edit', '새방장', { send: () => {} });
    if (!r2.ok) throw new Error(r2.code);
    const rooms = readRooms(dbPath).rooms;
    expect(pickRoom(rooms)!.roomCode).toBe(r2.result.roomCode);
    expect(pickRoom(rooms, 'ZZZZ')).toBeNull();
    const lobbyMd = renderReport({ room: pickRoom(rooms)!, generatedAt: pt.clock.now });
    expect(lobbyMd).toContain('아직 시작한 판이 없습니다(로비)');
    const list = runCli(['--db', dbPath, '--list']);
    expect(list.status, list.stderr).toBe(0);
    expect(list.stdout).toContain(pt.roomCode);
    expect(list.stdout).toContain(r2.result.roomCode);
    expect(list.stdout).toContain('3판 보관');
  });

  it('보관(archive) 없는 예전 DB: 현재 판과 history 요약만 출력하고 그 사실을 알린다', () => {
    const old = structuredClone(state);
    delete old.archive;
    const oldDb = join(dir, 'old.sqlite');
    const store = new RoomStore(oldDb);
    store.insertRoom(
      { gameId: 'devils-edit', roomId: 'r_old', roomCode: 'OLDX', version: 7, seed: 'x', stateJson: JSON.stringify(old), createdAt: 1, updatedAt: 2 },
      { gameId: 'devils-edit', roomId: 'r_old', seatId: old.players[0]!.seatId, nickname: '하나', keyHash: 'h', createdAt: 1 },
    );
    store.close();
    const rr = pickRoom(readRooms(oldDb).rooms, 'oldx')!;
    const text = renderReport({ room: rr, generatedAt: 3 });
    expect(text).toContain('보관(archive)이 없습니다');
    expect(text).toContain('**공개된 현재 판과 history 요약만**');
    expect(text).toContain('## history 요약');
    expect(sections(text)).toHaveLength(1); // 마지막 판(공개된 현재 판)만 원문이 남아 있다
    expect(text).toContain('## 판 1 — 합주실 예약');
    expect(text).toContain('보관(archive)이 없는 방의 **공개된 현재 판**');
    for (const h of state.history) expect(text).toContain(`| ${h.index + 1} | ${h.caseTitle} |`);
  });

  it('보관 기능 도입 중간에 끝난 판(보관 일부): 보관에 없는 판은 요약만 남았다고 알린다', () => {
    const partial = structuredClone(state);
    partial.archive = partial.archive!.slice(2); // 판 1·2는 보관 기능 이전에 끝났다고 가정
    const text = renderReport({ room: { ...room, state: partial }, generatedAt: 3 });
    expect(text).toContain('보관(archive)에 없는 판이 2개');
    expect(text).toContain('## history 요약');
    expect(sections(text)).toHaveLength(1);
    expect(text).toContain('## 판 1 — 합주실 예약');
  });
});

describe('기록 도구: 공개 전 진행 중인 판', () => {
  it('공방 도중의 현재 판은 상세를 내지 않는다 — 사건 제목·단계만 "공개 전 판 — 상세 제외"로', () => {
    const pt = openFakeRoom({ dbPath: ':memory:' });
    try {
      const host = pt.seats[0]!;
      pt.cmd(host, 'start', {});
      const r = pt.state().round!;
      const A = pt.seats.find((s) => s.seatId === r.roles.A)!;
      const B = pt.seats.find((s) => s.seatId === r.roles.B)!;
      pt.cmd(A, 'ready', { ready: true });
      pt.cmd(B, 'ready', { ready: true });
      const d = pt.state().round!.debate!;
      pt.clock.advanceTo(d.startedAt + 2 * d.turnMs + 1_000); // 턴 1·2 시간 초과(자동 확정)
      const snap = pt.manager.snapshot('devils-edit', pt.roomId)!;
      const room: RoomRecord = {
        roomId: snap.roomId,
        roomCode: snap.roomCode,
        version: snap.version,
        createdAt: snap.createdAt,
        updatedAt: snap.updatedAt,
        state: snap.state as GameState,
        parseError: null,
      };
      const text = renderReport({ room, generatedAt: pt.clock.now });
      const card = getCase(r.caseId);
      expect(text).toContain('## 공개 전 판 — 상세 제외');
      expect(text).toContain(`| 1 | 1번째 | ${card.title} | 공방 |`);
      expect(text).toContain('아직 원문이 공개된 판이 없습니다');
      expect(sections(text)).toHaveLength(0);
      for (const f of card.facts) {
        expect(text).not.toContain(f.trueText);
        expect(text).not.toContain(f.falseText);
      }
      for (const q of card.questions) expect(text).not.toContain(q.text);
      expect(text).not.toContain(r.variantId);
      expect(text).not.toContain('시간 초과(자동 확정)');
      expect(text).not.toContain('사실표 전체');
      expect(text).not.toContain('- 사실표 변형:');
      expect(text).not.toContain('### 원문');
      expect(text).not.toContain('### 배심');
      expect(text).not.toMatch(/undefined|NaN|\[object Object\]/u);
    } finally {
      pt.close();
    }
  });
});

describe('기록 도구: 표기 보조·인자', () => {
  it('앞뒤 공백은 ␣, 특수 공백은 코드 포인트로 보인다', () => {
    expect(visibleSpaces(' 가 나 ')).toBe('␣가 나␣');
    expect(visibleSpaces('\u{3000}가')).toBe('⟨U+3000⟩가');
    expect(visibleSpaces('가\u{A0}나')).toBe('가⟨U+00A0⟩나');
    expect(visibleSpaces('가나')).toBe('가나');
  });

  it('마크다운 이스케이프: 표 구분자·HTML·강조 기호', () => {
    expect(esc('a|b<i>*_`[x]\\')).toBe('a\\|b&lt;i&gt;\\*\\_\\`\\[x\\]\\\\');
  });

  it('인자: 기본 DB는 DB_PATH 또는 data/devils-edit.sqlite, 모르는 인자는 거절', () => {
    expect(parseArgs([], {}).db).toBe(join(REPO, 'data', 'devils-edit.sqlite'));
    expect(parseArgs([], { DB_PATH: '/tmp/x.sqlite' }).db).toBe('/tmp/x.sqlite');
    expect(parseArgs(['--room', 'abcd', '--out', 'r.md'], {})).toMatchObject({ room: 'abcd', out: resolve('r.md') });
    expect(() => parseArgs(['--bogus'], {})).toThrow(/알 수 없는 인자/u);
    expect(() => parseArgs(['--db'], {})).toThrow(/값이 필요/u);
  });

  it('없는 DB 파일은 분명한 오류', () => {
    expect(() => readRooms(join(tmpdir(), 'no-such-dir-de', 'x.sqlite'))).toThrow(/DB 파일이 없어요/u);
  });
});

/* ═════════════════════════ 원문 공개 경계 ═════════════════════════ */

describe('기록 도구: 원문 공개 경계 — 서버가 공개를 확정한 판만 상세', () => {
  // 4인(배심원 2명) 3판을 각본대로 진행하며, 단계마다 그 순간의 서버 상태로 보고서를 만든다.
  // 같은 상태에서 보관(archive)을 지운 "구형 DB" 보고서도 만든다. r1:debate에서는 실제 CLI(표준 출력·--out 파일)도 돌린다.
  interface Snap {
    label: string;
    state: GameState;
    md: string;
    mdOld: string;
    stdout?: string;
    file?: string;
    cliMsg?: string;
  }
  const snaps = new Map<string, Snap>();
  let dir: string;
  let pt: FakePlaytest;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'de-report-boundary-'));
    const dbPath = join(dir, 'boundary.sqlite');
    pt = runFakePlaytest({
      dbPath,
      nicks: ['가람', '나래', '다온', '라온'],
      onCheckpoint: (label, p) => {
        const snap = p.manager.snapshot('devils-edit', p.roomId)!;
        const state = structuredClone(snap.state as GameState);
        const room: RoomRecord = {
          roomId: snap.roomId,
          roomCode: snap.roomCode,
          version: snap.version,
          createdAt: snap.createdAt,
          updatedAt: snap.updatedAt,
          state,
          parseError: null,
        };
        const old = structuredClone(state);
        delete old.archive;
        const entry: Snap = {
          label,
          state,
          md: renderReport({ room, generatedAt: p.clock.now }),
          mdOld: renderReport({ room: { ...room, state: old }, generatedAt: p.clock.now }),
        };
        if (label === 'r1:debate' || label === 'r1:jury-ballot-0') {
          const out = join(dir, `${label.replace(/[^a-z0-9]/giu, '_')}.md`);
          const a = runCli(['--db', dbPath, '--room', p.roomCode]);
          const b = runCli(['--db', dbPath, '--room', p.roomCode, '--out', out]);
          expect(a.status, a.stderr).toBe(0);
          expect(b.status, b.stderr).toBe(0);
          entry.stdout = a.stdout;
          entry.file = readFileSync(out, 'utf8');
          entry.cliMsg = b.stdout;
        }
        snaps.set(label, entry);
      },
    });
  }, 120_000);

  afterAll(() => {
    pt?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  /** 이 판의 비밀(공개 전이면 보고서 어디에도 없어야 하는 것): 변형 id, 사실표 문장 전부, 질문 문구 전부 */
  function secretsOf(caseId: string, variantId: string): string[] {
    const card = getCase(caseId);
    return [variantId, ...card.facts.flatMap((f) => [f.trueText, f.falseText]), ...card.questions.map((q) => q.text)];
  }
  const titleOf = (caseId: string) => getCase(caseId).title;
  const sectionTitles = (md: string) => sections(md).map((s) => s.split('\n')[0]!);
  /** 사람별 비교 머리 행 */
  const compareHeader = (md: string) => (md.split('## 사람별 비교')[1] ?? '').split('\n').find((l) => l.startsWith('| 사람 |')) ?? '';

  function expectNoSecretsOfCurrent(snap: Snap, md: string): void {
    const r = snap.state.round!;
    expect(isRevealed(r), snap.label).toBe(false);
    for (const x of secretsOf(r.caseId, r.variantId)) expect(md, `${snap.label}: ${x}`).not.toContain(x);
    const title = titleOf(r.caseId);
    expect(sectionTitles(md).some((t) => t.includes(title)), `${snap.label} 판 상세`).toBe(false);
    expect(compareHeader(md).includes(title), `${snap.label} 사람별 비교`).toBe(false);
    expect(md).toContain('## 공개 전 판 — 상세 제외');
    expect(md).toContain(`| ${title} | `);
    // 상세 블록의 흔적(사실표 전체·변형 표시)도 공개된 판 수만큼만 있다
    const revealedCount = sectionTitles(md).length;
    expect((md.match(/- 사실표 변형: /gu) ?? []).length).toBe(revealedCount);
    expect((md.match(/사실표 전체 \(관찰자 전용\)/gu) ?? []).length).toBe(revealedCount);
  }

  const UNREVEALED = ['briefing', 'debate', 'cut-one-seal', 'jury-ballot-0'];

  it('체크포인트가 모두 기록되었다 (판마다 브리핑·공방·봉인 1개·배심표 1장·공개)', () => {
    for (const k of [0, 1, 2]) for (const st of [...UNREVEALED, 'reveal']) expect(snaps.has(`r${k}:${st}`), `r${k}:${st}`).toBe(true);
    expect(snaps.get('r0:cut-one-seal')!.state.round!.cut!.sealed).toSatisfy(
      (s: { A: number | null; B: number | null }) => (s.A === null) !== (s.B === null),
    );
    const j = snaps.get('r0:jury-ballot-0')!.state.round!;
    expect(j.stage).toBe('jury');
    expect(Object.keys(j.jury!.ballots)).toHaveLength(1);
  });

  for (const k of [0, 1, 2]) {
    for (const st of UNREVEALED) {
      it(`판 ${k + 1} ${st}: 현재 판(공개 전)의 사실표·원문·답변 연결·봉인·배심표가 없다 — 보관 있음/구형 DB 모두`, () => {
        const snap = snaps.get(`r${k}:${st}`)!;
        expectNoSecretsOfCurrent(snap, snap.md);
        expectNoSecretsOfCurrent(snap, snap.mdOld);
        expect(pendingRounds(snap.state).map((p) => p.index)).toEqual([k]);
        // 이전에 공개된 판은 다음 판이 진행 중이어도 그대로 상세 출력(보관 있음)
        expect(sectionTitles(snap.md)).toHaveLength(k);
        for (let prev = 0; prev < k; prev++) {
          const a = snap.state.archive!.find((x) => x.round.index === prev)!;
          expect(sectionTitles(snap.md)[prev]).toContain(titleOf(a.round.caseId));
          expect(snap.md).toContain(`- 사실표 변형: ${a.round.variantId}`);
          expect(compareHeader(snap.md)).toContain(titleOf(a.round.caseId));
        }
        // 구형 DB: 공개된 현재 판이 없으므로 상세 0, 이전 판은 history 요약만
        expect(sectionTitles(snap.mdOld)).toHaveLength(0);
        expect(snap.mdOld).toContain('## history 요약');
      });
    }
    it(`판 ${k + 1} 공개 후: 현재 판도 정상 출력된다 — 보관 있음/구형 DB 모두`, () => {
      const snap = snaps.get(`r${k}:reveal`)!;
      const r = snap.state.round!;
      expect(isRevealed(r)).toBe(true);
      expect(pendingRounds(snap.state)).toEqual([]);
      expect(snap.md).not.toContain('## 공개 전 판');
      expect(sectionTitles(snap.md)).toHaveLength(k + 1);
      expect(sectionTitles(snap.md)[k]).toContain(titleOf(r.caseId));
      expect(snap.md).toContain(`- 사실표 변형: ${r.variantId}`);
      expect(compareHeader(snap.md)).toContain(titleOf(r.caseId));
      // 구형 DB: 공개된 현재 판 하나만 상세
      expect(sectionTitles(snap.mdOld)).toHaveLength(1);
      expect(sectionTitles(snap.mdOld)[0]).toContain(titleOf(r.caseId));
      expect(snap.mdOld).toContain(`- 사실표 변형: ${r.variantId}`);
      expect(snap.mdOld).toContain('보관(archive)이 없는 방의 **공개된 현재 판**');
    });
  }

  it('CLI 표준 출력과 --out 파일에 같은 제한 (판 2 공방 중·판 2 배심표 1장): 판 1은 상세, 판 2는 상세 제외', () => {
    for (const label of ['r1:debate', 'r1:jury-ballot-0']) {
      const snap = snaps.get(label)!;
      const strip = (t: string) => t.split('\n').filter((l) => !l.startsWith('- 생성 시각') && !l.startsWith('- DB:')).join('\n');
      expect(strip(snap.stdout!)).toBe(strip(snap.file!));
      for (const md of [snap.stdout!, snap.file!]) {
        expectNoSecretsOfCurrent(snap, md);
        expect(sectionTitles(md)).toHaveLength(1);
        expect(sectionTitles(md)[0]).toContain(titleOf(snap.state.archive![0]!.round.caseId));
      }
      expect(snap.cliMsg).toContain('원문 공개된 판 1개, 공개 전 판 1개는 상세 제외');
    }
  });

  it('방어: 보관에 공개 전 상태의 판이 섞여 있어도(손상·향후 변경) 상세에 넣지 않는다', () => {
    const ended = structuredClone(snaps.get('ended')!.state);
    const victim = ended.archive![1]!;
    victim.round.stage = 'jury';
    victim.round.reveal = null;
    const md = renderReport({
      room: { roomId: 'r', roomCode: 'TEST', version: 1, createdAt: 1, updatedAt: 2, state: ended, parseError: null },
      generatedAt: 3,
    });
    expect(roundEntries(ended).map((e) => e.round.index)).toEqual([0, 2]);
    for (const x of secretsOf(victim.round.caseId, victim.round.variantId)) expect(md).not.toContain(x);
    expect(md).toContain('## 공개 전 판 — 상세 제외');
    expect(sectionTitles(md)).toHaveLength(2);
  });

  it('isRevealed: 공개 단계이면서 공개 기록이 있어야 참', () => {
    const r = structuredClone(snaps.get('r0:reveal')!.state.round!);
    expect(isRevealed(r)).toBe(true);
    expect(isRevealed({ ...r, reveal: null })).toBe(false);
    expect(isRevealed({ ...r, stage: 'jury' })).toBe(false);
    expect(isRevealed(null)).toBe(false);
  });
});
