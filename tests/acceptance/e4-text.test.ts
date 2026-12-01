/**
 * E4 · 자유 줄 텍스트와 침묵 (브리프 인수 표 E4)
 *
 * 검수: 15자 ‘설거지만 했어. 지갑은 아냐’, 16자, 조합형 한글, 침묵
 * 합격 기준: 첫 답은 통과. 16자 거절. 분해형도 양 끝에서 같은 길이. 침묵은 새 쟁점이나 선서 답을 위조하지 않음.
 *
 * "양 끝" = 서버(text.ts checkFreeLine → 엔진 submitTurn)와 클라이언트(apps/client/src/lib/composer.ts evaluateDraft).
 */
import { describe, expect, it } from 'vitest';
import { FREE_LINE_MAX, SILENCE_TEXT, TURN_COUNT } from '../../packages/devils-edit/src/config';
import { CASES } from '../../packages/devils-edit/src/content/index';
import { caseOf, seatOfRole, truthOf } from '../../packages/devils-edit/src/engine/index';
import { answerFor } from '../../packages/devils-edit/src/engine/rules';
import { checkFreeLine, graphemeLength } from '../../packages/devils-edit/src/text';
import type { GameState, RoleDebateView } from '../../packages/devils-edit/src/types';
import { emptyDraft, evaluateDraft } from '../../apps/client/src/lib/composer';
import { normalizeNickname } from '../../packages/room-core/src/nickname';
import { checkText } from '../../packages/devils-edit/src/text';
import { NICKNAME_MAX_GRAPHEMES } from '../../packages/room-core/src/contract';
import { T0, closeTurn, play, rejCmd, startGame, submit, timeoutRest, toDebate, turnOpen, view } from './helpers/engine';

const NICKS = ['민지', '준호', '배심원'];
const OPTS = { caseOrder: ['wallet-dishes'], variantOverride: { 0: 'wd-v1' } };

const S15 = '설거지만 했어. 지갑은 아냐';
const S16 = '설거지만 했어. 지갑은 아냐!';

/** A가 질문 1개를 해 둔 뒤(턴 0), B의 턴 1 시작 상태 — B는 첫 줄로 답해야 하므로 연타 둘째 줄에 자유 줄을 둔다 */
function bTurnWithQueue(): GameState {
  let s = toDebate(startGame(NICKS, OPTS, 'e4'), T0 + 1_000);
  s = play(s, [{ kind: 'question', questionId: 'wd-q1' }]);
  return s;
}

/** A의 턴 2 (A 대기열 0, 질문 1회 했음 → 첫 줄 자유 줄 가능) */
function aFreeTurn(): GameState {
  let s = bTurnWithQueue();
  s = play(s, [{ kind: 'answer' }]);
  expect(s.round!.debate!.turnIndex).toBe(2);
  return s;
}

/** 서버 판정 (엔진 submitTurn) */
function serverVerdict(raw: string): { ok: true; text: string } | { ok: false; code: string } {
  const s = aFreeTurn();
  const A = seatOfRole(s, 'A');
  try {
    const n = submit(s, [{ kind: 'free', text: raw }]);
    return { ok: true, text: n.round!.debate!.lines.at(-1)!.text };
  } catch {
    return { ok: false, code: rejCmd(s, A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'free', text: raw }] }, turnOpen(s) + 10) };
  }
}

/** 클라이언트 판정 (서버가 보낸 ComposerConstraints 위에서 evaluateDraft) */
function clientVerdict(raw: string) {
  const s = aFreeTurn();
  const v = view(s, seatOfRole(s, 'A'));
  const dv = v.round!.debate as RoleDebateView;
  const draft = emptyDraft();
  draft.lines[0] = { mode: 'free', questionId: null, text: raw };
  const ev = evaluateDraft(draft, { c: dv.composer, myQuestions: v.round!.secret!.myQuestions, myQueue: dv.myQueue });
  return { ok: ev.ok, length: ev.lines[0]!.length, text: ev.inputs?.[0] && ev.inputs[0].kind === 'free' ? ev.inputs[0].text : null, error: ev.lines[0]!.error };
}

/** 분해형(NFD) — 자모 조합형 */
const nfd = (s: string) => s.normalize('NFD');
/** 직접 만든 첫가끝 자모열: 각 음절을 초성+중성(+종성) 코드포인트로 */
function jamoOf(s: string): string {
  return Array.from(s)
    .map((ch) => {
      const c = ch.codePointAt(0)!;
      if (c < 0xac00 || c > 0xd7a3) return ch;
      const i = c - 0xac00;
      const L = 0x1100 + Math.floor(i / 588);
      const V = 0x1161 + Math.floor((i % 588) / 28);
      const T = i % 28;
      return String.fromCodePoint(L, V) + (T ? String.fromCodePoint(0x11a7 + T) : '');
    })
    .join('');
}

describe('E4 · 15자 통과, 16자 거절 (양 끝)', () => {
  it(`‘${S15}’은 정확히 15자(공백·부호 포함) — 서버·클라이언트 모두 통과, 원문 그대로 확정`, () => {
    expect(graphemeLength(S15)).toBe(15);
    expect(FREE_LINE_MAX).toBe(15);
    const sv = serverVerdict(S15);
    expect(sv).toEqual({ ok: true, text: S15 });
    const cv = clientVerdict(S15);
    expect(cv).toMatchObject({ ok: true, length: 15, text: S15, error: null });
    // 확정된 자유 줄은 선서 표시가 없다
    const s = submit(aFreeTurn(), [{ kind: 'free', text: S15 }]);
    expect(s.round!.debate!.lines.at(-1)).toMatchObject({ kind: 'free', sworn: false, text: S15 });
  });

  it('16자는 서버 text-too-long, 클라이언트도 같은 16자로 제출 불가', () => {
    expect(graphemeLength(S16)).toBe(16);
    expect(serverVerdict(S16)).toEqual({ ok: false, code: 'text-too-long' });
    const cv = clientVerdict(S16);
    expect(cv.ok).toBe(false);
    expect(cv.length).toBe(16);
    expect(cv.error).not.toBeNull();
  });

  it('연타 둘째 줄의 16자도 묶음 전체 거절(첫 줄 답도 커밋되지 않음, 토큰 청구 없음)', () => {
    const s = bTurnWithQueue();
    const B = seatOfRole(s, 'B');
    const at = turnOpen(s) + 10;
    expect(rejCmd(s, B, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }, { kind: 'free', text: S16 }] }, at)).toBe(
      'text-too-long',
    );
    const ok = submit(s, [{ kind: 'answer' }, { kind: 'free', text: S15 }]);
    expect(ok.round!.debate!.lines.slice(-2).map((l) => [l.kind, l.text])).toEqual([
      ['answer', '응'],
      ['free', S15],
    ]);
    expect(ok.round!.debate!.tokens.B).toBe(2);
  });
});

describe('E4 · 분해형·자모 조합형 한글: 양 끝에서 같은 길이·같은 판정', () => {
  const samples: [string, string][] = [
    ['NFD 15자', nfd(S15)],
    ['자모 조합형 15자', jamoOf(S15)],
    ['NFD 16자', nfd(S16)],
    ['자모 조합형 16자', jamoOf(S16)],
    ['NFD 짧은 답', nfd('응 진짜야')],
    ['앞뒤 공백 + NFD (공백 포함 19자 → 거절)', `  ${nfd(S15)}  `],
    ['앞뒤 공백 + NFD (공백 포함 정확히 15자 → 통과)', ` ${nfd('설거지만 했어. 지갑은?')} `],
    ['옛한글 자모열(완성형 없음)', '\u{1112}\u{119E}\u{11AB}글 맞아'],
  ];
  for (const [name, raw] of samples) {
    it(`${name}: 클라이언트 길이 = 서버 길이, 통과 여부 동일, 확정 원문은 NFC`, () => {
      expect(raw.length).toBeGreaterThan(0);
      const sv = serverVerdict(raw);
      const cv = clientVerdict(raw);
      // 자유 줄은 NFC 정규화한 입력을 앞뒤 공백까지 포함해 센다(브리프 불일치 수정 후 계약)
      const serverLen = graphemeLength(raw.normalize('NFC'));
      expect(cv.length).toBe(serverLen);
      expect(cv.ok).toBe(sv.ok);
      if (sv.ok) {
        expect(sv.text).toBe(raw.normalize('NFC'));
        expect(cv.text).toBe(sv.text);
      }
    });
  }
  it('NFD·자모 조합형 15자는 완성형과 같은 15자로 세어 통과, 16자는 거절', () => {
    expect(nfd(S15)).not.toBe(S15);
    expect(Array.from(nfd(S15)).length).toBeGreaterThan(15);
    expect(jamoOf(S15)).toBe(nfd(S15));
    expect(clientVerdict(nfd(S15))).toMatchObject({ ok: true, length: 15, text: S15 });
    expect(serverVerdict(nfd(S15))).toEqual({ ok: true, text: S15 });
    expect(clientVerdict(nfd(S16))).toMatchObject({ ok: false, length: 16 });
    expect(serverVerdict(nfd(S16))).toEqual({ ok: false, code: 'text-too-long' });
  });

  it('고정 질문은 모든 사건에서 15자 이내(콘텐츠 검사와 같은 함수)', () => {
    for (const c of CASES) {
      for (const q of c.questions) {
        expect(checkFreeLine(q.text).ok, `${c.id}/${q.id} ${q.text}`).toBe(true);
        expect(graphemeLength(q.text)).toBeLessThanOrEqual(15);
      }
    }
  });
});

describe('E4 · 줄바꿈·숨은 제어문자 거절 (양 끝 같은 판정)', () => {
  const bad: [string, string, string][] = [
    ['줄바꿈 LF', '설거지만\n했어', 'text-newline'],
    ['줄바꿈 CRLF', '설거지만\r\n했어', 'text-newline'],
    ['줄 구분자 U+2028', '설거지만\u{2028}했어', 'text-newline'],
    ['제로폭 공백 U+200B', '지갑은\u{200B}아냐', 'text-control-char'],
    ['BOM U+FEFF', '\u{FEFF}지갑은 아냐', 'text-control-char'],
    ['방향 제어 U+202E', '\u{202E}아냐 지갑은', 'text-control-char'],
    ['한글 채움 U+3164', '응\u{3164}', 'text-control-char'],
    ['탭', '응\t아니', 'text-control-char'],
    ['단어 결합자 U+2060', '지갑\u{2060}', 'text-control-char'],
  ];
  for (const [name, raw, code] of bad) {
    it(`${name} → 서버 ${code}, 클라이언트도 제출 불가`, () => {
      expect(serverVerdict(raw)).toEqual({ ok: false, code });
      const cv = clientVerdict(raw);
      expect(cv.ok).toBe(false);
      expect(cv.error).not.toBeNull();
    });
  }
  it('공백만 있는 줄은 빈 줄로 거절', () => {
    expect(serverVerdict('   ')).toEqual({ ok: false, code: 'text-empty' });
    expect(clientVerdict('   ').ok).toBe(false);
  });
  it('이모지 ZWJ 결합(가족)은 숨은 제어문자가 아니라 1글자로 허용 — 양 끝 동일', () => {
    const fam = '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}';
    expect(serverVerdict(`괜찮아${fam}`)).toMatchObject({ ok: true });
    expect(clientVerdict(`괜찮아${fam}`)).toMatchObject({ ok: true, length: 4 });
  });
});

describe('E4 · 침묵은 새 쟁점·선서 답을 위조하지 않는다', () => {
  it('밀린 답 없는 시간 초과 → ‘…’ 1줄(선서 아님·연결 없음), 대기열·질문 수·토큰·수동 줄 수·쟁점 불변', () => {
    let s = aFreeTurn(); // 턴 2(A), A 대기열 0, A 질문 1회
    const before = structuredClone(s.round!.debate!);
    const issuesBefore = view(s, seatOfRole(s, 'A')).round!.issues;
    s = closeTurn(s);
    const d = s.round!.debate!;
    const sil = d.lines.at(-1)!;
    expect(sil).toMatchObject({ seq: before.lines.length + 1, turn: 2, speaker: 'A', kind: 'silence', text: SILENCE_TEXT, sworn: false, auto: true });
    expect(sil.answersSeq).toBeUndefined();
    expect(sil.questionId).toBeUndefined();
    expect(d.queues).toEqual(before.queues);
    expect(d.questionsAsked).toEqual(before.questionsAsked);
    expect(d.tokens).toEqual(before.tokens);
    expect(d.manualLines).toEqual(before.manualLines);
    expect(d.turns.at(-1)).toMatchObject({ turn: 2, auto: true, burst: false, seqs: [sil.seq] });
    expect(view(s, seatOfRole(s, 'A')).round!.issues).toEqual(issuesBefore);
  });

  it('밀린 질문이 있는 시간 초과는 사실표대로 쓴 답(위조 아님), 강제 질문 턴의 시간 초과는 쟁점을 직접 묻지 않는 중립 질문', () => {
    let s = bTurnWithQueue();
    s = closeTurn(s); // B 턴 1 시간 초과
    const auto1 = s.round!.debate!.lines.at(-1)!;
    expect(auto1).toMatchObject({ kind: 'answer', auto: true, sworn: true, answersSeq: 1 });
    expect(auto1.text).toBe(answerFor(caseOf(s), truthOf(s), 'wd-q1'));
    s = closeTurn(s); // A 턴 2 → 침묵
    s = closeTurn(s); // B 턴 3: 아직 질문 안 함 → 강제 질문 → 중립 질문
    const neutral = s.round!.debate!.lines.at(-1)!;
    const card = caseOf(s);
    expect(neutral).toMatchObject({ kind: 'question', auto: true, speaker: 'B', questionId: card.neutralQuestion.B });
    // 모든 사건의 중립 질문은 쟁점 사실을 직접 묻지 않는다(새 쟁점을 만들지 않음)
    for (const c of CASES) {
      const issueFacts = new Set([c.issues.A.factId, c.issues.B.factId]);
      for (const r of ['A', 'B'] as const) {
        const nq = c.questions.find((x) => x.id === c.neutralQuestion[r])!;
        expect(nq.askedBy, `${c.id} 중립 질문 ${r}`).toBe(r);
        expect(issueFacts.has(nq.factId), `${c.id} 중립 질문 ${r}이 쟁점 사실을 물음`).toBe(false);
      }
    }
  });

  it('클라이언트는 침묵을 보낼 수 없고, 자유 줄 ‘…’·‘응’은 자유 줄(선서 아님)로만 확정된다', () => {
    const s = aFreeTurn();
    const A = seatOfRole(s, 'A');
    const at = turnOpen(s) + 10;
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'silence' }] }, at)).toBe('bad-payload');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'silence', text: '…' }] }, at)).toBe('bad-payload');
    expect(rejCmd(s, A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'free', text: '응', sworn: true }] }, at)).toBe('bad-payload');
    for (const text of ['…', '응', '아니']) {
      const n = submit(s, [{ kind: 'free', text }]);
      const l = n.round!.debate!.lines.at(-1)!;
      expect(l).toMatchObject({ kind: 'free', sworn: false, auto: false, text });
      expect(l.answersSeq).toBeUndefined();
      // 배심원이 보는 줄에도 종류·선서 여부가 그대로 실린다(재료: 자유 줄 ‘응’ ≠ 선서 답 ‘응’)
    }
  });

  it('두 배역이 판 내내 침묵: 모든 줄 자동, 선서 줄은 중립 질문과 그 사실대로의 답뿐, 연습 판으로 닫힘', () => {
    let s = toDebate(startGame(NICKS, OPTS, 'e4-silent'), T0 + 1_000);
    s = timeoutRest(s);
    const d = s.round!.debate!;
    const card = caseOf(s);
    expect(d.lines.length).toBe(TURN_COUNT);
    expect(d.lines.every((l) => l.auto)).toBe(true);
    expect(d.manualLines).toEqual({ A: 0, B: 0 });
    const neutralIds = new Set([card.neutralQuestion.A, card.neutralQuestion.B]);
    const bySeq = new Map(d.lines.map((l) => [l.seq, l]));
    for (const l of d.lines) {
      if (l.kind === 'question') expect(neutralIds.has(l.questionId!)).toBe(true);
      if (l.kind === 'answer') {
        const q = bySeq.get(l.answersSeq!)!;
        expect(q.kind).toBe('question');
        expect(l.text).toBe(answerFor(card, truthOf(s), q.questionId!));
      }
      if (l.kind === 'silence') expect(l.sworn).toBe(false);
      expect(l.sworn).toBe(l.kind === 'question' || l.kind === 'answer');
    }
    const answers = d.lines.filter((l) => l.kind === 'answer').length;
    const questions = d.lines.filter((l) => l.kind === 'question').length;
    expect(answers).toBe(questions);
    expect(d.queues).toEqual({ A: [], B: [] });
    expect(s.round!.unrankedReason).toBe('no-manual-line');
  });
});

describe('E4 · 사용자 인식 글자 수의 우회 (검수 발견)', () => {
  it('[결함] 한글 자모 겹침(초성 30개 + 중성 1개, 화면에 31자처럼 보임)이 1글자로 세어져 15자 제한을 우회한다', () => {
    const line = '\u{110F}'.repeat(30) + '\u{1161}'; // ᄏᄏᄏ…카 : 화면에는 ㅋ 30개 + 카
    // 브리프: "사용자 인식 글자 기준 … 15자". 화면에 31자처럼 보이는 줄은 15자 제한을 넘어야(또는 비정상 자모열로 거절돼야) 한다.
    const r = checkFreeLine(line);
    const accepted = r.ok && r.length <= FREE_LINE_MAX;
    expect(accepted, `length=${r.length}, ok=${r.ok}`).toBe(false);
  });
});

describe('E4 · 자유 줄 앞뒤 공백 계약 (브리프 불일치 수정 회귀)', () => {
  // 브리프: "자유 줄은 NFC 정규화·사용자 인식 글자 기준 공백과 부호 포함 15자"
  // 수정 전에는 앞뒤 공백을 잘라 낸 뒤 셌기 때문에 15자 본문 + 공백이 통과했다.
  const B13 = '설거지만 했어. 지갑은?'; // 13자
  it('15자 본문에 앞이나 뒤 공백을 붙여 우회 → 16자로 거절 (클라이언트·서버 동일)', () => {
    for (const raw of [` ${S15}`, `${S15} `, `\u{3000}${S15}`, `${S15}\u{A0}`]) {
      expect(graphemeLength(raw), JSON.stringify(raw)).toBe(16);
      expect(clientVerdict(raw)).toMatchObject({ ok: false, length: 16 });
      expect(serverVerdict(raw)).toEqual({ ok: false, code: 'text-too-long' });
    }
  });
  it('공백을 포함한 전체 길이가 정확히 15자 → 통과, 앞뒤 공백까지 그대로 저장되고 배역 뷰에도 그대로 간다', () => {
    for (const raw of [` ${B13} `, `  ${B13.slice(0, 12)} `, `${B13}  `, `\u{3000}${B13}\u{3000}`]) {
      expect(graphemeLength(raw), JSON.stringify(raw)).toBe(15);
      const cv = clientVerdict(raw);
      expect(cv).toMatchObject({ ok: true, length: 15, text: raw });
      expect(serverVerdict(raw)).toEqual({ ok: true, text: raw });
    }
    // 배역 뷰(상대가 보는 원문)에도 앞뒤 공백이 남는다
    const s = aFreeTurn();
    const n = submit(s, [{ kind: 'free', text: ` ${B13} ` }]);
    const lines = (view(n, seatOfRole(n, 'B')).round!.debate as RoleDebateView).lines;
    expect(lines.at(-1)!.text).toBe(` ${B13} `);
  });
  it('공백만 있는 입력은 계속 거절 (일반·전각·줄 없는 공백 모두)', () => {
    for (const raw of [' ', '   ', '\u{3000}\u{3000}', '\u{A0} \u{A0}']) {
      expect(checkFreeLine(raw)).toMatchObject({ ok: false, error: 'empty' });
      expect(clientVerdict(raw).ok).toBe(false);
      expect(serverVerdict(raw)).toEqual({ ok: false, code: 'text-empty' });
    }
  });
  it('줄바꿈·금지 제어문자·비정상 결합 문자는 앞뒤 공백과 무관하게 계속 거절', () => {
    expect(checkFreeLine(` ${B13}\n`)).toMatchObject({ ok: false, error: 'newline' });
    expect(checkFreeLine(` ${B13}\u{200B}`)).toMatchObject({ ok: false, error: 'control-char' });
    expect(checkFreeLine(` 응${'\u{301}'.repeat(20)} `)).toMatchObject({ ok: false, error: 'malformed' });
    expect(serverVerdict(` ${B13}\u{200B}`)).toEqual({ ok: false, code: 'text-control-char' });
  });
  it('닉네임·고정 질문 검사 정책은 그대로: 앞뒤 공백을 잘라 낸 뒤 센다 (클라이언트 checkText 기본 = 서버 닉네임 규칙)', () => {
    const nick12 = '가나다라마바사아자차카타'; // 12자
    const padded = `  ${nick12}  `;
    expect(checkText(padded, NICKNAME_MAX_GRAPHEMES)).toMatchObject({ ok: true, length: 12, text: nick12 });
    expect(normalizeNickname(padded)).toEqual({ ok: true, nickname: nick12 });
    expect(checkText(`${nick12}하`, NICKNAME_MAX_GRAPHEMES)).toMatchObject({ ok: false, error: 'too-long' });
    expect(normalizeNickname(`${nick12}하`).ok).toBe(false);
    // 고정 질문 문구 검사(콘텐츠)도 기본 방식 그대로
    for (const c of CASES) for (const q of c.questions) expect(checkText(q.text, 15).ok, q.id).toBe(true);
  });
});
