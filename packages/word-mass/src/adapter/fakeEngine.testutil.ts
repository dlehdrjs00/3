/**
 * 테스트 전용 가짜 사전·가짜 분석기(실제 언어 엔진과 무관).
 * 어댑터·서버 테스트가 언어 엔진 구현 없이 원장·방 규칙만 검증할 수 있게 한다.
 *
 * 규칙(단순):
 *  - 정규화: 제로폭 문자 제거, 공백류 연속 → 공백 하나, 앞뒤 공백 제거
 *  - 공백으로 나눈 토큰의 끝 문장부호(?!.,~)는 punct
 *  - 로마자가 섞인 토큰은 FOREIGN 오류
 *  - 사전 표(engine.table)에 있으면 이동(값이 배열이면 동형어 → 뜻 선택 필요), 없으면 무료
 */
import {
  MAX_TEXT_LEN,
  type Analysis,
  type AnalysisError,
  type AnalyzeOptions,
  type CompiledDict,
  type DictDef,
  type Morph,
  type MovingLexemeDef,
  type PendingSense,
  type SenseChoice,
} from '../contracts.ts';
import { normalizeMoves } from '../ledger/pure.ts';

export interface FakeEngine {
  /** 표면형 → 이동 표제어 id(배열이면 동형어 후보) */
  table: Record<string, string | string[]>;
}

export const FAKE_V1_TABLE: Record<string, string | string[]> = {
  저녁: '저녁',
  먹었어: '먹다',
  먹자: '먹다',
  먹어: '먹다',
  사랑해: '사랑',
  사랑: '사랑',
  기다려: '기다리다',
  미안해: '미안',
  사과: ['사과#과일', '사과하다'],
  사과할게: '사과하다',
};

const LEXEMES: Record<string, Omit<MovingLexemeDef, 'id' | 'examples'>> = {
  저녁: { headword: '저녁', gloss: '해가 질 무렵의 끼니', pos: 'noun' },
  먹다: { headword: '먹다', gloss: '음식을 입으로 넘기다', pos: 'verb' },
  사랑: { headword: '사랑', gloss: '아끼고 그리워하는 마음', pos: 'noun' },
  기다리다: { headword: '기다리다', gloss: '올 때까지 머물다', pos: 'verb' },
  미안: { headword: '미안', gloss: '남에게 대하여 마음이 편치 못함', pos: 'noun' },
  '사과#과일': { headword: '사과', senseLabel: '과일', gloss: '사과나무의 열매', pos: 'noun' },
  사과하다: { headword: '사과', senseLabel: '사과 행위', gloss: '잘못을 빌다', pos: 'verb' },
  진짜: { headword: '진짜', gloss: '참으로', pos: 'adv' },
};

/** 가짜 컴파일 사전. table에 나온 표제어만 이동 표제어가 된다 */
export function makeFakeDict(
  version = 'fake-1',
  table: Record<string, string | string[]> = FAKE_V1_TABLE,
  rulesVersion = 'fake-rules-1',
): CompiledDict {
  const ids = new Set<string>();
  for (const v of Object.values(table)) for (const id of Array.isArray(v) ? v : [v]) ids.add(id);
  const movingIds = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const moving = new Map<string, MovingLexemeDef>();
  for (const id of movingIds) {
    const base = LEXEMES[id] ?? { headword: id, gloss: id, pos: 'noun' as const };
    moving.set(id, { id, ...base, examples: [id] });
  }
  const def: DictDef = {
    version,
    rulesVersion,
    roleNames: { A: '서진', B: '하람' },
    moving: [...moving.values()],
    free: [],
    freePolicy: { version: 'fake-free-1', categories: [], notes: [] },
    cards: [],
    practice: { durationMs: 60_000, turns: [] },
  };
  const engine: FakeEngine = { table };
  return { version, rulesVersion, def, movingIds, moving, engine };
}

const ZW = /[\u200b-\u200f\ufeff]/g;

export function fakeAnalyze(text: string, dict: CompiledDict, opts?: AnalyzeOptions): Analysis {
  const table = (dict.engine as FakeEngine).table;
  const notices: Analysis['notices'] = [];
  let canonical = text;
  const noZw = canonical.replace(ZW, '');
  if (noZw !== canonical) notices.push('INVISIBLE_REMOVED');
  canonical = noZw;
  const ws = canonical.replace(/\s+/g, ' ').trim();
  if (ws !== canonical) notices.push('WHITESPACE_COLLAPSED');
  canonical = ws;

  const base = {
    dictVersion: dict.version,
    rulesVersion: dict.rulesVersion,
    input: text,
    canonical,
    notices,
  };
  if (canonical.length === 0) {
    return {
      ...base,
      morphs: [],
      errors: [{ code: 'EMPTY', start: 0, end: 0, surface: '', message: '보낼 내용이 없어요.', suggestions: [] }],
      pendingSenses: [],
      invalidChoices: [],
      moves: [],
      ok: false,
    };
  }
  if (canonical.length > MAX_TEXT_LEN) {
    return {
      ...base,
      morphs: [{ start: 0, end: canonical.length, surface: canonical, kind: 'error' }],
      errors: [
        {
          code: 'TOO_LONG',
          start: 0,
          end: canonical.length,
          surface: canonical,
          message: '너무 길어요.',
          suggestions: [],
        },
      ],
      pendingSenses: [],
      invalidChoices: [],
      moves: [],
      ok: false,
    };
  }

  const choices: SenseChoice[] = opts?.choices ?? [];
  const usedChoice = new Set<number>();
  const morphs: Morph[] = [];
  const errors: AnalysisError[] = [];
  const pendingSenses: PendingSense[] = [];
  const invalidChoices: SenseChoice[] = [];
  const moves: Array<{ lexemeId: string; count: number }> = [];

  let i = 0;
  while (i < canonical.length) {
    if (canonical[i] === ' ') {
      morphs.push({ start: i, end: i + 1, surface: ' ', kind: 'space' });
      i++;
      continue;
    }
    let j = i;
    while (j < canonical.length && canonical[j] !== ' ') j++;
    const token = canonical.slice(i, j);
    const m = /[?!.,~]+$/.exec(token);
    const coreEnd = m ? j - m[0].length : j;
    const core = canonical.slice(i, coreEnd);
    if (core.length > 0) {
      const start = i;
      const end = coreEnd;
      if (/[A-Za-z]/.test(core)) {
        morphs.push({ start, end, surface: core, kind: 'error' });
        errors.push({
          code: 'FOREIGN',
          start,
          end,
          surface: core,
          message: '외국 문자는 쓸 수 없어요.',
          suggestions: [],
        });
      } else if (Object.prototype.hasOwnProperty.call(table, core)) {
        const entry = table[core];
        if (Array.isArray(entry)) {
          const idx = choices.findIndex((c) => c.start === start && c.end === end);
          const choice = idx >= 0 ? choices[idx] : undefined;
          if (idx >= 0) usedChoice.add(idx);
          if (choice && choice.surface === core && entry.includes(choice.lexemeId)) {
            morphs.push({ start, end, surface: core, kind: 'move', lexemeId: choice.lexemeId, candidates: [...entry] });
            moves.push({ lexemeId: choice.lexemeId, count: 1 });
          } else {
            if (choice) invalidChoices.push(choice);
            morphs.push({ start, end, surface: core, kind: 'ambiguous', candidates: [...entry] });
            pendingSenses.push({
              start,
              end,
              surface: core,
              candidates: entry.map((id) => ({ lexemeId: id, label: dict.moving.get(id)?.senseLabel ?? id })),
            });
          }
        } else {
          morphs.push({ start, end, surface: core, kind: 'move', lexemeId: entry });
          moves.push({ lexemeId: entry, count: 1 });
        }
      } else {
        morphs.push({ start, end, surface: core, kind: 'free', freeCat: 'progress' });
      }
    }
    if (m) morphs.push({ start: coreEnd, end: j, surface: m[0], kind: 'punct', freeCat: 'punct' });
    i = j;
  }
  choices.forEach((c, idx) => {
    if (!usedChoice.has(idx)) invalidChoices.push(c);
  });
  return {
    ...base,
    morphs,
    errors,
    pendingSenses,
    invalidChoices,
    moves: normalizeMoves(moves),
    ok: errors.length === 0 && pendingSenses.length === 0 && invalidChoices.length === 0,
  };
}

/** 미리보기(클라이언트가 보여 줄 이동 내역)를 가짜 분석기로 만든다 */
export function fakePreview(text: string, dict: CompiledDict, choices: SenseChoice[] = []) {
  const a = fakeAnalyze(text, dict, { choices });
  return { canonical: a.canonical, moves: a.moves };
}

/** 가짜 시계 */
export class FakeClock {
  constructor(public t = Date.UTC(2026, 10, 30, 12, 0, 0)) {}
  now(): number {
    return this.t;
  }
  advance(ms: number): void {
    this.t += ms;
  }
}

/** 고정 시드 난수(mulberry32) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 고정 시드 바이트 난수(room-core random 주입용) */
export function seededBytes(seed: number): (n: number) => Uint8Array {
  const r = mulberry32(seed);
  return (n) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.floor(r() * 256);
    return out;
  };
}
