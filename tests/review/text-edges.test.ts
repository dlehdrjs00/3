/**
 * 적대 검토 — 자유 줄 앞뒤 공백 계약 수정(커밋 169fc95)의 반례 탐색
 *
 * 브리프: "자유 줄은 NFC 정규화·사용자 인식 글자 기준 공백과 부호 포함 15자."
 * 수정 후 계약(SPEC 3.2): NFC 정규화한 입력을 앞뒤 공백·부호까지 포함해 세고, 허용되면 앞뒤 공백 포함 그대로 저장·표시.
 * 공백만 있는 입력·줄바꿈·금지 제어문자·비정상 결합은 계속 거절. 닉네임·고정 질문은 기존대로 앞뒤 공백을 잘라 낸 뒤 센다.
 *
 * 구현자의 테스트와 독립적으로 다음을 본다.
 *  1. 클라이언트-서버 일치 퍼징: 고정 시드 난수 문자열 수천 개를
 *     (a) 클라이언트 evaluateDraft(서버가 보낸 ComposerConstraints 위에서)
 *     (b) 서버 엔진 applyCommand('submitTurn') — JSON 왕복을 거친 payload, 원문과 클라이언트가 보낼 문자열 둘 다
 *     (c) checkFreeLine
 *     에 넣고 길이·통과 여부·오류 종류·확정 원문이 모두 같은지. 불일치 0이어야 한다.
 *  2. 경계 표: 정확히 15자(공백 포함)·16자·앞만/뒤만 공백·공백만·탭·줄바꿈·제로폭·NFD·전각 공백·이모지 ZWJ.
 *  3. 다른 입력 정책 불변: 닉네임(클라이언트 checkText 기본 ↔ 서버 normalizeNickname), 고정 질문 24개, 콘텐츠 검사의 앞뒤 공백 오류.
 *  4. 저장·전송·표시: 엔진 Line.text, 배역·배심원(두 장)·공개 뷰, exportFor의 cuts·full, sim 봇 문구.
 *  5. 남용 가능성 기록(제품 코드는 고치지 않는다 — 결과는 검토 보고의 note).
 *
 * 소스의 유니코드 이스케이프는 모두 중괄호 형식(\u{...})만 쓴다.
 */
import { describe, expect, it } from 'vitest';
import { FREE_LINE_MAX, QUESTION_MAX } from '../../packages/devils-edit/src/config';
import { CASES } from '../../packages/devils-edit/src/content/index';
import { validateCase, validateCases } from '../../packages/devils-edit/src/content/validate';
import { applyCommand, seatOfRole } from '../../packages/devils-edit/src/engine/index';
import { checkFreeLine, checkText, graphemeLength, TEXT_ERROR_MESSAGES } from '../../packages/devils-edit/src/text';
import type {
  CaseCard,
  ExportData,
  GameState,
  GameView,
  JurorJuryView,
  RoleCutView,
  RoleDebateView,
  RoleJuryView,
  SeatId,
} from '../../packages/devils-edit/src/types';
import { exportFor } from '../../packages/devils-edit/src/views/index';
import { emptyDraft, evaluateDraft, type Draft } from '../../apps/client/src/lib/composer';
import { NICKNAME_MAX_GRAPHEMES } from '../../packages/room-core/src/contract';
import { normalizeNickname } from '../../packages/room-core/src/nickname';
import { FREE_ALL, FREE_DENIALS, FREE_TAUNTS } from '../../sim/bots';
import { T0, okCmd, play, seat, startGame, submit, timeoutRest, toDebate, turnOpen, view } from '../acceptance/helpers/engine';

/* ───────────── 공용 ───────────── */

const NICKS = ['민지', '준호', '배심원'];
const OPTS = { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } };

const S15 = '설거지만 했어. 지갑은 아냐'; // 15자
const B13 = '설거지만 했어. 지갑은?'; // 13자
const FAMILY = '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}';
const nfd = (s: string) => s.normalize('NFD');
const J = (s: unknown) => JSON.stringify(s);

/** 첫가끝 자모열(초성+중성(+종성) 코드 포인트) */
function jamoOf(s: string): string {
  return Array.from(s)
    .map((ch) => {
      const c = ch.codePointAt(0)!;
      if (c < 0xac00 || c > 0xd7a3) return ch;
      const i = c - 0xac00;
      return String.fromCodePoint(0x1100 + Math.floor(i / 588), 0x1161 + Math.floor((i % 588) / 28)) + (i % 28 ? String.fromCodePoint(0x11a7 + (i % 28)) : '');
    })
    .join('');
}

/** 고정 시드 난수 (mulberry32) */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A의 턴 2 (A 대기열 0, 질문 1회 했음 → 첫 줄 자유 줄 가능, 연타 토큰 남음) */
function aFreeTurn(): GameState {
  let s = toDebate(startGame(NICKS, OPTS, 'text-edges'), T0 + 1_000);
  s = play(s, [{ kind: 'question', questionId: 'wd-q1' }]);
  s = play(s, [{ kind: 'answer' }]);
  expect(s.round!.debate!.turnIndex).toBe(2);
  return s;
}

type Side = { ok: true; text: string; length?: number } | { ok: false; code: string; length?: number };

/* ───────────── 1. 클라이언트-서버 일치 퍼징 ───────────── */

describe('1 · 클라이언트-서버 일치 퍼징 (고정 시드)', () => {
  const base = aFreeTurn();
  const baseJson = JSON.stringify(base);
  const A = seatOfRole(base, 'A');
  const at = turnOpen(base) + 10;
  const av = view(base, A);
  const dv = av.round!.debate as RoleDebateView;
  const ctx = { c: dv.composer, myQuestions: av.round!.secret!.myQuestions, myQueue: dv.myQueue };

  /** 서버 판정: 실제 전송처럼 payload를 JSON 왕복한 뒤 엔진 submitTurn */
  function server(lines: { kind: 'free'; text: string }[]): Side {
    const payload = JSON.parse(JSON.stringify({ turnIndex: 2, lines }));
    const r = applyCommand(base, A, 'submitTurn', payload, at);
    if (!r.ok) return { ok: false, code: r.code };
    return { ok: true, text: r.state.round!.debate!.lines.at(-1)!.text };
  }

  /** 클라이언트 판정: 서버가 보낸 제약 위에서 evaluateDraft (burst면 둘째 줄이 검사 대상) */
  function client(raw: string, burst: boolean) {
    const draft: Draft = emptyDraft();
    if (burst) {
      draft.burst = true;
      draft.lines[0] = { mode: 'free', questionId: null, text: '짧게' };
      draft.lines[1] = { mode: 'free', questionId: null, text: raw };
    } else {
      draft.lines[0] = { mode: 'free', questionId: null, text: raw };
    }
    const ev = evaluateDraft(draft, ctx);
    const le = ev.lines[burst ? 1 : 0]!;
    const inp = ev.inputs?.[burst ? 1 : 0];
    return { ok: ev.ok, burst: ev.burst, length: le.length, error: le.error, soft: le.soft, text: inp && inp.kind === 'free' ? inp.text : null };
  }

  /* 문자열 재료 */
  const SPACES_EDGE: [string, number][] = [
    [' ', 40],
    ['\u{A0}', 15],
    ['\u{3000}', 20],
    ['\u{2003}', 15],
    ['\u{2000}', 4], // NFC에서 U+2002로 바뀌는 공백
    ['\t', 6], // Cc → control-char
  ];
  const EMOJI = [
    FAMILY,
    '\u{1F44D}\u{1F3FD}', // 피부색
    '\u{1F1F0}\u{1F1F7}', // 국기
    '1\u{FE0F}\u{20E3}', // 키캡
    '#\u{FE0F}\u{20E3}',
    '\u{2764}\u{FE0F}',
    '\u{1F600}',
    '\u{1F469}\u{1F3FB}\u{200D}\u{1F4BB}', // 피부색 + ZWJ
    '\u{1F3F3}\u{FE0F}\u{200D}\u{1F308}', // VS16 + ZWJ
  ];
  const PUNCT = Array.from('.,!?~…"\'()-·:;‘’“”');
  const LATIN = Array.from('abcxyzABCXYZ0123456789');

  function weighted<T>(r: () => number, items: [T, number][]): T {
    const total = items.reduce((n, [, w]) => n + w, 0);
    let x = r() * total;
    for (const [v, w] of items) {
      x -= w;
      if (x < 0) return v;
    }
    return items[items.length - 1]![0];
  }
  const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const syllable = (r: () => number) => String.fromCodePoint(0xac00 + Math.floor(r() * 11172));

  type Kind = 'hangul' | 'nfd' | 'jamo' | 'oldjamo' | 'latin' | 'punct' | 'space' | 'emoji' | 'combining' | 'spaceCombining' | 'bad';
  const KINDS: [Kind, number][] = [
    ['hangul', 30],
    ['nfd', 10],
    ['jamo', 6],
    ['oldjamo', 2],
    ['latin', 10],
    ['punct', 8],
    ['space', 8],
    ['emoji', 7],
    ['combining', 6],
    ['spaceCombining', 1],
    ['bad', 1],
  ];
  const BAD = ['\n', '\r', '\u{2028}', '\u{200B}', '\u{FEFF}', '\u{2060}', '\u{3164}', '\u{2800}', '\u{E000}', '\u{0}', '\u{85}', '\u{200D}'];

  function grapheme(r: () => number): string {
    switch (weighted(r, KINDS)) {
      case 'hangul':
        return syllable(r);
      case 'nfd':
        return nfd(syllable(r));
      case 'jamo':
        return jamoOf(syllable(r));
      case 'oldjamo': // 완성형이 없는 옛한글 첫가끝 조합
        return String.fromCodePoint(0x1113 + Math.floor(r() * 0x4b), 0x1176 + Math.floor(r() * 0x31));
      case 'latin':
        return pick(r, LATIN);
      case 'punct':
        return pick(r, PUNCT);
      case 'space':
        return weighted(r, SPACES_EDGE);
      case 'emoji':
        return pick(r, EMOJI);
      case 'combining': {
        const n = 1 + Math.floor(r() * 10); // 1~10개 (8개 이상이면 한 글자 9 코드 포인트 이상 → malformed)
        let s = pick(r, ['a', 'e', '가', 'o']);
        for (let i = 0; i < n; i++) s += String.fromCodePoint(0x300 + Math.floor(r() * 0x70));
        return s;
      }
      case 'spaceCombining':
        return ' ' + String.fromCodePoint(0x300 + Math.floor(r() * 0x70));
      case 'bad':
        return pick(r, BAD);
    }
  }

  function sample(r: () => number): string {
    const edge = () => {
      let s = '';
      const n = Math.floor(r() * 4); // 0~3개
      for (let i = 0; i < n; i++) s += weighted(r, SPACES_EDGE);
      return s;
    };
    if (r() < 0.03) {
      // 공백만 (1~20개)
      let s = '';
      const n = 1 + Math.floor(r() * 20);
      for (let i = 0; i < n; i++) s += weighted(r, SPACES_EDGE.filter(([c]) => c !== '\t'));
      return s;
    }
    const len = 10 + Math.floor(r() * 11); // 본문 10~20 글자
    let body = '';
    for (let i = 0; i < len; i++) body += grapheme(r);
    return edge() + body + edge();
  }

  const N_SINGLE = 4_000;
  const N_BURST = 1_000;

  it(`무작위 ${N_SINGLE + N_BURST}개: 클라이언트·서버(원문/클라이언트 전송문)·checkFreeLine의 길이·통과·오류·확정 원문이 모두 같다`, () => {
    const r = rng(0x5eed_169f);
    const mismatches: string[] = [];
    const stat = { ok: 0, tooLong: 0, exact15: 0, exact16: 0, empty: 0, newline: 0, control: 0, malformed: 0, edgeKept: 0, oldBypassBlocked: 0, nfcChanged: 0 };

    for (let k = 0; k < N_SINGLE + N_BURST; k++) {
      const raw = sample(r);
      const burst = k >= N_SINGLE;
      const nfc = raw.normalize('NFC');
      const chk = checkFreeLine(raw);
      const cv = client(raw, burst);
      const sv = server(burst ? [{ kind: 'free', text: '짧게' }, { kind: 'free', text: raw }] : [{ kind: 'free', text: raw }]);
      const bad = (why: string) => mismatches.push(`${why} raw=${J(raw)} chk=${J(chk)} client=${J(cv)} server=${J(sv)}`);

      // 독립 기준(앞뒤 공백 포함 길이)
      const len = graphemeLength(nfc);
      if (chk.length !== len) bad('checkFreeLine 길이 ≠ NFC 원문 전체 글자 수');
      if (cv.length !== chk.length) bad('클라이언트 글자 수 ≠ checkFreeLine');
      if (burst && !cv.burst) bad('연타 비활성');
      if (cv.ok !== chk.ok || sv.ok !== chk.ok) bad('통과 여부 불일치');

      if (chk.ok) {
        if (len > FREE_LINE_MAX) bad('15자 초과가 통과');
        if (nfc.trim() === '') bad('공백만 통과');
        if (chk.text !== nfc) bad('확정 원문 ≠ NFC 입력(앞뒤 공백 포함)');
        if (cv.text !== chk.text) bad('클라이언트 전송문 ≠ checkFreeLine');
        if (sv.ok && sv.text !== nfc) bad('서버 저장문(원문 입력) ≠ NFC 입력');
        // 실제 경로: 클라이언트가 보낸 문자열(cv.text)을 서버가 다시 판정
        if (cv.text !== null) {
          const sv2 = server(burst ? [{ kind: 'free', text: '짧게' }, { kind: 'free', text: cv.text }] : [{ kind: 'free', text: cv.text }]);
          if (!sv2.ok || sv2.text !== cv.text) bad(`클라이언트 전송문을 서버가 다르게 판정: ${J(sv2)}`);
        }
        stat.ok++;
        if (len === FREE_LINE_MAX) stat.exact15++;
        if (nfc !== nfc.trim()) stat.edgeKept++;
        if (nfc !== raw) stat.nfcChanged++;
      } else {
        const want = `text-${chk.error}`;
        if (sv.ok || sv.code !== want) bad(`서버 오류 코드 ≠ ${want}`);
        if (cv.error !== TEXT_ERROR_MESSAGES[chk.error]) bad('클라이언트 오류 문구 ≠ checkFreeLine 오류');
        if (cv.soft !== (chk.error === 'empty')) bad('클라이언트 soft 표시 불일치');
        if (chk.error === 'too-long') {
          stat.tooLong++;
          if (len <= FREE_LINE_MAX) bad('15자 이하가 too-long');
          if (len === FREE_LINE_MAX + 1) stat.exact16++;
          // 수정 전 규칙(앞뒤 공백 잘라 낸 뒤 셈)이라면 통과했을 입력 → 이제 막혀야 한다
          if (graphemeLength(nfc.trim()) <= FREE_LINE_MAX) stat.oldBypassBlocked++;
        }
        if (chk.error === 'empty') {
          stat.empty++;
          if (nfc.trim() !== '') bad('공백 아닌 입력이 empty');
        }
        if (chk.error === 'newline') stat.newline++;
        if (chk.error === 'control-char') stat.control++;
        if (chk.error === 'malformed') stat.malformed++;
      }
    }

    // 분포 확인용: TEXT_EDGES_STATS=1 npx vitest run tests/review/text-edges.test.ts --silent=false
    if (process.env.TEXT_EDGES_STATS) console.log(JSON.stringify({ mismatches: mismatches.length, ...stat }));
    expect(mismatches.slice(0, 10), `불일치 ${mismatches.length}건`).toEqual([]);
    // 엔진이 입력 상태를 바꾸지 않았다(모든 판정이 같은 기준 상태에서 이뤄졌다)
    expect(JSON.stringify(base)).toBe(baseJson);
    // 퍼징이 경계를 실제로 건드렸는지 (빈 검사가 아님)
    expect(stat.ok).toBeGreaterThan(300);
    expect(stat.tooLong).toBeGreaterThan(300);
    expect(stat.exact15).toBeGreaterThan(50);
    expect(stat.exact16).toBeGreaterThan(50);
    expect(stat.edgeKept).toBeGreaterThan(100);
    expect(stat.oldBypassBlocked).toBeGreaterThan(100);
    expect(stat.nfcChanged).toBeGreaterThan(50);
    expect(stat.empty).toBeGreaterThan(50);
    expect(stat.newline).toBeGreaterThan(10);
    expect(stat.control).toBeGreaterThan(50);
    expect(stat.malformed).toBeGreaterThan(50);
  });
});

/* ───────────── 2. 경계 표 ───────────── */

describe('2 · 경계 표 (클라이언트·서버·checkFreeLine 세 곳 동일)', () => {
  const base = aFreeTurn();
  const A = seatOfRole(base, 'A');
  const at = turnOpen(base) + 10;
  const av = view(base, A);
  const dv = av.round!.debate as RoleDebateView;
  const ctx = { c: dv.composer, myQuestions: av.round!.secret!.myQuestions, myQueue: dv.myQueue };

  type Want = { ok: true; length: number; text: string } | { ok: false; length: number; error: string };
  const ok = (length: number, text: string): Want => ({ ok: true, length, text });
  const no = (error: string, length: number): Want => ({ ok: false, error, length });

  const cases: [string, string, Want][] = [
    ['공백 포함 정확히 15자 (앞1·뒤1)', ` ${B13} `, ok(15, ` ${B13} `)],
    ['앞만 공백 2개 + 13자 = 15', `  ${B13}`, ok(15, `  ${B13}`)],
    ['뒤만 공백 2개 + 13자 = 15', `${B13}  `, ok(15, `${B13}  `)],
    ['앞만 공백 1 + 15자 = 16 → 거절', ` ${S15}`, no('too-long', 16)],
    ['뒤만 공백 1 + 15자 = 16 → 거절', `${S15} `, no('too-long', 16)],
    ['앞뒤 전각 공백 + 13자 = 15', `\u{3000}${B13}\u{3000}`, ok(15, `\u{3000}${B13}\u{3000}`)],
    ['앞뒤 U+2003 + 13자 = 15', `\u{2003}${B13}\u{2003}`, ok(15, `\u{2003}${B13}\u{2003}`)],
    ['앞뒤 줄 없는 공백(U+A0) + 13자 = 15', `\u{A0}${B13}\u{A0}`, ok(15, `\u{A0}${B13}\u{A0}`)],
    ['15자 본문 + 뒤 전각 공백 3개 = 18 → 거절', `${S15}\u{3000}\u{3000}\u{3000}`, no('too-long', 18)],
    ['NFC가 바꾸는 공백 U+2000·U+2001 → U+2002·U+2003으로 저장', `\u{2000}${B13}\u{2001}`, ok(15, `\u{2002}${B13}\u{2003}`)],
    // 공백만
    ['공백 1개', ' ', no('empty', 1)],
    ['공백 3개', '   ', no('empty', 3)],
    ['줄 없는 공백만', '\u{A0}\u{A0}', no('empty', 2)],
    ['전각 공백만 15개', '\u{3000}'.repeat(15), no('empty', 15)],
    ['전각 공백만 16개 (too-long이 아니라 empty)', '\u{3000}'.repeat(16), no('empty', 16)],
    ['여러 종류 공백만', ` \u{A0}\u{3000}\u{2003}\u{2000}\u{202F}\u{205F}`, no('empty', 7)],
    ['일반 공백만 30개', ' '.repeat(30), no('empty', 30)],
    // 탭(Cc)
    ['앞 탭', `\t${B13}`, no('control-char', 14)],
    ['뒤 탭', `${B13}\t`, no('control-char', 14)],
    ['탭만', '\t', no('control-char', 1)],
    ['공백 사이 탭(공백만처럼 보임)', ' \t ', no('control-char', 3)],
    // 줄바꿈
    ['앞뒤 공백 + 뒤 줄바꿈', ` ${B13}\n`, no('newline', 15)],
    ['앞 줄바꿈 + 뒤 공백', `\n${B13} `, no('newline', 15)],
    ['공백 + 줄바꿈만', ' \n ', no('newline', 3)],
    ['공백 + CRLF', ` ${B13}\r\n`, no('newline', 15)], // CRLF는 한 글자
    ['U+2028만', '\u{2028}', no('newline', 1)],
    ['U+85(NEL)', ` ${B13}\u{85}`, no('newline', 15)],
    // 제로폭·숨은 문자
    ['앞뒤 공백 + 제로폭(U+200B)', ` \u{200B}${B13} `, no('control-char', 16)],
    ['공백 + 제로폭만', ' \u{200B} ', no('control-char', 3)],
    ['앞 BOM(trim이 지우는 문자지만 숨은 문자 검사가 먼저)', `\u{FEFF}${B13}`, no('control-char', 14)],
    ['뒤 단어 결합자(U+2060)', ` ${B13}\u{2060}`, no('control-char', 15)],
    ['한글 채움 문자(U+3164)만', '\u{3164}', no('control-char', 1)],
    ['점자 빈칸(U+2800) + 공백', ' \u{2800} ', no('control-char', 3)],
    // NFD·자모 + 공백
    ['NFD + 앞뒤 공백 = 15', ` ${nfd(B13)} `, ok(15, ` ${B13} `)],
    ['NFD 15자 + 앞 공백 2 = 17 → 거절', `  ${nfd(S15)}`, no('too-long', 17)],
    ['첫가끝 자모 + 앞뒤 전각 공백 = 15', `\u{3000}${jamoOf(B13)}\u{3000}`, ok(15, `\u{3000}${B13}\u{3000}`)],
    // 전각 공백 + 글자
    ['전각 공백 14 + 글자 1 = 15 통과', `${'\u{3000}'.repeat(14)}가`, ok(15, `${'\u{3000}'.repeat(14)}가`)],
    ['전각 공백 15 + 글자 1 = 16 거절', `${'\u{3000}'.repeat(15)}가`, no('too-long', 16)],
    // 이모지
    ['공백 + 이모지 ZWJ + 공백', ` ${FAMILY} `, ok(3, ` ${FAMILY} `)],
    ['공백 + ZWJ 가족 + 13자 = 15', ` ${FAMILY}${B13}`, ok(15, ` ${FAMILY}${B13}`)],
    ['공백 + ZWJ 가족 + 15자 = 17 거절', ` ${FAMILY}${S15}`, no('too-long', 17)],
    ['공백 + 키캡 + 국기 + 공백', ` 1\u{FE0F}\u{20E3}\u{1F1F0}\u{1F1F7} `, ok(4, ` 1\u{FE0F}\u{20E3}\u{1F1F0}\u{1F1F7} `)],
    ['공백 바로 뒤 ZWJ (공백-ZWJ-이모지)', ` \u{200D}\u{1F468}`, no('control-char', 2)],
    ['이모지-ZWJ-공백', `\u{1F468}\u{200D} `, no('control-char', 2)],
    ['공백 + VS16 (그림 문자 아님)', ` \u{FE0F}${B13}`, no('control-char', 14)],
    // 결합 부호
    ['공백 + 결합 부호는 한 글자로 묶임 (앞 공백이 따로 세어지지 않음)', ` \u{301}${B13} `, ok(15, ` \u{301}${B13} `)],
    ['앞뒤 공백 + 결합 폭탄', ` 응${'\u{301}'.repeat(8)} `, no('malformed', 3)],
    ['공백에 결합 부호 8개(9 코드 포인트)', ` ${'\u{301}'.repeat(8)}`, no('malformed', 1)],
  ];

  for (const [name, raw, want] of cases) {
    it(`${name}: ${J(raw)}`, () => {
      const chk = checkFreeLine(raw);
      // checkFreeLine
      if (want.ok) expect(chk).toEqual({ ok: true, length: want.length, text: want.text });
      else expect(chk).toMatchObject({ ok: false, error: want.error, length: want.length });
      // 클라이언트 (서버 제약 위)
      const draft = emptyDraft();
      draft.lines[0] = { mode: 'free', questionId: null, text: raw };
      const ev = evaluateDraft(draft, ctx);
      expect(ev.lines[0]!.length).toBe(want.length);
      expect(ev.ok).toBe(want.ok);
      if (want.ok) expect(ev.inputs).toEqual([{ kind: 'free', text: want.text }]);
      else expect(ev.lines[0]!.error).toBe(TEXT_ERROR_MESSAGES[want.error as keyof typeof TEXT_ERROR_MESSAGES]);
      // 서버 (원문 그대로 보냈을 때 / 클라이언트가 보낼 문자열)
      const r = applyCommand(base, A, 'submitTurn', JSON.parse(J({ turnIndex: 2, lines: [{ kind: 'free', text: raw }] })), at);
      if (want.ok) {
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.state.round!.debate!.lines.at(-1)).toMatchObject({ kind: 'free', sworn: false, text: want.text });
        const r2 = applyCommand(base, A, 'submitTurn', { turnIndex: 2, lines: ev.inputs }, at);
        expect(r2.ok && r2.state.round!.debate!.lines.at(-1)!.text).toBe(want.text);
      } else {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.code).toBe(`text-${want.error}`);
      }
    });
  }

  it('공백만 입력은 길이와 상관없이 클라이언트에서 soft(아직 안 씀) 안내 — 붉은 경고가 아니다', () => {
    for (const raw of [' ', ' '.repeat(16), '\u{3000}'.repeat(20)]) {
      const draft = emptyDraft();
      draft.lines[0] = { mode: 'free', questionId: null, text: raw };
      const le = evaluateDraft(draft, ctx).lines[0]!;
      expect(le).toMatchObject({ soft: true, length: graphemeLength(raw) });
    }
    // 관찰(보고용): 16개 이상 공백만 입력하면 글자 수 표시는 16/15 이상(작성기의 .counter.over 붉은 표시)인데
    // 문구는 soft라 '선서 아님…' 기본 안내가 보이고, 제출 막힘 이유는 '빈 줄'이다 — 수정 전에는 0/15였다.
    const draft = emptyDraft();
    draft.lines[0] = { mode: 'free', questionId: null, text: ' '.repeat(16) };
    const le = evaluateDraft(draft, ctx).lines[0]!;
    expect(le.length).toBeGreaterThan(le.max);
    expect(le.soft).toBe(true);
  });
});

/* ───────────── 3. 다른 입력 정책 불변 ───────────── */

describe('3 · 닉네임 정책 불변 (클라이언트 checkText 기본 ↔ 서버 normalizeNickname)', () => {
  const PAD = [' ', '\u{A0}', '\u{3000}', '\u{2003}', '\u{2000}', '\u{202F}'];
  const NAMES = [
    '민지',
    '준호',
    '가',
    '가나다라마바사아자차카타', // 12자
    '가나다라마바사아자차카타파', // 13자
    'Kim',
    'player_01',
    '민 지',
    '❤\u{FE0F}민지',
    '\u{1F44D}\u{1F3FD}',
    '\u{1F1F0}\u{1F1F7}팀',
    nfd('설거지왕'),
    jamoOf('배심원'),
    '!?~',
  ];

  it('일반 공백(Zs)이 앞뒤에 붙은 닉네임: 클라이언트·서버 판정과 확정 이름이 같고, 둘 다 앞뒤 공백을 잘라 낸다', () => {
    const diffs: string[] = [];
    for (const name of NAMES) {
      for (const l of ['', ...PAD]) {
        for (const r of ['', ...PAD]) {
          for (const reps of [1, 2]) {
            const raw = l.repeat(reps) + name + r.repeat(reps);
            const c = checkText(raw, NICKNAME_MAX_GRAPHEMES);
            const s = normalizeNickname(raw);
            if (c.ok !== s.ok || (c.ok && s.ok && c.text !== s.nickname)) diffs.push(`${J(raw)} client=${J(c)} server=${J(s)}`);
            if (c.ok) {
              expect(c.text).toBe(c.text.trim());
              expect(c.length).toBeLessThanOrEqual(NICKNAME_MAX_GRAPHEMES);
            }
          }
        }
      }
    }
    expect(diffs).toEqual([]);
    // 공백만 = 둘 다 거절
    for (const raw of PAD.concat(['   ', '\u{3000}\u{3000}'])) {
      expect(checkText(raw, NICKNAME_MAX_GRAPHEMES)).toMatchObject({ ok: false, error: 'empty' });
      expect(normalizeNickname(raw).ok).toBe(false);
    }
  });

  it('checkText 기본(닉네임·고정 질문) = 수정 전 규칙: 숨은 문자 검사 후 앞뒤 공백을 잘라 내고 센다 (무작위 3,000개)', () => {
    const r = rng(0xbeef);
    const parts = ['가', '나', nfd('각'), 'a', '1', '.', ' ', '\u{3000}', '\u{A0}', FAMILY, '\u{301}', '\t', '\n', '\u{200B}'];
    let checked = 0;
    for (let k = 0; k < 3000; k++) {
      let raw = '';
      const n = Math.floor(r() * 20);
      for (let i = 0; i < n; i++) raw += parts[Math.floor(r() * parts.length)]!;
      for (const max of [NICKNAME_MAX_GRAPHEMES, QUESTION_MAX]) {
        const got = checkText(raw, max);
        const nfc = raw.normalize('NFC');
        const free = checkFreeLine(raw);
        if (!got.ok && (got.error === 'newline' || got.error === 'control-char' || got.error === 'malformed')) {
          // 숨은 문자·줄바꿈·결합 판정은 두 방식이 같다(앞뒤 공백과 무관)
          expect(free).toMatchObject({ ok: false, error: got.error });
          continue;
        }
        const trimmed = nfc.trim();
        const len = graphemeLength(trimmed);
        if (trimmed === '') expect(got).toMatchObject({ ok: false, error: 'empty' });
        else if (len > max) expect(got).toMatchObject({ ok: false, error: 'too-long', length: len, text: trimmed });
        else expect(got).toEqual({ ok: true, text: trimmed, length: len });
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('[기존 불일치 기록 — 이번 변경과 무관] 닉네임 클라이언트 사전 검사와 서버 규칙은 같은 함수가 아니어서 일부 입력에서 갈린다', () => {
    // SPEC 8절 "닉네임(클라이언트 사전 검사 checkText 기본값 = 서버 normalizeNickname)"은 일반 공백 패딩에서만 성립한다.
    // 아래 표는 현재 동작을 그대로 적은 것이다. 한쪽을 고치면 이 표를 갱신할 것.
    const known: [string, boolean, boolean][] = [
      // [입력, 클라이언트 통과, 서버 통과]
      ['\t민지', false, true], // 클라이언트: trim 전에 Cc 검사 / 서버: trim이 탭을 지움
      ['민지\t', false, true],
      ['\u{FEFF}민지', false, true], // BOM: 서버는 trim으로 지움(tests/security/input.test.ts가 확인)
      ['민지\n', false, true], // 입력란(type=text)에서는 줄바꿈이 들어가지 않으므로 실사용 영향 적음
      ['민지\u{3164}', false, true], // 한글 채움 문자 꼬리: 서버는 허용(보이지 않는 꼬리)
      ['민지\u{2800}', false, true], // 점자 빈칸: 서버는 허용
      [FAMILY, true, false], // ZWJ 이모지: 클라이언트 통과 → 서버 거절 (서버 Cf 일괄 거절)
      ['1\u{FE0F}\u{20E3}', true, false], // 키캡: 클라이언트 통과 → 서버 거절
    ];
    for (const [raw, cOk, sOk] of known) {
      expect([J(raw), checkText(raw, NICKNAME_MAX_GRAPHEMES).ok, normalizeNickname(raw).ok]).toEqual([J(raw), cOk, sOk]);
    }
  });
});

describe('3 · 고정 질문·콘텐츠 검사 정책 불변', () => {
  it('3사건 validateCases 통과, 고정 질문 24개는 checkText(15)·checkFreeLine 모두 통과하고 원문 그대로', () => {
    const results = validateCases(CASES);
    expect(results.map((r) => [r.caseId, r.errors])).toEqual(CASES.map((c) => [c.id, []]));
    const qs = CASES.flatMap((c) => c.questions);
    expect(qs).toHaveLength(24);
    for (const q of qs) {
      expect(checkText(q.text, QUESTION_MAX), q.id).toMatchObject({ ok: true, text: q.text });
      expect(checkFreeLine(q.text), q.id).toMatchObject({ ok: true, text: q.text });
      expect(q.text).toBe(q.text.trim());
    }
  });

  const clone = (c: CaseCard): CaseCard => JSON.parse(JSON.stringify(c));
  const withQ0 = (text: string) => {
    const c = clone(CASES[0]!);
    c.questions[0]!.text = text;
    return validateCase(c);
  };

  it('질문 문구의 앞뒤 공백(일반·전각·줄 없는 공백)은 여전히 콘텐츠 오류', () => {
    const q = CASES[0]!.questions[0]!.text;
    for (const t of [` ${q}`, `${q} `, `\u{3000}${q}`, `${q}\u{A0}`]) {
      const errs = withQ0(t);
      expect(errs.some((e) => e.includes('앞뒤 공백')), `${J(t)} → ${J(errs)}`).toBe(true);
    }
  });

  it('질문 검사는 기존대로 앞뒤 공백을 잘라 낸 뒤 15자를 센다(자유 줄과 다름) — 15자 질문 + 앞 공백은 길이 오류가 아니라 공백 오류', () => {
    const q15 = '가나다라마바사아자차카타파하?';
    expect(graphemeLength(q15)).toBe(15);
    const errs = withQ0(` ${q15}`);
    expect(errs.some((e) => e.includes('앞뒤 공백'))).toBe(true);
    expect(errs.some((e) => e.includes('넘습니다'))).toBe(false);
    // 같은 문자열을 자유 줄로 내면 16자로 거절된다
    expect(checkFreeLine(` ${q15}`)).toMatchObject({ ok: false, error: 'too-long', length: 16 });
  });

  it('질문 문구가 NFD면 오류, 16자면 길이 오류, 탭이 있으면 제어문자 오류', () => {
    expect(withQ0(nfd('어제 설거지 네가 했어?')).some((e) => e.includes('NFC'))).toBe(true);
    expect(withQ0('가나다라마바사아자차카타파하거?').some((e) => e.includes('넘습니다'))).toBe(true);
    expect(withQ0('\t어제 설거지 했어?').some((e) => e.includes('제어문자'))).toBe(true);
  });
});

/* ───────────── 4. 저장·전송·표시 ───────────── */

describe('4 · 앞뒤 공백 줄이 저장·모든 뷰·내보내기에 그대로 간다', () => {
  const PAD_A = ` ${B13} `; // 15자, 앞뒤 일반 공백
  const PAD_B = `\u{3000}\u{3000}나 아니야\u{3000}`; // 전각 공백 앞2·뒤1

  function build() {
    let s = toDebate(startGame(NICKS, OPTS, 'text-edges-view'), T0 + 1_000);
    s = play(s, [{ kind: 'question', questionId: 'wd-q1' }]); // seq1 A 질문
    s = play(s, [{ kind: 'answer' }]); // seq2 B 답
    s = play(s, [{ kind: 'free', text: PAD_A }]); // seq3 A 자유 줄(앞뒤 공백)
    s = play(s, [{ kind: 'question', questionId: 'wd-q5' }, { kind: 'free', text: PAD_B }]); // seq4 B 질문(강제) + seq5 B 자유 줄(연타)
    return s;
  }

  const roleA = (s: GameState) => seatOfRole(s, 'A');
  const roleB = (s: GameState) => seatOfRole(s, 'B');
  const texts = (lines: { seq: number; text: string }[]) => Object.fromEntries(lines.map((l) => [l.seq, l.text]));
  const expectPads = (lines: { seq: number; text: string }[], where: string) => {
    const t = texts(lines);
    expect(t[3], `${where} seq3`).toBe(PAD_A);
    if (t[5] !== undefined) expect(t[5], `${where} seq5`).toBe(PAD_B);
  };

  it('엔진 Line.text, 두 배역의 공방 뷰(JSON 왕복)에 앞뒤 공백이 그대로', () => {
    const s = build();
    const lines = s.round!.debate!.lines;
    expect(lines.find((l) => l.seq === 3)).toMatchObject({ kind: 'free', speaker: 'A', text: PAD_A, sworn: false });
    expect(lines.find((l) => l.seq === 5)).toMatchObject({ kind: 'free', speaker: 'B', text: PAD_B, sworn: false });
    for (const seatId of [roleA(s), roleB(s)]) expectPads((view(s, seatId).round!.debate as RoleDebateView).lines, `debate ${seatId}`);
    // 배심원은 공방 중 줄을 받지 않는다
    expect(JSON.stringify(view(s, seat(2)))).not.toContain('지갑은?');
  });

  it('발췌·배심(배역 뷰·배심원 두 장)·공개·exportFor(cuts·full)에도 그대로', () => {
    let s = timeoutRest(build());
    for (const seatId of [roleA(s), roleB(s)]) expectPads((view(s, seatId).round!.cut as RoleCutView).lines, `cut ${seatId}`);
    const cutAt = s.round!.cut!.startedAt + 100;
    // A창 2~4(B·A·B), B창 3~5(A·B·B) — 둘 다 seq3을 담고 B창은 seq5도 담는다
    s = okCmd(s, roleA(s), 'sealCut', { start: 2 }, cutAt);
    s = okCmd(s, roleB(s), 'sealCut', { start: 3 }, cutAt + 10);
    expect(s.round!.stage).toBe('jury');

    const jv = view(s, seat(2)).round!.jury as JurorJuryView;
    expect(jv.kind).toBe('juror');
    const cardLines = jv.cards.flatMap((c) => c.lines);
    expect(cardLines.filter((l) => l.seq === 3).map((l) => l.text)).toEqual([PAD_A, PAD_A]); // 두 장 모두
    expect(cardLines.filter((l) => l.seq === 5).map((l) => l.text)).toEqual([PAD_B]);
    for (const seatId of [roleA(s), roleB(s)]) expectPads((view(s, seatId).round!.jury as RoleJuryView).lines, `jury ${seatId}`);

    const exPre: ExportData = JSON.parse(J(exportFor(s, seat(2), s.round!.jury!.startedAt)));
    expect(exPre.full).toBeUndefined();
    const exCut = exPre.cuts.flatMap((c) => c.lines);
    expect(exCut.filter((l) => l.seq === 3).map((l) => l.text)).toEqual([PAD_A, PAD_A]);
    expect(exCut.filter((l) => l.seq === 5).map((l) => l.text)).toEqual([PAD_B]);

    s = okCmd(s, seat(2), 'submitBallot', { issueA: 'hold', issueB: 'hold', apology: 'hold' }, cutAt + 1_000);
    expect(s.round!.stage).toBe('reveal');
    const seats: SeatId[] = [roleA(s), roleB(s), seat(2)];
    for (const seatId of seats) {
      const v: GameView = view(s, seatId);
      expectPads(v.round!.reveal!.lines, `reveal ${seatId}`);
      const ex: ExportData = JSON.parse(J(exportFor(s, seatId, cutAt + 2_000)));
      expectPads(ex.full!.lines, `export.full ${seatId}`);
      expect(ex.cuts.flatMap((c) => c.lines).filter((l) => l.seq === 3).map((l) => l.text)).toEqual([PAD_A, PAD_A]);
    }
  });

  it('sim 봇 자유 줄 문구는 모두 checkFreeLine 통과이고 앞뒤 공백이 없어 확정 원문이 그대로', () => {
    expect(FREE_ALL.length).toBe(FREE_TAUNTS.length + FREE_DENIALS.length);
    for (const t of FREE_ALL) {
      expect(checkFreeLine(t), t).toEqual({ ok: true, text: t, length: graphemeLength(t) });
      expect(t).toBe(t.trim());
    }
  });
});

/* ───────────── 5. 남용 가능성 기록 (보고용 관찰) ───────────── */

describe('5 · 앞뒤 공백 보존으로 새로 가능해진 입력 (관찰 기록 — 제품 판단은 보고서)', () => {
  it('전각 공백 14개 + 글자 1개, 공백으로 들여 쓴 줄은 통과·보존된다 (화면은 pre-wrap으로 그대로 보인다)', () => {
    const wide = `${'\u{3000}'.repeat(14)}응`;
    expect(checkFreeLine(wide)).toEqual({ ok: true, text: wide, length: 15 });
    // 선서 답 ‘응’과 같은 글자를 들여 써도 kind는 free·sworn false — 선서 표시는 원문이 아니라 별도 태그이므로 공백으로 흉내 낼 수 없다
    const s = submit(aFreeTurn(), [{ kind: 'free', text: wide }]);
    expect(s.round!.debate!.lines.at(-1)).toMatchObject({ kind: 'free', sworn: false, text: wide });
  });

  it('수정 전에는 잘려 나가던 앞뒤 공백 때문에, 같은 보이는 문장이 공백 유무로 서로 다른 줄 원문이 된다', () => {
    const a = checkFreeLine('나 아니야');
    const b = checkFreeLine('나 아니야 ');
    expect(a.ok && b.ok && a.text !== b.text).toBe(true);
    expect([a.length, b.length]).toEqual([5, 6]);
  });
});
