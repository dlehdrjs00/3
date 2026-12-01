/**
 * 규칙 적합성 검토 — 자유 줄 15자(NFC·사용자 인식 글자·공백·부호 포함), 줄바꿈·숨은 제어문자 거절,
 * 고정 질문 15자, 클라이언트·서버 같은 함수(E4)
 * 기준: docs/original-brief.md '공방 규칙' 둘째 문단, E4 / SPEC 3.2
 */
import { describe, expect, it } from 'vitest';
import * as clientSafe from '@de/devils-edit/client-safe';
import { FREE_LINE_MAX, QUESTION_MAX } from '../../packages/devils-edit/src/config';
import { CASES } from '../../packages/devils-edit/src/content/index';
import { checkFreeLine, checkText, graphemeLength } from '../../packages/devils-edit/src/text';
import type { LineInput } from '../../packages/devils-edit/src/types';
import { T0, play, startGame, submitAt, submitReject, toDebate, wd } from './rules-helpers';

const F = (text: string): LineInput => ({ kind: 'free', text });

describe('E4: 15자 경계·조합형/분해형', () => {
  it("‘설거지만 했어. 지갑은 아냐’(공백·부호 포함 15자) 통과, 16자 거절", () => {
    const t15 = '설거지만 했어. 지갑은 아냐';
    expect(graphemeLength(t15)).toBe(15);
    expect(checkFreeLine(t15)).toMatchObject({ ok: true, length: 15 });
    expect(checkFreeLine(t15 + '!')).toMatchObject({ ok: false, error: 'too-long', length: 16 });
  });

  it('분해형(NFD) 입력도 NFC로 정규화되어 같은 길이·같은 저장 문자열', () => {
    const t15 = '설거지만 했어. 지갑은 아냐';
    const nfd = t15.normalize('NFD');
    expect(nfd.length).toBeGreaterThan(t15.length);
    const r = checkFreeLine(nfd);
    expect(r).toMatchObject({ ok: true, length: 15, text: t15 });
  });

  it('클라이언트(client-safe)와 서버가 같은 함수 — 양 끝에서 같은 길이', () => {
    expect(clientSafe.checkFreeLine).toBe(checkFreeLine);
    expect(clientSafe.graphemeLength).toBe(graphemeLength);
  });

  it('이모지·결합 문자도 사용자 인식 글자 1개로 센다', () => {
    expect(graphemeLength('\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}')).toBe(1);
    expect(graphemeLength('\u{1F44D}\u{1F3FD}')).toBe(1);
    expect(checkFreeLine('\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467} 가족')).toMatchObject({ ok: true, length: 4 });
  });

  it('엔진 경로: 16자·빈 줄·공백만 거절, 15자 통과(저장 문자열은 15자 이하)', () => {
    let s = toDebate(startGame(3, wd('wd-v1')), T0 + 1_000);
    s = play(s, [{ kind: 'question', questionId: 'wd-q1' }]);
    s = play(s, [{ kind: 'answer' }]);
    expect(submitReject(s, [F('설거지만 했어. 지갑은 아냐!')])).toBe('text-too-long');
    expect(submitReject(s, [F('')])).toBe('text-empty');
    expect(submitReject(s, [F('   ')])).toBe('text-empty');
    const x = submitAt(s, [F('설거지만 했어. 지갑은 아냐')]);
    expect(graphemeLength(x.round!.debate!.lines.at(-1)!.text)).toBe(15);
  });

  it('앞뒤 공백도 15자에 포함하고 그대로 보존한다 (검수 R8 → 브리프 계약에 맞춰 수정)', () => {
    // 수정 전: 앞뒤 공백을 잘라 낸 뒤 세어 ' ' + 15자가 통과했다
    expect(checkFreeLine(' 가나다라마바사아자차카타파하거')).toMatchObject({ ok: false, error: 'too-long', length: 16 });
    const r = checkFreeLine(' 가나다라마바사아자차카타파 ');
    expect(r).toMatchObject({ ok: true, length: FREE_LINE_MAX, text: ' 가나다라마바사아자차카타파 ' });
  });
});

describe('줄바꿈·숨은 제어문자 거절', () => {
  const newlines = ['a\nb', 'a\r\nb', 'a\rb', 'a\u{2028}b', 'a\u{2029}b', 'a\u{85}b', 'a\u{B}b', 'a\u{C}b'];
  it.each(newlines.map((t) => [JSON.stringify(t), t]))('줄바꿈 %s → newline', (_label, t) => {
    expect(checkFreeLine(t)).toMatchObject({ ok: false, error: 'newline' });
  });

  const hidden = [
    ['NUL', 'a\u{0}b'],
    ['BEL', 'a\u{7}b'],
    ['ESC', 'a\u{1B}b'],
    ['DEL', 'a\u{7F}b'],
    ['ZWSP', 'a\u{200B}b'],
    ['BOM', 'a\u{FEFF}b'],
    ['RLO', 'a\u{202E}b'],
    ['LRI', 'a\u{2066}b'],
    ['TAG', 'a\u{E0041}b'],
    ['사용자 정의 영역', 'a\u{E000}b'],
    ['한글 채움', '\u{3164}'],
    ['반각 한글 채움', '\u{FFA0}'],
    ['점자 빈칸', '\u{2800}'],
    ['단독 ZWJ', 'a\u{200D}b'],
    ['소프트 하이픈', 'a\u{AD}b'],
  ];
  it.each(hidden)('숨은 문자 %s → control-char', (_label, t) => {
    expect(checkFreeLine(t)).toMatchObject({ ok: false, error: 'control-char' });
  });

  // 보이지 않는 문자만으로 된 줄(또는 보이지 않는 문자를 끼운 줄)이 통과한다.
  // 브리프: "줄바꿈·숨은 제어문자는 거절" — 화면에 아무것도 안 보이는 '빈 것 같은 줄'이 선서 아닌 줄로 확정된다.
  const invisibleButAccepted = [
    ['변형 선택자 VS16만', '\u{FE0F}'],
    ['변형 선택자 VS1만', '\u{FE00}'],
    ['보충 변형 선택자만', '\u{E0100}'],
    ['크메르 숨은 모음만', '\u{17B4}'],
    ['몽골 자유 변형 선택자만', '\u{180B}'],
    ['결합 문자 결합자(CGJ) 끼움', 'a\u{034F}b'],
    ['짝 없는 대리 문자', 'a\u{D800}b'],
    ['미할당 코드 포인트', 'a\u{2065}b'],
  ];
  it.each(invisibleButAccepted)('[결함] 보이지 않는 문자 %s 는 거절되어야 한다', (_label, t) => {
    expect(checkFreeLine(t).ok).toBe(false);
  });
});

describe('고정 질문도 콘텐츠 검사에서 15자 이내', () => {
  it('세 사건의 모든 질문 문구가 15자 이내·줄바꿈/제어문자 없음·NFC', () => {
    for (const c of CASES) {
      for (const q of c.questions) {
        const r = checkText(q.text, QUESTION_MAX);
        expect(r.ok, `${c.id}/${q.id} '${q.text}'`).toBe(true);
        expect(q.text).toBe(q.text.normalize('NFC'));
        expect(graphemeLength(q.text)).toBeLessThanOrEqual(15);
      }
    }
  });
});
