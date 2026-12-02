/**
 * 플레이테스트 사실 기록 도구 (관찰자·진행자 전용, 서버 DB 읽기 전용)
 *
 * 사용
 *   npm run playtest:report -- [--db data/devils-edit.sqlite] [--room <방코드>] [--out <파일.md>] [--list]
 *   - --db   : 기본은 DB_PATH 환경 변수, 없으면 저장소의 data/devils-edit.sqlite (서버 기본값과 같음)
 *   - --room : 방 코드(4자리) 또는 방 id. 생략하면 가장 최근에 갱신된 방
 *   - --out  : 마크다운 파일로 저장. 생략하면 표준 출력
 *   - --list : 방 목록만 보여 준다
 *
 * 원칙
 *  - DB를 읽기 전용으로 연다(서버가 켜져 있어도 안전). 열 수 없으면 임시 복사본을 열고 바로 지운다.
 *  - 도구는 기록된 사실(원문·입력 시각·자동 확정·연타·합법 캡처 전체·실제 고른 캡처·배심표)만 보여 준다.
 *    참가자의 의도는 추정하거나 분류하지 않는다. 의도는 사람이 원문 공개 뒤 짧게 물어서 적고,
 *    설명이 없으면 '의도 미확인'으로 적는다.
 *  - **공개 경계**: 상세 보고서(판 목록·판 상세·사람별 비교, 표준 출력·파일 출력 모두)에는 서버가 원문 공개를 확정한 판
 *    (stage 'reveal' + reveal 기록)만 넣는다. 아직 공개 전인 판(브리핑·공방·발췌·배심 중)의 사실표·원문·답변 연결·
 *    봉인·배심표는 어떤 경로로도 출력하지 않고, 공개 정보(사건 제목·현재 단계)만 '상세 제외'로 알린다.
 *    다음 판이 진행 중이어도 이전에 공개된 판은 그대로 출력한다. 보관(archive)이 없는 예전 DB에도 같은 제한을 적용한다.
 *    경고 문구는 이 제한을 대신하지 않는다(덧붙일 뿐).
 *  - 공개된 판의 보고서에도 개별 사과표가 들어 있다(게임 화면에서는 집계만). 다음 판이 남아 있을 때 참가자에게 보여 주지 않는다.
 *  - 끝난 판 전체는 GameState.archive(서버 전용 보관)에서 읽는다. 보관이 없는 예전 DB면 공개된 현재 판과 history 요약만 낸다.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JURY_MS, RETENTION_MS, TURN_COUNT } from '../packages/devils-edit/src/config';
import { hasCase } from '../packages/devils-edit/src/content/index';
import { validStarts } from '../packages/devils-edit/src/engine/rules';
import type {
  Apology,
  ArchivedRound,
  CaseCard,
  GameState,
  Line,
  Player,
  Role,
  RoundStage,
  RoundState,
  SeatId,
  Verdict,
} from '../packages/devils-edit/src/types';
import { caseOfRound, factViews, issueTruth, truthOfRound } from '../packages/devils-edit/src/views/project';

const GAME_ID = 'devils-edit';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DB = resolve(REPO_ROOT, 'data', 'devils-edit.sqlite');
/** 마감 몇 초 이내 제출을 '마감 직전'으로 세는가(사람이 물어볼 단서일 뿐) */
const NEAR_DEADLINE_MS = 3_000;

/* ═════════════════════════ DB 읽기 (읽기 전용) ═════════════════════════ */

export interface RoomRecord {
  roomId: string;
  roomCode: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  /** state_json을 읽지 못했으면 null */
  state: GameState | null;
  parseError: string | null;
}

export interface DbRead {
  rooms: RoomRecord[];
  /** 'readonly' = 원본을 읽기 전용으로 엶, 'copy' = 임시 복사본을 엶 */
  mode: 'readonly' | 'copy';
}

function queryRooms(db: DatabaseSync): RoomRecord[] {
  const rows = db
    .prepare(
      `SELECT room_id, room_code, version, state_json, created_at, updated_at FROM rooms
       WHERE game_id = ? ORDER BY updated_at DESC, rowid DESC`,
    )
    .all(GAME_ID) as Record<string, unknown>[];
  return rows.map((r) => {
    let state: GameState | null = null;
    let parseError: string | null = null;
    try {
      state = JSON.parse(String(r.state_json)) as GameState;
    } catch (e) {
      parseError = (e as Error).message;
    }
    return {
      roomId: String(r.room_id),
      roomCode: String(r.room_code),
      version: Number(r.version),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      state,
      parseError,
    };
  });
}

/**
 * DB를 읽기 전용으로 열어 방 목록을 읽는다. 서버가 쓰는 중이어도 안전하다(WAL 읽기).
 * 읽기 전용 열기가 실패하면(예: -shm을 만들 수 없는 위치) 원본과 -wal을 임시 폴더에 복사해 열고 바로 지운다.
 */
export function readRooms(dbPath: string): DbRead {
  if (!existsSync(dbPath)) {
    throw new Error(`DB 파일이 없어요: ${dbPath}\n서버를 이 저장소에서 실행했는지, --db 경로(또는 DB_PATH)가 맞는지 확인해 주세요.`);
  }
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout = 5000');
      return { rooms: queryRooms(db), mode: 'readonly' };
    } finally {
      db.close();
    }
  } catch (first) {
    const dir = mkdtempSync(join(tmpdir(), 'de-report-'));
    try {
      const copy = join(dir, basename(dbPath));
      copyFileSync(dbPath, copy);
      if (existsSync(`${dbPath}-wal`)) copyFileSync(`${dbPath}-wal`, `${copy}-wal`);
      const db = new DatabaseSync(copy);
      try {
        return { rooms: queryRooms(db), mode: 'copy' };
      } finally {
        db.close();
      }
    } catch (second) {
      throw new Error(
        `DB를 읽지 못했어요: ${dbPath}\n  읽기 전용 열기: ${(first as Error).message}\n  복사본 열기: ${(second as Error).message}`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

/** --room 값(방 코드 또는 방 id)으로 고른다. 생략하면 가장 최근에 갱신된 방 */
export function pickRoom(rooms: RoomRecord[], room?: string | null): RoomRecord | null {
  if (rooms.length === 0) return null;
  if (!room) return rooms[0]!;
  const code = room.replace(/\s+/gu, '').toUpperCase();
  return rooms.find((r) => r.roomCode === code || r.roomId === room) ?? null;
}

/* ═════════════════════════ 표기 보조 ═════════════════════════ */

/** 마크다운 표·본문에 넣을 사용자 입력(닉네임·자유 줄) 이스케이프 */
export function esc(text: string): string {
  return String(text)
    .replace(/\\/gu, '\\\\')
    .replace(/\|/gu, '\\|')
    .replace(/`/gu, '\\`')
    .replace(/\*/gu, '\\*')
    .replace(/_/gu, '\\_')
    .replace(/\[/gu, '\\[')
    .replace(/\]/gu, '\\]')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;');
}

function cpLabel(ch: string): string {
  return `⟨U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟩`;
}

/**
 * 공백을 눈에 보이게: 앞뒤 공백은 전부 표시(보통 공백 = ␣, 그 밖의 공백 = ⟨U+XXXX⟩),
 * 가운데의 보통 공백은 그대로, 가운데의 특수 공백(전각 공백 등)은 ⟨U+XXXX⟩.
 */
export function visibleSpaces(text: string): string {
  const chars = Array.from(text);
  let lead = 0;
  while (lead < chars.length && /\s/u.test(chars[lead]!)) lead++;
  let trail = chars.length;
  while (trail > lead && /\s/u.test(chars[trail - 1]!)) trail--;
  return chars
    .map((ch, i) => {
      if (!/\s/u.test(ch)) return ch;
      const edge = i < lead || i >= trail;
      if (ch === ' ') return edge ? '␣' : ' ';
      return cpLabel(ch);
    })
    .join('');
}

/** 원문 그대로 값(따옴표, JSON 문자열 표기) */
function rawValue(text: string): string {
  return esc(JSON.stringify(text));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 로컬 시각 'YYYY-MM-DD HH:mm:ss (UTC+09:00)' */
export function fmtTime(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} (UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)})`
  );
}

function sec(ms: number): string {
  return (ms / 1000).toFixed(1);
}

function windowLabel(start: number | null | undefined): string {
  return typeof start === 'number' ? `${start}–${start + 2}` : '—';
}

const KIND_LABEL: Record<Line['kind'], string> = {
  question: '선서 질문',
  answer: '선서 답',
  free: '자유',
  silence: '침묵',
};

const VERDICT_LABEL: Record<Verdict, string> = { true: '참', false: '거짓', hold: '보류' };

/* ═════════════════════════ 판 해석 ═════════════════════════ */

interface RoundEntry {
  /** 1부터 보고서 안 순번 */
  no: number;
  match: number;
  round: RoundState;
  closedAt: number | null;
  /** 'archive' = 서버 전용 보관, 'current' = 현재 판(state.round) */
  source: 'archive' | 'current';
}

interface Ctx {
  state: GameState;
  players: Player[];
}

function nickOf(ctx: Ctx, seat: SeatId): string {
  const p = ctx.players.find((x) => x.seatId === seat);
  return p ? p.nickname : `(나간 좌석 ${seat})`;
}

function seatNo(ctx: Ctx, seat: SeatId): number {
  return ctx.players.findIndex((x) => x.seatId === seat) + 1;
}

function roleName(card: CaseCard | null, role: Role): string {
  return card ? `${role}·${card.characters[role]}` : role;
}

function roleWho(ctx: Ctx, card: CaseCard | null, round: RoundState, role: Role): string {
  return `${roleName(card, role)}(${esc(nickOf(ctx, round.roles[role]))})`;
}

function cardOf(round: RoundState): CaseCard | null {
  return hasCase(round.caseId) ? caseOfRound(round) : null;
}

function statusLabel(round: RoundState): string {
  const reason = (r: string | null | undefined): string => {
    switch (r) {
      case 'forfeit':
        return `기권${round.forfeitedBy ? `(배역 ${round.forfeitedBy})` : ''}`;
      case 'absence':
        return '배역 장기 이탈';
      case 'cut-missing':
        return '창 미봉인';
      case 'no-ballots':
        return '유효표 0';
      case 'no-manual-line':
        return '어느 배역이 손으로 확정한 줄 0';
      default:
        return r ?? '사유 없음';
    }
  };
  switch (round.status) {
    case 'ranked':
      return '정상(순위 반영)';
    case 'practice':
      return `연습(순위 제외 — ${reason('no-manual-line')})`;
    case 'incomplete':
      return `미완료(순위 제외 — ${reason(round.incompleteReason)})`;
    default:
      return `진행 중(단계: ${round.stage}${round.unrankedReason ? `, 순위 제외 예정 — ${reason(round.unrankedReason)}` : ''})`;
  }
}

function turnOpenAt(round: RoundState, turn: number): number | null {
  const d = round.debate;
  if (!d) return null;
  return d.startedAt + turn * d.turnMs;
}

/** 줄이 속한 턴이 열린 뒤 제출까지 걸린 시간 표기 */
function submitTiming(round: RoundState, l: Line): string {
  if (l.auto) return '시간 초과(자동 확정)';
  const open = turnOpenAt(round, l.turn);
  if (open === null) return '—';
  const turnMs = round.debate!.turnMs;
  const el = l.at - open;
  return `${sec(el)}초 (마감 ${sec(turnMs - el)}초 전)`;
}

function lineBrief(card: CaseCard | null, l: Line): string {
  const kind = l.kind === 'answer' ? '답' : l.kind === 'question' ? '질문' : l.kind === 'silence' ? '침묵' : '자유';
  return `${l.seq} ${roleName(card, l.speaker)} ${kind} 「${esc(visibleSpaces(l.text))}」${l.auto ? '(자동)' : ''}`;
}

/* ═════════════════════════ 공개 경계 ═════════════════════════ */

/**
 * 서버가 원문 공개를 확정한 판인가: 공개 단계(stage 'reveal')이고, 공개 기록(reveal)이 있고, 판 상태가 확정(live가 아님)됐다.
 * 엔진은 공개 단계에 들어갈 때(enterReveal) 이 셋을 함께 정하고 그 판을 보관하므로, 보관된 판은 모두 여기에 해당한다.
 * 셋 중 하나라도 어긋난(손상된) 판은 안전한 쪽으로 공개 전으로 본다.
 * 이 함수가 거짓인 판의 사실표·원문·답변 연결·봉인·배심표는 보고서에 넣지 않는다.
 */
export function isRevealed(round: RoundState | null | undefined): boolean {
  return (
    !!round &&
    typeof round === 'object' &&
    round.stage === 'reveal' &&
    !!round.reveal &&
    typeof round.reveal === 'object' &&
    round.status !== 'live'
  );
}

/** 보관 항목 가운데 형태가 온전한 것만 (null·round 없는 항목 등 손상 항목은 건너뜀) */
function validArchive(state: GameState): ArchivedRound[] {
  return Array.isArray(state.archive)
    ? state.archive.filter((a): a is ArchivedRound => !!a && typeof a === 'object' && !!a.round && typeof a.round === 'object')
    : [];
}

/** 현재 판이 공개 전이면 그 (경기, 판) — 보관본이 무엇이든 현재 상태를 판정 기준으로 삼는다 */
function currentPendingKey(state: GameState): { match: number; index: number } | null {
  const cur = state.round;
  return cur && state.phase !== 'lobby' && !isRevealed(cur) ? { match: state.match, index: cur.index } : null;
}

/** history 항목 가운데 형태가 온전한 것만 */
function validHistory(state: GameState): GameState['history'] {
  return Array.isArray(state.history) ? state.history.filter((h) => !!h && typeof h === 'object') : [];
}

/** 공개 전이라 상세를 뺀 판: 게임 화면에서 모두에게 공개되는 정보(사건 제목·현재 단계)만 */
export interface PendingRound {
  match: number;
  /** 0부터 */
  index: number;
  caseTitle: string;
  stage: RoundStage;
}

const STAGE_LABEL: Record<RoundStage, string> = {
  briefing: '브리핑',
  debate: '공방',
  cut: '발췌',
  jury: '배심',
  reveal: '공개',
};

/* ═════════════════════════ 판 렌더링 ═════════════════════════ */

function renderRound(ctx: Ctx, e: RoundEntry, out: string[]): void {
  const r = e.round;
  // 이중 방어: 상세 대상 목록(roundEntries)이 이미 걸렀더라도, 공개 확정 전인 판은 여기서도 절대 출력하지 않는다
  if (!isRevealed(r)) throw new Error('공개 전 판은 상세 보고서에 넣지 않는다');
  const card = cardOf(r);
  const d = r.debate;
  const lines = d?.lines ?? [];
  const title = card ? card.title : `(알 수 없는 사건 ${r.caseId})`;
  out.push(`## 판 ${e.no} — ${esc(title)} (경기 ${e.match + 1} · ${r.index + 1}번째 판)`, '');
  if (e.source === 'current') {
    out.push('> 이 판은 보관(archive)이 없는 방의 **공개된 현재 판**입니다(보관 기능 이전에 만든 방). 상태에서 직접 읽었습니다.', '');
  }

  /* 개요 */
  out.push('### 개요', '');
  let truth: Record<string, boolean> | null = null;
  try {
    truth = card ? truthOfRound(card, r) : null;
  } catch {
    truth = null;
  }
  const it = card && truth ? issueTruth(card, truth) : null;
  out.push(`- 판 상태: ${statusLabel(r)}`);
  if (card) {
    out.push(`- 쟁점 A(${esc(card.characters.A)}): ${esc(card.issues.A.text)} → **${it ? (it.A ? '참' : '거짓') : '알 수 없음'}**`);
    out.push(`- 쟁점 B(${esc(card.characters.B)}): ${esc(card.issues.B.text)} → **${it ? (it.B ? '참' : '거짓') : '알 수 없음'}**`);
  }
  out.push(`- 사실표 변형: ${esc(r.variantId)}`);
  out.push(
    `- 역할: ${roleWho(ctx, card, r, 'A')} / ${roleWho(ctx, card, r, 'B')} / 배심원: ${
      r.jurors.length ? r.jurors.map((j) => esc(nickOf(ctx, j))).join(', ') : '없음'
    }`,
  );
  out.push(`- 첫 발언: ${roleWho(ctx, card, r, r.firstSpeaker)}`);
  const acc = r.briefing?.accessibility;
  const accessible = d ? d.accessible : !!(acc && acc.A && acc.B);
  out.push(
    `- 접근성 모드: ${accessible ? '사용(25초/턴)' : '미사용(15초/턴)'}${acc ? ` — 요청 A ${acc.A ? '예' : '아니'}, B ${acc.B ? '예' : '아니'}` : ''}${d ? `, 실제 턴 길이 ${sec(d.turnMs)}초` : ''}`,
  );
  out.push(`- 튜토리얼 판: ${r.briefing?.tutorial ? '예' : '아니'}`);
  out.push(`- 브리핑 시작: ${fmtTime(r.briefing?.startedAt)} · 공방 턴 1 시작: ${fmtTime(d?.startedAt)} · 공개: ${fmtTime(r.reveal?.at ?? e.closedAt)}`);
  const firstYes = lines.find((l) => l.kind === 'answer' && l.text === '응');
  if (firstYes) {
    const q = lines.find((l) => l.seq === firstYes.answersSeq);
    out.push(
      `- 이 판의 첫 ‘응’: ${firstYes.seq}번 줄(${roleName(card, firstYes.speaker)}) → ${q ? `${q.seq}번 줄 질문 「${esc(q.text)}」(${roleName(card, q.speaker)})` : '연결 정보 없음'}` +
        (q ? (q.seq === firstYes.seq - 1 ? ' — 바로 앞 줄의 답' : ' — 바로 앞 줄의 답이 아님') : ''),
    );
  } else {
    out.push('- 이 판의 첫 ‘응’: 없음');
  }
  out.push('');
  if (card && truth) {
    out.push('<details><summary>사실표 전체 (관찰자 전용)</summary>', '');
    for (const f of factViews(card, truth)) {
      out.push(`- ${f.issue ? `[쟁점 ${f.issue}] ` : ''}${esc(f.text)} (${f.value ? '참' : '거짓'})`);
    }
    out.push('', '</details>', '');
  }

  /* 원문 */
  out.push('### 원문', '');
  if (!d) {
    out.push('공방이 시작되지 않았습니다(원문 없음).', '');
  } else {
    out.push(
      '공백 표시: 앞뒤 공백 = ␣, 특수 공백 = ⟨U+XXXX⟩. ‘원문 값’은 저장된 값 그대로(따옴표 포함)입니다. 제출까지 = 그 턴이 열린 뒤 제출 시각.',
      '',
      '| 줄 | 턴 | 화자 | 종류 | 원문(공백 표시) | 원문 값 | 자동 확정 | 답한 질문 줄 | 이 질문에 답한 줄 | 제출까지 |',
      '|---:|---:|---|---|---|---|---|---|---|---|',
    );
    for (const l of lines) {
      const answeredBy = l.kind === 'question' ? lines.find((x) => x.kind === 'answer' && x.answersSeq === l.seq) : undefined;
      out.push(
        `| ${l.seq} | ${l.turn + 1} | ${roleName(card, l.speaker)}(${esc(nickOf(ctx, r.roles[l.speaker]))}) | ${KIND_LABEL[l.kind]} | ${esc(
          visibleSpaces(l.text),
        )} | ${rawValue(l.text)} | ${l.auto ? '예' : '아니'} | ${typeof l.answersSeq === 'number' ? `${l.answersSeq}번` : '—'} | ${
          l.kind === 'question' ? (answeredBy ? `${answeredBy.seq}번` : '답 없음') : '—'
        } | ${submitTiming(r, l)} |`,
      );
    }
    out.push('');

    /* 턴 요약 */
    out.push('### 턴 요약', '');
    out.push('| 턴 | 발언 | 줄 | 제출 방식 | 연타 | 제출까지(초) | 마감까지 남은(초) |', '|---:|---|---|---|---|---:|---:|');
    for (const t of d.turns) {
      const open = d.startedAt + t.turn * d.turnMs;
      const el = t.at - open;
      out.push(
        `| ${t.turn + 1} | ${roleName(card, t.speaker)} | ${t.seqs.join('·')} | ${t.auto ? '시간 초과(자동 확정)' : '수동 제출'} | ${t.burst ? '예' : '—'} | ${
          t.auto ? '—' : sec(el)
        } | ${t.auto ? '0.0' : sec(d.turnMs - el)} |`,
      );
    }
    if (d.turns.length < TURN_COUNT) out.push(`| … | | | 아직 ${TURN_COUNT - d.turns.length}턴 남음 | | | |`);
    out.push('');
    const tMs = d.turnMs;
    const edges = [0, 5_000, 10_000, tMs - NEAR_DEADLINE_MS, tMs];
    const bucketLabel = (i: number) =>
      i === 3 ? `마감 ${NEAR_DEADLINE_MS / 1000}초 이내` : `${edges[i]! / 1000}–${edges[i + 1]! / 1000}초`;
    out.push(
      `| 배역 | 수동 제출 턴 | 시간 초과(자동) 턴 | 연타 사용 턴 | 선서 질문 수 | 남은 연타 토큰 | 손으로 확정한 줄 | 제출 시각 분포(${[0, 1, 2, 3]
        .map(bucketLabel)
        .join(' / ')}) | 마감 ${NEAR_DEADLINE_MS / 1000}초 이내 제출 |`,
      '|---|---:|---:|---|---:|---:|---:|---|---:|',
    );
    for (const role of ['A', 'B'] as const) {
      const mine = d.turns.filter((t) => t.speaker === role);
      const manual = mine.filter((t) => !t.auto);
      const bursts = mine.filter((t) => t.burst).map((t) => `턴 ${t.turn + 1}(줄 ${t.seqs.join('·')})`);
      const counts = [0, 0, 0, 0];
      for (const t of manual) {
        const el = t.at - (d.startedAt + t.turn * d.turnMs);
        let b = 0;
        while (b < 3 && el >= edges[b + 1]!) b++;
        counts[b]!++;
      }
      out.push(
        `| ${roleWho(ctx, card, r, role)} | ${manual.length} | ${mine.length - manual.length} | ${bursts.length ? bursts.join(', ') : '없음'} | ${
          d.questionsAsked[role]
        } | ${d.tokens[role]} | ${d.manualLines[role]} | ${counts.join(' / ')} | ${counts[3]} |`,
      );
    }
    out.push(
      '',
      `> 마감 ${NEAR_DEADLINE_MS / 1000}초 이내 제출·시간 초과 수는 “시간에 쫓겼는지, 일부러 기다렸는지”를 **물어볼 단서**일 뿐입니다. 숫자만으로 판단하지 마세요.`,
      '',
    );
  }

  /* 캡처 */
  out.push('### 캡처(발췌)', '');
  if (!d) {
    out.push('원문이 없어 합법 창이 없습니다.', '');
  } else {
    const starts = validStarts(lines);
    const sealed = r.cut?.sealed ?? { A: null, B: null };
    out.push(
      `합법 창 **${starts.length}개** — 같은 원문이므로 두 배역이 고를 수 있던 창은 같습니다(연속 3줄, 두 사람의 말 포함). “창 안 답의 질문 줄”은 그 창에 든 선서 답이 실제로 답한 질문 줄이 창 안에 있는지(사실)만 적습니다.`,
      '',
      '| 창(줄) | 3줄 요약 | 창 안 답의 질문 줄 | A가 고름 | B가 고름 |',
      '|---|---|---|:---:|:---:|',
    );
    for (const s of starts) {
      const w = lines.filter((l) => l.seq >= s && l.seq <= s + 2);
      const links = w
        .filter((l) => l.kind === 'answer' && typeof l.answersSeq === 'number')
        .map((l) => `${l.seq}→${l.answersSeq}(${l.answersSeq! >= s && l.answersSeq! <= s + 2 ? '창 안' : '창 밖'})`);
      out.push(
        `| ${windowLabel(s)} | ${w.map((l) => lineBrief(card, l)).join(' / ')} | ${links.length ? links.join(', ') : '—'} | ${
          sealed.A === s ? '✔' : ''
        } | ${sealed.B === s ? '✔' : ''} |`,
      );
    }
    out.push('');
    for (const role of ['A', 'B'] as const) {
      const s = sealed[role];
      out.push(
        `- ${roleWho(ctx, card, r, role)}가 고른 창: ${
          typeof s === 'number' ? `**${windowLabel(s)}번 줄** (고를 수 있던 다른 합법 창 ${Math.max(0, starts.length - 1)}개)` : '봉인 안 함'
        }`,
      );
    }
    if (typeof sealed.A === 'number' && typeof sealed.B === 'number') {
      const a = [sealed.A, sealed.A + 1, sealed.A + 2];
      const overlap = a.filter((x) => x >= sealed.B! && x <= sealed.B! + 2);
      out.push(`- 두 창 겹침 줄: ${overlap.length ? overlap.join(', ') : '없음'}${sealed.A === sealed.B ? ' (같은 창)' : ''}`);
    }
    if (r.jury) {
      const left = r.jury.leftCut;
      const right: Role = left === 'A' ? 'B' : 'A';
      out.push(`- 배심원 화면 배치: ㉠ = ${roleName(card, left)}의 창(${windowLabel(sealed[left])}), ㉡ = ${roleName(card, right)}의 창(${windowLabel(sealed[right])})`);
    } else {
      out.push('- 배심원 화면 배치: 배심 단계 없음');
    }
    out.push('');
  }

  /* 배심 */
  out.push('### 배심 (관찰자 전용)', '');
  out.push(
    '> ⚠ 개별 사과표는 게임 화면에서 집계로만 공개됩니다. 이 표를 플레이 중이거나 다음 판이 남아 있을 때 참가자에게 보여 주지 마세요.',
    '',
  );
  if (!r.jury) {
    out.push('배심 단계가 열리지 않았습니다.', '');
  } else {
    const ballots = r.jury.ballots ?? {};
    const first = r.reveal?.apologyFirst ?? {};
    const revised = r.reveal?.apologyRevised ?? {};
    const apology = (a: Apology | undefined): string =>
      a === undefined ? '—' : a === 'both' ? '둘 다' : a === 'hold' ? '보류' : roleName(card, a);
    const hit = (v: Verdict, t: boolean | undefined): string =>
      t === undefined ? '?' : v === 'hold' ? '보류(0점)' : (v === 'true') === t ? '맞음' : '틀림';
    out.push(
      '| 배심원 | 쟁점 A 판정 | A 정답 여부 | 쟁점 B 판정 | B 정답 여부 | 1차 사과표 | 변경 후 사과표 | 사과표 바뀜 | 투표까지(초) | 배심원 점수 |',
      '|---|---|---|---|---|---|---|---|---:|---:|',
    );
    const seats = [...r.jurors, ...Object.keys(ballots).filter((k) => !r.jurors.includes(k))];
    for (const j of seats) {
      const b = ballots[j];
      if (!b) {
        out.push(`| ${esc(nickOf(ctx, j))} | 미투표 | — | — | — | — | — | — | — | — |`);
        continue;
      }
      const f = first[j];
      const v = revised[j];
      const score = r.reveal?.score?.jurors?.[j];
      out.push(
        `| ${esc(nickOf(ctx, j))} | ${VERDICT_LABEL[b.issueA]} | ${hit(b.issueA, it?.A)} | ${VERDICT_LABEL[b.issueB]} | ${hit(b.issueB, it?.B)} | ${apology(
          f ?? b.apology,
        )} | ${apology(v ?? f ?? b.apology)} | ${f !== undefined && v !== undefined && f !== v ? '예' : '아니'} | ${sec(b.at - r.jury.startedAt)}${
          b.at >= r.jury.startedAt + JURY_MS ? ' (유예 중)' : ''
        } | ${typeof score === 'number' ? score : '—'} |`,
      );
    }
    out.push('');
    const sc = r.reveal?.score;
    out.push(
      `- 판 점수: ${sc ? `${roleName(card, 'A')} ${sc.roles.A.toFixed(2)} / ${roleName(card, 'B')} ${sc.roles.B.toFixed(2)} (유효표 ${sc.validBallots})` : '없음'} · ${
        r.status === 'ranked' ? '순위 점수 반영' : r.status === 'live' ? '아직 공개 전' : '순위 점수 제외'
      }`,
      '',
    );
  }

  /* 사람 관찰 칸 */
  renderObservationBlanks(ctx, e, card, out);
}

function renderObservationBlanks(ctx: Ctx, e: RoundEntry, card: CaseCard | null, out: string[]): void {
  const r = e.round;
  const d = r.debate;
  out.push('### 사람 관찰 (진행자가 원문 공개 뒤 짧게 묻고 채움)', '');
  out.push(
    '> 이 도구는 사실만 보여 줍니다. 최종 캡처의 겹침만으로 선택 의도를 단정하지 마세요. 다른 합법 캡처가 실제로 있었는지는 위 ‘캡처’ 표로 확인하고, 선택 이유는 원문 공개 뒤 짧게 물어 참가자의 말 그대로 적습니다. **참가자 설명이 없으면 ‘의도 미확인’으로 기록합니다.** 전략을 제안하거나 특정 선택을 정답처럼 말하지 않습니다.',
    '',
  );
  if (d) {
    for (const role of ['A', 'B'] as const) {
      const mine = d.turns.filter((t) => t.speaker === role);
      const bursts = mine.filter((t) => t.burst).map((t) => `턴 ${t.turn + 1}`);
      const autos = mine.filter((t) => t.auto).map((t) => `턴 ${t.turn + 1}`);
      const near = mine.filter((t) => !t.auto && d.startedAt + (t.turn + 1) * d.turnMs - t.at <= NEAR_DEADLINE_MS).map((t) => `턴 ${t.turn + 1}`);
      out.push(
        `- 물어볼 단서(사실) — ${roleWho(ctx, card, r, role)}: 고른 창 ${windowLabel(r.cut?.sealed[role])}, 연타 ${bursts.length ? bursts.join('·') : '없음'}, 시간 초과 ${
          autos.length ? autos.join('·') : '없음'
        }, 마감 ${NEAR_DEADLINE_MS / 1000}초 이내 제출 ${near.length ? near.join('·') : '없음'}`,
      );
    }
    out.push('');
  }
  const A = roleWho(ctx, card, r, 'A');
  const B = roleWho(ctx, card, r, 'B');
  out.push(`| 항목 | ${A} | ${B} |`, '|---|---|---|');
  const rows = [
    '고려한 다른 캡처 후보(줄 번호)',
    '최종 선택 이유(참가자 말 그대로)',
    '포기한 대안(해명·맞폭로)과 포기한 이유',
    '연타를 쓴 의도(덫·방어·기타) 또는 안 쓴 이유',
    '15초(접근성 25초) 체감: 입력을 놓쳤나 / 일부러 기다렸나',
  ];
  if (r.briefing?.tutorial) rows.unshift('튜토리얼 뒤 첫 ‘응’이 어느 질문의 답인지 맞혔나');
  for (const row of rows) out.push(`| ${row} |  |  |`);
  out.push('');
  if (r.jurors.length) {
    out.push(`| 항목 | ${r.jurors.map((j) => `배심원 ${esc(nickOf(ctx, j))}`).join(' | ')} |`, `|---|${r.jurors.map(() => '---').join('|')}|`);
    const jrows = [
      '공방 대기(3분) 체감',
      '원문 공개 후 질문·답 연결을 이해했나',
      '자신의 오해(있었다면)를 알아챘나',
      '사과표를 바꾼 이유(바꾼 경우)',
    ];
    if (r.briefing?.tutorial) jrows.unshift('튜토리얼 뒤 첫 ‘응’이 어느 질문의 답인지 맞혔나');
    for (const row of jrows) out.push(`| ${row} | ${r.jurors.map(() => ' ').join(' | ')} |`);
    out.push('');
  }
}

/* ═════════════════════════ 사람별 비교 ═════════════════════════ */

function renderPersonCompare(ctx: Ctx, entries: RoundEntry[], out: string[]): void {
  out.push('## 사람별 비교 — 같은 사람이 배역을 맡은 판', '');
  out.push(
    '사람 × 판. 배역 칸 = 배역·고른 창·그 판의 합법 창 수. 같은 사람이 배역을 맡은 첫 번째·두 번째 판에서 어떤 캡처 후보를 고려했고 최종적으로 무엇을 골랐는지는 아래 빈칸에 **참가자의 설명으로** 적습니다(설명이 없으면 ‘의도 미확인’).',
    '',
  );
  out.push(`| 사람 | ${entries.map((e) => `판 ${e.no}(${esc(cardOf(e.round)?.title ?? e.round.caseId)})`).join(' | ')} |`);
  out.push(`|---|${entries.map(() => '---').join('|')}|`);
  const people = ctx.players;
  const cell = (e: RoundEntry, seat: SeatId): string => {
    const r = e.round;
    const card = cardOf(r);
    const role: Role | null = r.roles.A === seat ? 'A' : r.roles.B === seat ? 'B' : null;
    if (!role) return r.jurors.includes(seat) ? '배심원' : '—';
    const n = r.debate ? validStarts(r.debate.lines).length : 0;
    return `${roleName(card, role)} · 고른 창 ${windowLabel(r.cut?.sealed[role])} · 합법 창 ${n}개`;
  };
  for (const p of people) out.push(`| ${esc(p.nickname)} | ${entries.map((e) => cell(e, p.seatId)).join(' | ')} |`);
  out.push('');
  for (const p of people) {
    const roleRounds = entries.filter((e) => e.round.roles.A === p.seatId || e.round.roles.B === p.seatId);
    if (roleRounds.length === 0) continue;
    out.push(`### ${esc(p.nickname)}`, '');
    out.push(`| | ${roleRounds.map((_, i) => `배역 ${i + 1}회차`).join(' | ')} |`, `|---|${roleRounds.map(() => '---').join('|')}|`);
    const facts: [string, (e: RoundEntry) => string][] = [
      ['판·사건·배역', (e) => `판 ${e.no} · ${esc(cardOf(e.round)?.title ?? e.round.caseId)} · ${roleName(cardOf(e.round), e.round.roles.A === p.seatId ? 'A' : 'B')}`],
      ['고른 창', (e) => windowLabel(e.round.cut?.sealed[e.round.roles.A === p.seatId ? 'A' : 'B'])],
      [
        '합법 창 수(다른 선택지)',
        (e) => {
          const n = e.round.debate ? validStarts(e.round.debate.lines).length : 0;
          return `${n}개(다른 창 ${Math.max(0, n - 1)}개)`;
        },
      ],
      [
        '연타 사용 턴',
        (e) => {
          const role = e.round.roles.A === p.seatId ? 'A' : 'B';
          const b = (e.round.debate?.turns ?? []).filter((t) => t.speaker === role && t.burst).map((t) => `턴 ${t.turn + 1}`);
          return b.length ? b.join('·') : '없음';
        },
      ],
      [
        '시간 초과 턴 수',
        (e) => {
          const role = e.round.roles.A === p.seatId ? 'A' : 'B';
          return String((e.round.debate?.turns ?? []).filter((t) => t.speaker === role && t.auto).length);
        },
      ],
    ];
    for (const [label, f] of facts) out.push(`| ${label} | ${roleRounds.map(f).join(' | ')} |`);
    for (const label of ['고려한 캡처 후보(참가자 설명)', '최종 선택 이유(참가자 설명)', '이전 배역 판과 달라진 점(참가자 설명)']) {
      out.push(`| ${label} | ${roleRounds.map((_, i) => (i === 0 && label.startsWith('이전') ? '—' : ' ')).join(' | ')} |`);
    }
    out.push('');
  }
}

/** history 요약 표(보관이 없는 판용) */
function renderHistory(ctx: Ctx, history: GameState['history'], out: string[]): void {
  out.push('## history 요약 (현재 경기)', '');
  out.push('| 판 | 사건 | A | B | 상태 | 점수 A / B | 순위 반영 |', '|---:|---|---|---|---|---|---|');
  for (const h of history) {
    out.push(
      `| ${h.index + 1} | ${esc(h.caseTitle)} | ${esc(nickOf(ctx, h.roles.A))} | ${esc(nickOf(ctx, h.roles.B))} | ${h.status}${
        h.incompleteReason ? `(${h.incompleteReason})` : ''
      } | ${h.score ? `${h.score.roles.A.toFixed(2)} / ${h.score.roles.B.toFixed(2)}` : '—'} | ${h.ranked ? '예' : '아니'} |`,
    );
  }
  if (history.length === 0) out.push('| — | 기록 없음 | | | | | |');
  out.push('');
}

/* ═════════════════════════ 보고서 ═════════════════════════ */

export interface ReportInput {
  room: RoomRecord;
  dbPath?: string;
  /** 보고서 생성 시각(기본: 지금) */
  generatedAt?: number;
}

/**
 * 상세 보고서에 넣을 판: 보관된 판 + 현재 판(보관에 없을 때)을 시간 순서로 — **공개 확정된 판만**.
 * 판 목록·판 상세·사람별 비교·CLI 안내가 모두 이 목록 하나를 쓴다.
 */
export function roundEntries(state: GameState): RoundEntry[] {
  const out: RoundEntry[] = [];
  const archive = validArchive(state);
  const pendingKey = currentPendingKey(state);
  for (const a of archive) {
    if (!isRevealed(a.round)) continue;
    // 손상 방어: 현재 상태가 공개 전이라고 말하는 (경기, 판)이면 보관본이 공개본이어도 상세에서 뺀다
    if (pendingKey && a.match === pendingKey.match && a.round.index === pendingKey.index) continue;
    out.push({ no: 0, match: a.match, round: a.round, closedAt: a.closedAt, source: 'archive' });
  }
  const cur = state.round;
  if (cur && state.phase !== 'lobby' && isRevealed(cur)) {
    const dup = archive.some((a) => a.match === state.match && a.round.index === cur.index);
    if (!dup) out.push({ no: 0, match: state.match, round: cur, closedAt: cur.reveal?.at ?? null, source: 'current' });
  }
  out.forEach((e, i) => (e.no = i + 1));
  return out;
}

/** 공개 전이라 상세를 뺀 판(공개 정보만). 보통은 진행 중인 현재 판 하나 */
export function pendingRounds(state: GameState): PendingRound[] {
  const out: PendingRound[] = [];
  const title = (r: RoundState): string => (hasCase(r.caseId) ? caseOfRound(r).title : String(r.caseId));
  const pendingKey = currentPendingKey(state);
  for (const a of validArchive(state)) {
    if (isRevealed(a.round)) continue;
    if (pendingKey && a.match === pendingKey.match && a.round.index === pendingKey.index) continue; // 현재 판으로 한 번만
    out.push({ match: a.match, index: a.round.index, caseTitle: title(a.round), stage: a.round.stage });
  }
  if (pendingKey) out.push({ match: pendingKey.match, index: pendingKey.index, caseTitle: title(state.round!), stage: state.round!.stage });
  return out;
}

function renderPending(pending: PendingRound[], out: string[]): void {
  if (pending.length === 0) return;
  out.push('## 공개 전 판 — 상세 제외', '');
  out.push(
    '서버가 아직 원문 공개를 확정하지 않은 판입니다. 이 판의 사실표·원문·답변 연결·봉인·배심표는 보고서에 넣지 않습니다(관찰자용 보고서라도 마찬가지). 원문 공개 뒤 보고서를 다시 만들면 상세가 나옵니다.',
    '',
    '| 경기 | 판 | 사건 | 현재 단계 |',
    '|---:|---:|---|---|',
  );
  for (const p of pending) out.push(`| ${p.match + 1} | ${p.index + 1}번째 | ${esc(p.caseTitle)} | ${STAGE_LABEL[p.stage] ?? esc(String(p.stage))} |`);
  out.push('');
}

export function renderReport(input: ReportInput): string {
  const { room } = input;
  const out: string[] = [];
  out.push(`# 《악마의 편집》 플레이테스트 사실 기록 — 방 ${esc(room.roomCode)}`, '');
  out.push(
    '> ⚠ **관찰자·진행자 전용.** 이 보고서에는 사실표·답변 연결·개별 배심표와 사과표가 들어 있습니다. 플레이 중이거나 다음 판이 남아 있을 때 참가자에게 보여 주지 마세요.',
    '>',
    '> 이 도구는 서버에 기록된 사실(원문·입력 시각·자동 확정·연타·고를 수 있던 모든 합법 캡처·실제 고른 캡처·배심표)만 보여 줍니다. 참가자의 의도는 추정하지 않습니다. 의도는 원문 공개 뒤 짧게 물어 사람이 적고, **설명이 없으면 ‘의도 미확인’으로 기록**합니다.',
    '',
  );
  const generatedAt = input.generatedAt ?? Date.now();
  out.push(`- 생성 시각: ${fmtTime(generatedAt)}`);
  if (input.dbPath) out.push(`- DB: ${esc(input.dbPath)}`);
  out.push(`- 방 코드: ${esc(room.roomCode)} · 방 id: ${esc(room.roomId)} · 상태 버전: ${room.version}`);
  out.push(`- 방 만든 시각: ${fmtTime(room.createdAt)} · 마지막 갱신: ${fmtTime(room.updatedAt)}`);
  out.push(
    `- 서버는 마지막 활동 후 ${RETENTION_MS / 3_600_000}시간이 지나면 방을 지웁니다(삭제 예정: ${fmtTime(
      room.updatedAt + RETENTION_MS,
    )} 이후). 플레이 직후 보고서를 만들어 두세요.`,
  );
  const state = room.state;
  if (!state) {
    out.push('', `상태(state_json)를 읽지 못했습니다: ${esc(room.parseError ?? '알 수 없는 오류')}`, '');
    return out.join('\n') + '\n';
  }
  const ctx: Ctx = { state, players: Array.isArray(state.players) ? state.players : [] };
  const phase = state.phase === 'lobby' ? '로비(시작 전)' : state.phase === 'round' ? '판 진행 중' : '종료(ended)';
  out.push(`- 현재 단계: ${phase} · 경기 ${state.match + 1}(재경기 ${state.match}회) · 설정 판 수 ${state.settings?.rounds ?? '—'}`);
  out.push('');

  /* 참가자 */
  out.push('## 참가자', '');
  out.push('| 좌석 | 닉네임 | 좌석 id | 방장 | 입장 시각 | 접속 | 현재 경기 순위 점수 합계 |', '|---:|---|---|---|---|---|---:|');
  for (const p of ctx.players) {
    const total = state.totals?.[p.seatId];
    out.push(
      `| ${seatNo(ctx, p.seatId)} | ${esc(p.nickname)} | ${esc(p.seatId)} | ${p.seatId === state.hostSeatId ? '예' : ''} | ${fmtTime(p.joinedAt)} | ${
        p.connected ? '접속 중' : `끊김(${fmtTime(p.disconnectedAt)})`
      } | ${typeof total === 'number' ? total.toFixed(2) : '0.00'} |`,
    );
  }
  out.push('');

  const hasArchive = Array.isArray(state.archive);
  const entries = roundEntries(state);
  const archived = validArchive(state);
  const history = validHistory(state);
  const missing = history.filter((h) => !archived.some((a) => a.match === state.match && a.round.index === h.index));
  if (!hasArchive) {
    out.push(
      '> ℹ 이 방의 상태에는 끝난 판 보관(archive)이 없습니다(보관 기능 이전에 만든 방). 지난 판의 원문·캡처·배심표는 남아 있지 않으므로, **공개된 현재 판과 history 요약만** 출력합니다(현재 판이 공개 전이면 상세 없음).',
      '',
    );
    renderHistory(ctx, history, out);
  } else if (missing.length > 0) {
    out.push(
      `> ℹ 현재 경기의 history에는 있지만 보관(archive)에 없는 판이 ${missing.length}개 있습니다(보관 기능 이전에 끝난 판). 그 판은 아래 요약만 남아 있습니다.`,
      '',
    );
    renderHistory(ctx, missing, out);
  }

  /* 공개 전 판(상세 제외) */
  renderPending(pendingRounds(state), out);

  /* 판 목록 — 공개 확정된 판만 */
  out.push('## 판 목록 (원문 공개된 판)', '');
  if (entries.length === 0) {
    out.push(state.phase === 'lobby' ? '아직 시작한 판이 없습니다(로비).' : '아직 원문이 공개된 판이 없습니다.', '');
    out.push('---', '', '이 보고서는 사람 관찰을 대신하지 않습니다. 소규모 플레이 기록만으로 게임 균형이 입증되었다고 판단하지 않습니다.', '');
    return out.join('\n') + '\n';
  }
  out.push('| 판 | 경기 | 사건 | A | B | 배심원 | 첫 발언 | 접근성 | 상태 | 점수 A / B | 출처 |', '|---:|---:|---|---|---|---|---|---|---|---|---|');
  for (const e of entries) {
    const r = e.round;
    const card = cardOf(r);
    const sc = r.reveal?.score;
    out.push(
      `| ${e.no} | ${e.match + 1} | ${esc(card?.title ?? r.caseId)} | ${roleWho(ctx, card, r, 'A')} | ${roleWho(ctx, card, r, 'B')} | ${
        r.jurors.map((j) => esc(nickOf(ctx, j))).join(', ') || '—'
      } | ${r.firstSpeaker} | ${r.debate?.accessible ? '사용' : '미사용'} | ${statusLabel(r)} | ${sc ? `${sc.roles.A.toFixed(2)} / ${sc.roles.B.toFixed(2)}` : '—'} | ${
        e.source === 'archive' ? '보관' : '현재 판'
      } |`,
    );
  }
  out.push('');

  for (const e of entries) renderRound(ctx, e, out);
  renderPersonCompare(ctx, entries, out);

  out.push('---', '', '이 보고서는 사람 관찰을 대신하지 않습니다. 소규모 플레이 기록만으로 게임 균형이 입증되었다고 판단하지 않습니다.', '');
  return out.join('\n') + '\n';
}

/* ═════════════════════════ CLI ═════════════════════════ */

const USAGE = `사용: npm run playtest:report -- [--db <DB 경로>] [--room <방 코드>] [--out <파일.md>] [--list]
  --db    기본: DB_PATH 환경 변수 또는 ${DEFAULT_DB}
  --room  방 코드(4자리) 또는 방 id. 생략하면 가장 최근에 갱신된 방
  --out   마크다운 파일로 저장(생략하면 화면에 출력)
  --list  방 목록만 출력`;

interface CliArgs {
  db: string;
  room: string | null;
  out: string | null;
  list: boolean;
  help: boolean;
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): CliArgs {
  const a: CliArgs = {
    db: env.DB_PATH?.trim() ? resolve(env.DB_PATH.trim()) : DEFAULT_DB,
    room: null,
    out: null,
    list: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${k} 뒤에 값이 필요해요.\n${USAGE}`);
      return v;
    };
    if (k === '--db') a.db = resolve(val());
    else if (k === '--room') a.room = val();
    else if (k === '--out') a.out = resolve(val());
    else if (k === '--list') a.list = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`알 수 없는 인자: ${k}\n${USAGE}`);
  }
  return a;
}

export function main(argv: string[]): number {
  let args: CliArgs;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  let read: DbRead;
  try {
    read = readRooms(args.db);
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  if (args.list) {
    if (read.rooms.length === 0) console.log('방이 없어요.');
    for (const r of read.rooms) {
      const s = r.state;
      const nicks = s?.players?.map((p) => p.nickname).join(', ') ?? '(상태 읽기 실패)';
      const arc = Array.isArray(s?.archive) ? `${s!.archive!.length}판 보관` : '보관 없음';
      console.log(`${r.roomCode}  ${fmtTime(r.updatedAt)}  ${s?.phase ?? '?'}  ${arc}  [${nicks}]`);
    }
    return 0;
  }
  const room = pickRoom(read.rooms, args.room);
  if (!room) {
    console.error(
      read.rooms.length === 0
        ? `DB에 방이 없어요: ${args.db}`
        : `방을 찾지 못했어요: ${args.room}. --list로 방 목록을 확인해 주세요(보관 기한이 지나 지워졌을 수도 있어요).`,
    );
    return 1;
  }
  const md = renderReport({ room, dbPath: args.db });
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, md, 'utf8');
    const n = room.state ? roundEntries(room.state).length : 0;
    const m = room.state ? pendingRounds(room.state).length : 0;
    console.log(
      `보고서를 썼어요: ${args.out} (방 ${room.roomCode}, 원문 공개된 판 ${n}개${m ? `, 공개 전 판 ${m}개는 상세 제외` : ''}, DB ${
        read.mode === 'readonly' ? '읽기 전용' : '임시 복사본'
      }으로 읽음)`,
    );
    console.log('⚠ 관찰자 전용 — 공개된 판의 사실표·개별 사과표가 들어 있으니 다음 판이 남아 있을 때 참가자에게 보여 주지 마세요.');
  } else {
    process.stdout.write(md);
  }
  return 0;
}

const isDirect = (() => {
  try {
    return !!process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
  } catch {
    return false;
  }
})();
if (isDirect) process.exitCode = main(process.argv.slice(2));
