/**
 * 사건 카드 검증 보고 (npm run validate:content = tsx packages/devils-edit/src/content/cli.ts)
 *
 * 사건별로 통과/오류, 질문 글자 수 표, 사실표·변형 표, 제약을 사람이 읽기 좋게 출력한다.
 * 오류가 하나라도 있으면 종료 코드 1.
 */
import { QUESTION_MAX } from '../config';
import { graphemeLength } from '../text';
import type { CaseCard, FactConstraint, FactLit } from '../types';
import { CASES, DEFAULT_CASE_ORDER } from './index';
import { constraintHolds, ISSUE_COMBO_KEYS, issueComboOf, validateCases, type IssueCombo } from './validate';

/* ───────────── 표 출력 보조 (한글 등 전각 글자는 2칸으로 센다) ───────────── */

const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });

function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6)
  );
}

function displayWidth(s: string): number {
  let w = 0;
  for (const { segment } of segmenter.segment(s)) w += isWide(segment.codePointAt(0) ?? 0) ? 2 : 1;
  return w;
}

function pad(s: string, width: number): string {
  return s + ' '.repeat(Math.max(0, width - displayWidth(s)));
}

function table(header: string[], rows: string[][]): string {
  const widths = header.map((h, i) => Math.max(displayWidth(h), ...rows.map((r) => displayWidth(r[i] ?? ''))));
  const line = (cells: string[]) => '  │ ' + cells.map((c, i) => pad(c, widths[i]!)).join(' │ ') + ' │';
  const rule = (l: string, m: string, r: string) => '  ' + l + widths.map((w) => '─'.repeat(w + 2)).join(m) + r;
  return [rule('┌', '┬', '┐'), line(header), rule('├', '┼', '┤'), ...rows.map(line), rule('└', '┴', '┘')].join('\n');
}

const tf = (v: unknown) => (v === true ? 'T' : v === false ? 'F' : '?');

function litText(l: FactLit): string {
  return `${l.fact}=${tf(l.value)}`;
}

function constraintText(c: FactConstraint): string {
  switch (c.kind) {
    case 'implies':
      return `${litText(c.if)} ⇒ ${litText(c.then)}`;
    case 'atMostOne':
      return `많아야 하나: ${c.lits.map(litText).join(', ')}`;
    case 'atLeastOne':
      return `적어도 하나: ${c.lits.map(litText).join(', ')}`;
    default:
      return JSON.stringify(c);
  }
}

/* ───────────── 사건별 보고 ───────────── */

function report(card: CaseCard, errors: string[]): void {
  const ok = errors.length === 0;
  console.log('');
  console.log(`■ ${card.title ?? '(제목 없음)'} [${card.id ?? '?'}] — ${ok ? '통과' : `오류 ${errors.length}건`}`);
  console.log(`  배역: A ${card.characters?.A ?? '?'} / B ${card.characters?.B ?? '?'}`);
  console.log(`  쟁점 A: ${card.issues?.A?.text ?? '?'} (${card.issues?.A?.factId ?? '?'})`);
  console.log(`  쟁점 B: ${card.issues?.B?.text ?? '?'} (${card.issues?.B?.factId ?? '?'})`);

  if (!ok) {
    console.log('  오류:');
    for (const e of errors) console.log(`   ✗ ${e}`);
  }

  const issueFacts = new Set([card.issues?.A?.factId, card.issues?.B?.factId]);
  const questions = Array.isArray(card.questions) ? card.questions : [];
  console.log('');
  console.log(`  질문 (${questions.length}개, 최대 ${QUESTION_MAX}자 — 공백·부호 포함 사용자 인식 글자 수)`);
  console.log(
    table(
      ['id', '묻는 사람', '글자', '문구', '답 근거 사실', '응 조건', '비고'],
      questions.map((q) => {
        const len = typeof q.text === 'string' ? graphemeLength(q.text) : 0;
        const notes: string[] = [];
        if (card.neutralQuestion?.A === q.id || card.neutralQuestion?.B === q.id) notes.push('중립');
        if (issueFacts.has(q.factId)) notes.push('쟁점');
        if (len > QUESTION_MAX) notes.push('초과!');
        const asker = q.askedBy === 'A' || q.askedBy === 'B' ? `${q.askedBy} ${card.characters?.[q.askedBy] ?? ''}` : String(q.askedBy);
        return [q.id, asker, String(len), String(q.text), q.factId, tf(q.yesWhen), notes.join('·')];
      }),
    ),
  );

  const facts = Array.isArray(card.facts) ? card.facts : [];
  const variants = Array.isArray(card.variants) ? card.variants : [];
  const constraints = Array.isArray(card.constraints) ? card.constraints : [];
  console.log('');
  console.log(`  사실표 변형 (${variants.length}개)`);
  console.log(
    table(
      ['사실', ...variants.map((v) => v.id)],
      [
        ...facts.map((f) => [issueFacts.has(f.id) ? `${f.id} (쟁점)` : f.id, ...variants.map((v) => tf(v.values?.[f.id]))]),
        ['조합', ...variants.map((v) => (v.values && card.issues ? issueComboOf(card, v.values) ?? '?' : '?'))],
        [
          '제약',
          ...variants.map((v) => {
            if (!v.values) return '?';
            const bad = constraints.filter((c) => {
              try {
                return !constraintHolds(c, v.values);
              } catch {
                return true;
              }
            }).length;
            return bad === 0 ? 'OK' : `✗${bad}`;
          }),
        ],
      ],
    ),
  );
  if (card.issues && variants.length > 0) {
    const count: Record<IssueCombo, number> = { TT: 0, TF: 0, FT: 0, FF: 0 };
    for (const v of variants) {
      const combo = v.values ? issueComboOf(card, v.values) : null;
      if (combo) count[combo] += 1;
    }
    console.log(`  쟁점 조합 분포: ${ISSUE_COMBO_KEYS.map((k) => `${k} ${count[k]}`).join(' · ')}`);
  }

  console.log('');
  console.log(`  제약 (${constraints.length}개)`);
  constraints.forEach((c, i) => console.log(`   ${i + 1}. ${constraintText(c)} — ${c.reason}`));
}

/* ───────────── 실행 ───────────── */

function main(): void {
  console.log('《악마의 편집》 사건 카드 검증');
  const results = validateCases(CASES);
  CASES.forEach((card, i) => report(card, results[i]?.errors ?? []));

  // 등록 순서 검사: CASES 순서 = DEFAULT_CASE_ORDER
  const registry: string[] = [];
  const ids = CASES.map((c) => c.id);
  if (ids.join(',') !== DEFAULT_CASE_ORDER.join(',')) {
    registry.push(`CASES 순서(${ids.join(', ')})가 DEFAULT_CASE_ORDER(${DEFAULT_CASE_ORDER.join(', ')})와 다릅니다.`);
  }

  const failed = results.filter((r) => r.errors.length > 0);
  console.log('');
  console.log('──────────────── 요약 ────────────────');
  for (const r of results) console.log(`  ${r.errors.length === 0 ? '✓ 통과' : `✗ 오류 ${r.errors.length}건`}  ${r.caseId}`);
  for (const e of registry) console.log(`  ✗ 등록: ${e}`);
  const total = failed.reduce((n, r) => n + r.errors.length, 0) + registry.length;
  if (total > 0) {
    console.log(`  결과: 실패 (오류 ${total}건)`);
    process.exit(1);
  }
  console.log(`  결과: 사건 ${results.length}개 모두 통과`);
}

main();
