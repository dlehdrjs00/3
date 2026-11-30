/**
 * 사건 카드 데이터 검증 (서버 전용 — 사건 카드를 다루므로 클라이언트에서 import 금지)
 *
 * validateCase(card)   : 한 사건의 오류 목록(한국어). 빈 배열이면 통과.
 * validateCases(cases) : 사건마다 { caseId, errors } (입력 순서대로 사건당 1개) + 사건 간 검사(사건 id·질문 id 중복).
 *
 * 검사 항목 (docs/original-brief.md '첫 1분과 사건 카드', docs/SPEC.md 1.2, types.ts 1절)
 *  - 기본: id·title·situation·배역 이름 A/B 비어 있지 않음, 표시 문장에 줄바꿈·숨은 제어문자 없음, 두 배역 이름이 다름
 *  - 사실: id 유일, 참/거짓 문장 비어 있지 않고 서로 다름, 줄바꿈·제어문자 없음
 *  - 쟁점: issues.A.role==='A', issues.B.role==='B', 문장 비어 있지 않음, factId 존재, 두 쟁점 사실이 서로 다름
 *  - 질문: 정확히 8개, id 유일, askedBy A·B 각 4개, 문구가 checkText(QUESTION_MAX) 통과(15자·줄바꿈·제어문자),
 *          문구가 이미 NFC·앞뒤 공백 없음, 문구 중복 없음, factId 존재, yesWhen boolean,
 *          자기 쟁점 사실을 자기가 묻지 않음, 배역마다 상대 쟁점 사실을 묻는 질문이 1개 이상
 *  - 중립 질문: A/B 모두 존재, askedBy 일치, 쟁점 사실(A·B 어느 쪽도)을 묻지 않음
 *  - 제약: 최소 3개, 종류·형식이 올바르고, 참조하는 사실이 존재, reason 비어 있지 않음
 *  - 변형: 4개 이상, id 유일, 모든 사실에 boolean 값(누락·여분 키 거부), 모든 제약 충족,
 *          쟁점 조합 TT/TF/FT/FF 각 1개 이상, 값이 완전히 같은 변형 중복 거부
 *  - 사과 판정 금지: 카드·변형 어디에도 apology/sorry/blame/guilty/fault 류 키가 없고, 문장에 '사과해야' 류 판정이 없음
 */
import { QUESTION_MAX } from '../config';
import { checkText, type TextError } from '../text';
import type { CaseCard, FactConstraint, FactLit, Role } from '../types';

export const QUESTION_COUNT = 8;
export const QUESTIONS_PER_ROLE = 4;
export const MIN_VARIANTS = 4;
export const MIN_CONSTRAINTS = 3;

export type IssueCombo = 'TT' | 'TF' | 'FT' | 'FF';
/** 쟁점 조합 4종: 첫 글자 = A 쟁점, 둘째 글자 = B 쟁점 (T 참 / F 거짓) */
export const ISSUE_COMBO_KEYS: readonly IssueCombo[] = ['TT', 'TF', 'FT', 'FF'];

export interface CaseValidationResult {
  caseId: string;
  errors: string[];
}

const ROLES: readonly Role[] = ['A', 'B'];
const CONSTRAINT_KINDS = new Set(['implies', 'atMostOne', 'atLeastOne']);
/** 길이 제한이 없는 표시 문장(상황·사실 문장 등)의 줄바꿈·제어문자 검사용 */
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

/* ───────────── 공용 보조 ───────────── */

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isNonEmptyString(x: unknown): x is string {
  return typeof x === 'string' && x.trim().length > 0;
}

function roleOther(r: Role): Role {
  return r === 'A' ? 'B' : 'A';
}

const TEXT_PROBLEM: Record<Exclude<TextError, 'too-long'>, string> = {
  empty: '비어 있습니다',
  newline: '줄바꿈이 들어 있습니다',
  'control-char': '숨은 제어문자가 들어 있습니다',
  malformed: '한 글자에 자모·기호를 비정상적으로 겹쳐 썼습니다',
};

/** 표시 문장 검사: 문제 있으면 한국어 설명, 없으면 null */
function displayTextProblem(raw: unknown): string | null {
  if (typeof raw !== 'string') return '문자열이 아닙니다';
  const r = checkText(raw, NO_LIMIT);
  if (r.ok) return null;
  return r.error === 'too-long' ? '너무 깁니다' : TEXT_PROBLEM[r.error];
}

/** 리터럴 성립 여부 */
export function litHolds(lit: FactLit, values: Record<string, boolean>): boolean {
  return values[lit.fact] === lit.value;
}

/** 제약 충족 여부 (값이 모두 boolean이라고 가정) */
export function constraintHolds(c: FactConstraint, values: Record<string, boolean>): boolean {
  switch (c.kind) {
    case 'implies':
      return !litHolds(c.if, values) || litHolds(c.then, values);
    case 'atMostOne':
      return c.lits.filter((l) => litHolds(l, values)).length <= 1;
    case 'atLeastOne':
      return c.lits.some((l) => litHolds(l, values));
    default:
      return false;
  }
}

/** 변형 값의 쟁점 조합 (쟁점 사실 값이 boolean이 아니면 null) */
export function issueComboOf(card: Pick<CaseCard, 'issues'>, values: Record<string, unknown>): IssueCombo | null {
  const a = values[card.issues.A.factId];
  const b = values[card.issues.B.factId];
  if (typeof a !== 'boolean' || typeof b !== 'boolean') return null;
  return `${a ? 'T' : 'F'}${b ? 'T' : 'F'}` as IssueCombo;
}

/* ───────────── 사과 판정 금지 ───────────── */

const APOLOGY_TOKENS = new Set([
  'sorry',
  'blame',
  'blamed',
  'blames',
  'blameworthy',
  'guilt',
  'guilty',
  'fault',
  'faults',
  'atfault',
  'culprit',
  'culprits',
  'wrongdoer',
  'responsible',
  'responsibility',
  'liable',
  'liability',
]);
const APOLOGY_KO_RE = /사과|책임|잘못/u;
/** 문장 속 사과 판정 ('누가 사과해야 하는지'를 정하는 말) */
const APOLOGY_SENTENCE_RE = /사과\s*(해야|할\s*사람|할\s*쪽|받아야|하기로)|apolog/iu;

/** 사과 판정 류 키인가 (camelCase·snake_case·kebab-case를 낱말로 나눠 비교 — 'default' 같은 낱말은 걸리지 않음) */
export function isApologyKey(key: string): boolean {
  const tokens = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9가-힣]+/u)
    .filter(Boolean);
  for (const t of tokens) {
    if (t.startsWith('apolog')) return true;
    if (APOLOGY_TOKENS.has(t)) return true;
    if (APOLOGY_KO_RE.test(t)) return true;
  }
  return false;
}

function scanApology(node: unknown, path: string, errors: string[], seen: Set<unknown>): void {
  if (typeof node === 'string') {
    if (APOLOGY_SENTENCE_RE.test(node)) {
      errors.push(`사과 판정 문구가 ${path}에 있습니다 — 누가 사과해야 하는지는 정해 두지 않습니다.`);
    }
    return;
  }
  if (typeof node !== 'object' || node === null || seen.has(node)) return;
  seen.add(node);
  if (Array.isArray(node)) {
    node.forEach((v, i) => scanApology(v, `${path}[${i}]`, errors, seen));
    return;
  }
  for (const [k, v] of Object.entries(node)) {
    const p = `${path}.${k}`;
    if (isApologyKey(k)) {
      errors.push(`사과 판정 키 ${p}가 있습니다 — 누가 사과해야 하는지는 사실표로 정하지 않습니다.`);
    }
    scanApology(v, p, errors, seen);
  }
}

/* ───────────── 한 사건 검증 ───────────── */

/** 제약 하나의 형식 검사. 올바르면 true (변형 검사에 사용) */
function checkConstraintShape(c: unknown, label: string, factIds: Set<string>, err: (m: string) => void): boolean {
  if (!isObj(c)) {
    err(`${label}: 객체가 아닙니다.`);
    return false;
  }
  let ok = true;
  const kind = c.kind;
  if (typeof kind !== 'string' || !CONSTRAINT_KINDS.has(kind)) {
    err(`${label}: 알 수 없는 종류 '${String(kind)}' (implies/atMostOne/atLeastOne 중 하나).`);
    return false;
  }
  if (!isNonEmptyString(c.reason)) {
    err(`${label}: reason(이유)이 비어 있습니다.`);
    ok = false;
  } else {
    const p = displayTextProblem(c.reason);
    if (p) {
      err(`${label}: reason에 ${p}.`);
      ok = false;
    }
  }
  const checkLit = (lit: unknown, where: string): boolean => {
    if (!isObj(lit)) {
      err(`${label}: ${where} 리터럴이 객체가 아닙니다.`);
      return false;
    }
    let litOk = true;
    if (typeof lit.fact !== 'string' || !factIds.has(lit.fact)) {
      err(`${label}: ${where}에서 없는 사실 '${String(lit.fact)}'를 참조합니다.`);
      litOk = false;
    }
    if (typeof lit.value !== 'boolean') {
      err(`${label}: ${where}의 value는 true/false여야 합니다.`);
      litOk = false;
    }
    return litOk;
  };
  if (kind === 'implies') {
    ok = checkLit(c.if, 'if') && ok;
    ok = checkLit(c.then, 'then') && ok;
  } else {
    if (!Array.isArray(c.lits) || c.lits.length < 2) {
      err(`${label}: lits는 리터럴 2개 이상의 배열이어야 합니다.`);
      return false;
    }
    c.lits.forEach((l, i) => {
      ok = checkLit(l, `lits[${i}]`) && ok;
    });
  }
  return ok;
}

export function validateCase(card: CaseCard): string[] {
  const errors: string[] = [];
  const err = (m: string) => {
    errors.push(m);
  };
  const k: unknown = card;
  if (!isObj(k)) return ['사건 카드가 객체가 아닙니다.'];

  /* 기본 정보 */
  const BASIC_LABEL = { id: ['사건 id', '가'], title: ['제목(title)', '이'], situation: ['공개 상황(situation)', '이'] } as const;
  for (const field of ['id', 'title', 'situation'] as const) {
    const [name, josa] = BASIC_LABEL[field];
    const v = k[field];
    if (!isNonEmptyString(v)) {
      err(`${name}${josa} 비어 있습니다.`);
      continue;
    }
    const p = displayTextProblem(v);
    if (p) err(`${name}에 ${p}.`);
  }
  if (typeof k.id === 'string' && k.id !== k.id.trim()) err('id에 앞뒤 공백이 있습니다.');

  const chars = k.characters;
  if (!isObj(chars)) {
    err('배역 이름(characters)이 없습니다.');
  } else {
    for (const r of ROLES) {
      const name = chars[r];
      if (!isNonEmptyString(name)) {
        err(`배역 ${r}의 이름이 비어 있습니다.`);
        continue;
      }
      const p = displayTextProblem(name);
      if (p) err(`배역 ${r}의 이름에 ${p}.`);
    }
    if (isNonEmptyString(chars.A) && chars.A.trim() === String(chars.B ?? '').trim()) {
      err('두 배역의 이름이 같습니다.');
    }
  }

  /* 사실 */
  const factIds = new Set<string>();
  const factOrder: string[] = [];
  if (!Array.isArray(k.facts) || k.facts.length === 0) {
    err('사실 목록(facts)이 비어 있거나 배열이 아닙니다.');
  } else {
    k.facts.forEach((f: unknown, i: number) => {
      if (!isObj(f)) {
        err(`사실 #${i + 1}: 객체가 아닙니다.`);
        return;
      }
      const label = isNonEmptyString(f.id) ? `사실 ${f.id}` : `사실 #${i + 1}`;
      if (!isNonEmptyString(f.id)) {
        err(`${label}: id가 비어 있습니다.`);
      } else if (factIds.has(f.id)) {
        err(`사실 id '${f.id}'가 중복됩니다.`);
      } else {
        factIds.add(f.id);
        factOrder.push(f.id);
      }
      for (const field of ['trueText', 'falseText'] as const) {
        const name = field === 'trueText' ? '참 문장(trueText)' : '거짓 문장(falseText)';
        const v = f[field];
        if (!isNonEmptyString(v)) {
          err(`${label}: ${name}이 비어 있습니다.`);
          continue;
        }
        const p = displayTextProblem(v);
        if (p) err(`${label}: ${name}에 ${p}.`);
      }
      if (isNonEmptyString(f.trueText) && typeof f.falseText === 'string' && f.trueText.trim() === f.falseText.trim()) {
        err(`${label}: 참 문장과 거짓 문장이 같습니다.`);
      }
    });
  }

  /* 쟁점 */
  const issueFact: Partial<Record<Role, string>> = {};
  const issues = k.issues;
  if (!isObj(issues)) {
    err('쟁점(issues)이 없습니다.');
  } else {
    for (const r of ROLES) {
      const is = issues[r];
      if (!isObj(is)) {
        err(`쟁점 ${r}가 없습니다.`);
        continue;
      }
      if (is.role !== r) err(`쟁점 ${r}: role이 '${r}'여야 합니다(현재 '${String(is.role)}').`);
      if (!isNonEmptyString(is.text)) {
        err(`쟁점 ${r}: 문장이 비어 있습니다.`);
      } else {
        const p = displayTextProblem(is.text);
        if (p) err(`쟁점 ${r}: 문장에 ${p}.`);
      }
      if (typeof is.factId !== 'string' || !factIds.has(is.factId)) {
        err(`쟁점 ${r}: 사실 '${String(is.factId)}'가 사실 목록에 없습니다.`);
      } else {
        issueFact[r] = is.factId;
      }
    }
    if (issueFact.A !== undefined && issueFact.A === issueFact.B) {
      err(`두 쟁점이 같은 사실(${issueFact.A})을 가리킵니다.`);
    }
  }
  const issueFactSet = new Set(Object.values(issueFact));

  /* 질문 */
  const qById = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(k.questions)) {
    err('질문 목록(questions)이 배열이 아닙니다.');
  } else {
    const qs = k.questions as unknown[];
    if (qs.length !== QUESTION_COUNT) err(`질문은 정확히 ${QUESTION_COUNT}개여야 합니다(현재 ${qs.length}개).`);
    const perRole: Record<Role, number> = { A: 0, B: 0 };
    const askOpponentIssue: Record<Role, boolean> = { A: false, B: false };
    const textOwner = new Map<string, string>();
    qs.forEach((q, i) => {
      if (!isObj(q)) {
        err(`질문 #${i + 1}: 객체가 아닙니다.`);
        return;
      }
      const label = isNonEmptyString(q.id) ? `질문 ${q.id}` : `질문 #${i + 1}`;
      if (!isNonEmptyString(q.id)) {
        err(`${label}: id가 비어 있습니다.`);
      } else if (qById.has(q.id)) {
        err(`질문 id '${q.id}'가 중복됩니다.`);
      } else {
        qById.set(q.id, q);
      }

      const askedBy = q.askedBy;
      const validRole = askedBy === 'A' || askedBy === 'B';
      if (!validRole) err(`${label}: askedBy는 'A' 또는 'B'여야 합니다(현재 '${String(askedBy)}').`);
      else perRole[askedBy] += 1;

      if (typeof q.text !== 'string') {
        err(`${label}: 문구가 문자열이 아닙니다.`);
      } else {
        const r = checkText(q.text, QUESTION_MAX);
        if (!r.ok) {
          if (r.error === 'too-long') err(`${label}: 문구가 ${QUESTION_MAX}자를 넘습니다(${r.length}자) — '${r.text}'.`);
          else if (r.error === 'empty') err(`${label}: 문구가 비어 있습니다.`);
          else err(`${label}: 문구에 ${TEXT_PROBLEM[r.error]}.`);
        } else {
          if (r.text !== q.text) err(`${label}: 문구에 앞뒤 공백이 있거나 NFC 정규화되지 않았습니다.`);
          const prev = textOwner.get(r.text);
          if (prev !== undefined) err(`${label}: 문구 '${r.text}'가 ${prev}의 문구와 같습니다(중복).`);
          else textOwner.set(r.text, label);
        }
      }

      if (typeof q.factId !== 'string' || !factIds.has(q.factId)) {
        err(`${label}: 사실 '${String(q.factId)}'가 사실 목록에 없습니다.`);
      } else if (validRole) {
        if (issueFact[askedBy] !== undefined && q.factId === issueFact[askedBy]) {
          err(`${label}: 배역 ${askedBy}가 자기 쟁점 사실(${q.factId})을 묻습니다 — 자기 쟁점은 상대만 물을 수 있습니다.`);
        }
        if (q.factId === issueFact[roleOther(askedBy)]) askOpponentIssue[askedBy] = true;
      }
      if (typeof q.yesWhen !== 'boolean') err(`${label}: yesWhen은 true/false여야 합니다.`);
    });
    for (const r of ROLES) {
      if (perRole[r] !== QUESTIONS_PER_ROLE) {
        err(`배역 ${r}의 질문은 ${QUESTIONS_PER_ROLE}개여야 합니다(현재 ${perRole[r]}개).`);
      }
      const opp = issueFact[roleOther(r)];
      if (opp !== undefined && !askOpponentIssue[r]) {
        err(`배역 ${r}의 질문 중 상대 쟁점 사실(${opp})을 묻는 질문이 없습니다.`);
      }
    }
  }

  /* 중립 질문 */
  const nq = k.neutralQuestion;
  if (!isObj(nq)) {
    err('중립 질문(neutralQuestion)이 없습니다.');
  } else {
    for (const r of ROLES) {
      const id = nq[r];
      const q = typeof id === 'string' ? qById.get(id) : undefined;
      if (!q) {
        err(`중립 질문 ${r}: 질문 '${String(id)}'가 질문 목록에 없습니다.`);
        continue;
      }
      if (q.askedBy !== r) err(`중립 질문 ${r}: '${id}'는 배역 ${String(q.askedBy)}의 질문입니다.`);
      if (typeof q.factId === 'string' && issueFactSet.has(q.factId)) {
        err(`중립 질문 ${r}: '${id}'가 쟁점 사실(${q.factId})을 직접 묻습니다.`);
      }
    }
  }

  /* 제약 */
  const usable: FactConstraint[] = [];
  if (!Array.isArray(k.constraints)) {
    err('제약 목록(constraints)이 배열이 아닙니다.');
  } else {
    if (k.constraints.length < MIN_CONSTRAINTS) {
      err(`제약은 최소 ${MIN_CONSTRAINTS}개여야 합니다(현재 ${k.constraints.length}개).`);
    }
    k.constraints.forEach((c: unknown, i: number) => {
      if (checkConstraintShape(c, `제약 #${i + 1}`, factIds, err)) usable.push(c as FactConstraint);
    });
  }

  /* 변형 */
  if (!Array.isArray(k.variants)) {
    err('변형 목록(variants)이 배열이 아닙니다.');
  } else {
    const vs = k.variants as unknown[];
    if (vs.length < MIN_VARIANTS) err(`변형은 최소 ${MIN_VARIANTS}개여야 합니다(현재 ${vs.length}개).`);
    const variantIds = new Set<string>();
    const signatures = new Map<string, string>();
    const comboCount: Record<IssueCombo, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
    vs.forEach((v, i) => {
      if (!isObj(v)) {
        err(`변형 #${i + 1}: 객체가 아닙니다.`);
        return;
      }
      const name = isNonEmptyString(v.id) ? v.id : `#${i + 1}`;
      const label = `변형 ${name}`;
      if (!isNonEmptyString(v.id)) err(`${label}: id가 비어 있습니다.`);
      else if (variantIds.has(v.id)) err(`변형 id '${v.id}'가 중복됩니다.`);
      else variantIds.add(v.id);

      if (v.note !== undefined && typeof v.note !== 'string') err(`${label}: note는 문자열이어야 합니다.`);

      const values = v.values;
      if (!isObj(values)) {
        err(`${label}: values가 객체가 아닙니다.`);
        return;
      }
      let complete = true;
      for (const f of factOrder) {
        if (!Object.prototype.hasOwnProperty.call(values, f)) {
          err(`${label}: 사실 '${f}'의 값이 없습니다(누락).`);
          complete = false;
        } else if (typeof values[f] !== 'boolean') {
          err(`${label}: 사실 '${f}'의 값이 true/false가 아닙니다.`);
          complete = false;
        }
      }
      for (const key of Object.keys(values)) {
        if (!factIds.has(key)) err(`${label}: 사실 목록에 없는 키 '${key}'가 있습니다(여분).`);
      }
      if (!complete) return;
      const vals = values as Record<string, boolean>;

      for (const c of usable) {
        if (!constraintHolds(c, vals)) err(`${label}: 제약 위반 — ${c.reason}`);
      }

      if (issueFact.A !== undefined && issueFact.B !== undefined) {
        const combo = `${vals[issueFact.A] ? 'T' : 'F'}${vals[issueFact.B] ? 'T' : 'F'}` as IssueCombo;
        comboCount[combo] += 1;
      }

      const sig = factOrder.map((f) => (vals[f] ? 'T' : 'F')).join('');
      const prev = signatures.get(sig);
      if (prev !== undefined) err(`${label}: 변형 ${prev}의 사실 값과 완전히 같습니다(중복).`);
      else signatures.set(sig, name);
    });
    if (issueFact.A !== undefined && issueFact.B !== undefined) {
      for (const combo of ISSUE_COMBO_KEYS) {
        if (comboCount[combo] === 0) {
          const a = combo[0] === 'T' ? '참' : '거짓';
          const b = combo[1] === 'T' ? '참' : '거짓';
          err(`쟁점 조합 ${combo}(A ${a}·B ${b}) 변형이 없습니다.`);
        }
      }
    }
  }

  /* 사과 판정 금지 */
  scanApology(k, 'card', errors, new Set());

  return errors;
}

/* ───────────── 여러 사건 검증 ───────────── */

/** 사건마다 결과 1개(입력 순서). 사건 간 검사: 사건 id 중복, 질문 id 중복. 모든 errors가 비면 통과. */
export function validateCases(cases: CaseCard[]): CaseValidationResult[] {
  const list: unknown[] = Array.isArray(cases) ? cases : [];
  const caseIdOf = (c: unknown): string => (isObj(c) && isNonEmptyString(c.id) ? c.id : '(id 없음)');
  const results: CaseValidationResult[] = list.map((c) => ({ caseId: caseIdOf(c), errors: validateCase(c as CaseCard) }));

  const firstIndex = new Map<string, number>();
  list.forEach((c, i) => {
    if (!isObj(c) || !isNonEmptyString(c.id)) return;
    const prev = firstIndex.get(c.id);
    if (prev !== undefined) results[i]!.errors.push(`사건 id '${c.id}'가 중복됩니다(${prev + 1}번째 사건과 같음).`);
    else firstIndex.set(c.id, i);
  });

  const questionOwner = new Map<string, number>();
  list.forEach((c, i) => {
    if (!isObj(c) || !Array.isArray(c.questions)) return;
    const local = new Set<string>();
    for (const q of c.questions as unknown[]) {
      if (!isObj(q) || !isNonEmptyString(q.id) || local.has(q.id)) continue;
      local.add(q.id);
      const owner = questionOwner.get(q.id);
      if (owner !== undefined) {
        results[i]!.errors.push(`질문 id '${q.id}'가 ${owner + 1}번째 사건 '${caseIdOf(list[owner])}'에도 있습니다(사건 간 중복).`);
      } else {
        questionOwner.set(q.id, i);
      }
    }
  });

  return results;
}

/** 오류가 하나라도 있으면 true */
export function hasCaseErrors(results: readonly CaseValidationResult[]): boolean {
  return results.some((r) => r.errors.length > 0);
}

/** 서버 시작 등에서 쓰는 단언: 오류가 있으면 사건별 오류를 모아 throw */
export function assertValidCases(cases: CaseCard[]): void {
  const results = validateCases(cases);
  if (!hasCaseErrors(results)) return;
  const lines = results.filter((r) => r.errors.length > 0).flatMap((r) => r.errors.map((e) => `[${r.caseId}] ${e}`));
  throw new Error(`사건 카드 검증 실패:\n${lines.join('\n')}`);
}
