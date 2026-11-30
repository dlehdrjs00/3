/**
 * 빌더(자유 타이핑 없이 문장 완성): 표제어별 대표 활용형·조사 결합형, 무료 팔레트, 표제어 이름.
 * 모든 선택지는 실제로 analyze 해서 "그 표제어 ×1 + 무료"로 분석되는 것만 돌려준다(자기 검증).
 * 동형어 선택지는 그 표제어를 뜻으로 고른 상태(choicesFor)에서 검증한다.
 */
import type { Analysis, CompiledDict, FormOption, FreeCategoryId, MovingLexemeDef, SenseChoice } from '../contracts.ts';
import { analyze } from './analyze.ts';
import type { Engine } from './compile.ts';
import { attachEnding, eoForm } from './conjugate.ts';
import { finalClass } from './hangul.ts';

const MAX_OPTIONS = 12;

/** 분석 결과의 뜻 미선택 구간 중 lexemeId 가 후보인 곳을 그 뜻으로 고르는 선택 목록 */
export function choicesFor(analysis: Analysis, lexemeId: string): SenseChoice[] {
  return analysis.pendingSenses
    .filter((p) => p.candidates.some((c) => c.lexemeId === lexemeId))
    .map((p) => ({ start: p.start, end: p.end, surface: p.surface, lexemeId }));
}

/** 선택지 검증: 정확히 그 표제어 ×1, 나머지는 무료, 오류 없음 */
function validOption(dict: CompiledDict, surface: string, lexemeId: string): boolean {
  const first = analyze(surface, dict);
  const a = first.pendingSenses.length ? analyze(surface, dict, { choices: choicesFor(first, lexemeId) }) : first;
  return a.ok && a.canonical === surface && a.moves.length === 1 && a.moves[0].lexemeId === lexemeId && a.moves[0].count === 1;
}

function pickParticle(host: string, cons: string, vowel: string): string {
  return finalClass(host) === 'vowel' ? vowel : cons;
}

function nominalOptions(host: string, level: 'all' | 'limited' | 'none', copula: boolean): FormOption[] {
  const out: FormOption[] = [{ surface: host, label: '기본형' }];
  const add = (sfx: string, label: string): void => {
    out.push({ surface: host + sfx, label });
  };
  if (level === 'all') {
    const i = pickParticle(host, '이', '가');
    const eul = pickParticle(host, '을', '를');
    const eun = pickParticle(host, '은', '는');
    const rang = pickParticle(host, '이랑', '랑');
    add(i, `조사 -${i}`);
    add(eul, `조사 -${eul}`);
    add(eun, `조사 -${eun}`);
    add('도', '조사 -도');
    add('만', '조사 -만');
    add('에', '조사 -에');
    add('까지', '조사 -까지');
    add(rang, `조사 -${rang}`);
  } else if (level === 'limited') {
    const eun = pickParticle(host, '은', '는');
    add('도', '조사 -도');
    add('만', '조사 -만');
    add(eun, `조사 -${eun}`);
  }
  if (copula) {
    const ya = pickParticle(host, '이야', '야');
    const ye = pickParticle(host, '이에요', '예요');
    add(ya, `서술 -${ya}`);
    add(ye, `서술 -${ye}`);
  }
  return out;
}

function hadaRootOptions(root: string, hada: 'verb' | 'adj', eoHada: boolean): FormOption[] {
  const o: FormOption[] = [{ surface: root, label: '기본형' }];
  const add = (rest: string, label: string): void => {
    o.push({ surface: root + rest, label });
  };
  add('해', '반말');
  add('해요', '존댓말');
  add('했어', '과거');
  if (hada === 'verb') {
    add('할게', '약속');
    add('하자', '권유');
    add('할래', '물음');
    add('하지 마', '-지 마');
    add('해야 해', '-야 해');
    add('해 줘', '-어 줘');
    add('하고 싶어', '-고 싶어');
    add('이야', '서술 -이야');
    add(pickParticle(root, '을', '를'), `조사 -${pickParticle(root, '을', '를')}`);
  } else {
    add('하다', '기본형 -하다');
    add('한데', '-ㄴ데');
    add('하지', '-지');
    add('합니다', '-ㅂ니다');
    if (eoHada) add('해하지 마', '-어하지 마');
  }
  return o;
}

function verbOptions(dict: CompiledDict, lx: MovingLexemeDef): FormOption[] {
  const engine = dict.engine as Engine;
  const stem = lx.stem as string;
  const irr = lx.irregular;
  const by = (endingId: string): string | null => {
    const e = engine.rules.endings.find((x) => x.id === endingId);
    return e ? attachEnding(stem, irr, e) : null;
  };
  const o: FormOption[] = [];
  const add = (s: string | null, label: string, tail = ''): void => {
    if (s) o.push({ surface: s + tail, label });
  };
  if (lx.pos === 'verb') {
    add(by('eo'), '반말');
    add(by('eo-yo'), '존댓말');
    add(by('past-어'), '과거');
    add(by('jong-ㄹ게'), '약속');
    add(by('base-자'), '권유');
    add(by('jong-ㄹ래'), '물음');
    add(by('base-지'), '-지 마', ' 마');
    add(by('eo-ya'), '-야 해', ' 해');
    if (stem !== '주') add(by('eo'), '-어 줘', ' 줘');
    add(by('base-고'), '-고 싶어', ' 싶어');
    add(by('base-다'), '기본형');
    add(by('base-는'), '관형 -는');
  } else {
    add(by('eo'), '반말');
    add(by('eo-yo'), '존댓말');
    add(by('past-어'), '과거');
    add(by('jong-ㄴ'), '관형 -ㄴ');
    add(by('base-다'), '기본형');
    add(by('base-지'), '-지');
    add(by('eo-seo'), '-어서');
    add(by('eu-면'), '-면');
    add(by('formal-da'), '-습니다');
    if (lx.eoHada) {
      const eo = eoForm(stem, irr);
      add(`${eo}해`, '-어해');
      add(`${eo}하지 마`, '-어하지 마');
    }
    add(by('base-네'), '-네');
  }
  return o;
}

/** 빌더: 대표 활용형·조사 결합형(8~12개, 분석으로 검증된 것만) */
export function formOptions(dict: CompiledDict, lexemeId: string): FormOption[] {
  const lx = dict.moving.get(lexemeId);
  if (!lx) return [];
  const raw: FormOption[] = [];
  if (lx.stem) raw.push(...verbOptions(dict, lx));
  for (const f of lx.forms ?? []) {
    if (lx.hada) {
      raw.push(...hadaRootOptions(f, lx.hada, !!lx.eoHada));
    } else {
      const level = lx.particles ?? (lx.pos === 'noun' ? 'all' : 'none');
      const copula = lx.copula ?? lx.pos === 'noun';
      raw.push(...nominalOptions(f, level, copula));
    }
  }
  for (const x of lx.extra ?? []) raw.push({ surface: x, label: '등록 표면형' });
  const out: FormOption[] = [];
  const seen = new Set<string>();
  for (const opt of raw) {
    if (seen.has(opt.surface)) continue;
    seen.add(opt.surface);
    if (!validOption(dict, opt.surface, lexemeId)) continue;
    out.push(opt);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

const PALETTE_LABEL: Partial<Record<FreeCategoryId, string>> = {
  pronoun: '대명사',
  demonstrative: '지시어',
  interrogative: '의문어',
  functional: '하다·되다·있다·없다',
  response: '응답',
  negation: '부정',
  conjunction: '접속',
  progress: '진행 표현',
  chip: '응답칩',
  name: '배역명',
  number: '숫자·시각',
  punct: '문장부호',
};

/** 무료 팔레트(누르면 그대로 넣을 수 있는 무료 낱말). 단독으로 무료 분석되는 것만 */
export function freePalette(dict: CompiledDict): Array<{ cat: FreeCategoryId; label: string; items: string[] }> {
  const { A, B } = dict.def.roleNames;
  const vocative = (n: string): string => n + (finalClass(n) === 'vowel' ? '야' : '아');
  const groups: Array<[FreeCategoryId, string[]]> = [
    ['pronoun', ['나', '너', '우리', '내가', '네가', '나는', '너는', '나도', '너도', '날', '널', '저', '제가', '당신', '서로']],
    ['demonstrative', ['이거', '그거', '저거', '여기', '거기', '이리', '이렇게', '그렇게', '이런', '그런']],
    ['interrogative', ['뭐', '왜', '어디', '언제', '누구', '어떻게', '얼마나', '몇', '무슨']],
    ['functional', ['해', '했어', '할게', '하자', '돼', '됐어', '있어', '없어', '있잖아']],
    ['response', ['응', '어', '네', '예', '아니', '아니요', '그래', '음', '아']],
    ['negation', ['안', '못', '마', '말고', '않아', '아니야']],
    ['conjunction', ['그리고', '근데', '그래서', '그러니까', '하지만', '그래도', '그럼', '아니면', '또']],
    ['progress', ['오늘', '지금', '방금', '더', '정말', '진짜']],
    ['chip', [...(dict.engine as Engine).rules.chips]],
    ['name', [A, vocative(A), B, vocative(B)]],
    ['number', ['10시', '5분', '11:40']],
    ['punct', ['?', '!', '.', ',', '~', '…']],
  ];
  const out: Array<{ cat: FreeCategoryId; label: string; items: string[] }> = [];
  for (const [cat, items] of groups) {
    const kept = items.filter((it) => {
      const a = analyze(it, dict);
      return a.ok && a.moves.length === 0;
    });
    if (kept.length) out.push({ cat, label: PALETTE_LABEL[cat] ?? cat, items: kept });
  }
  return out;
}

/** 표제어 이름: 뜻 이름이 있으면 '사과(과일)', 없으면 '[사랑]' */
export function lexemeLabel(dict: CompiledDict, lexemeId: string): string {
  const lx = dict.moving.get(lexemeId);
  if (!lx) return lexemeId;
  return lx.senseLabel ? `${lx.headword}(${lx.senseLabel})` : `[${lx.headword}]`;
}
