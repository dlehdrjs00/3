/**
 * [적대적 검토 · review-game] 견고성 — 잘못된 payload(타입·범위·알 수 없는 ID·거대 문자열·'__proto__' 키)에
 * 예외 대신 거부 코드를 돌려주고, 입력 상태를 바꾸지 않으며, 프로토타입을 오염시키지 않는다.
 */
import { describe, expect, it } from 'vitest';
import {
  FUTURE_COMMANDS,
  PAST_COMMANDS,
  SHARED_COMMANDS,
  applyCommand,
  cageAdapter,
  projectView,
  type GameCommand,
  type GameState,
  type RuleErrorCode,
} from '../src/index.ts';
import { Bot, meta } from './helpers/bot.ts';
import { belfryToTrial, gardenToTrial, mineToTrial, playBelfry, playMine } from './helpers/routes.ts';

const CODES: RuleErrorCode[] = [
  'wrong_role', 'wrong_phase', 'invalid_payload', 'not_adjacent', 'not_here', 'no_function', 'no_charge', 'out_of_range',
  'vessel_full', 'vessel_empty', 'no_resource', 'not_investigated', 'unknown_paper', 'paper_locked', 'stale_review',
  'not_approved', 'gate_locked', 'already_fixed', 'debt_open', 'forbidden_slot',
];

const HUGE = '가'.repeat(250_000);
const PROTO = JSON.parse('{"__proto__": {"polluted": true}}');
const PROTO_MEANING = JSON.parse(
  '{"__proto__": {"artifact":"cage","action":"contain","target":"darkness","trigger":"on_open"}}',
);

/** 필드 값 후보 — 잘못된 타입·범위·ID */
const BAD_VALUES: unknown[] = [
  undefined, null, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, true, '', ' ', HUGE,
  '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'prototype', '../../etc', '<script>', [], ['tunnel'], {}, PROTO,
];

const FIELDS = ['to', 'actionId', 'op', 'target', 'choice', 'artifactId', 'partId', 'paperId', 'hintId', 'rawText', 'title', 'meaning', 'meaningSource', 'citedEvidenceIds'];

/** 유효한 기본 payload 에 한 필드만 오염 */
function payloads(): unknown[] {
  const out: unknown[] = [undefined, null, 5, 'x', [], [1, 2], true, PROTO, JSON.parse('{"constructor": {"prototype": {"polluted": true}}}')];
  const base = { to: 'tunnel', actionId: 'rubWickInner', op: 'capture', target: 'crossroads', artifactId: 'cage', partId: 'inner', rawText: '광부들은 이 새장에 어둠을 잡아두었다', title: '', meaning: null, citedEvidenceIds: [] };
  for (const f of FIELDS) for (const v of BAD_VALUES) out.push({ ...base, [f]: v });
  out.push({ ...base, meaning: PROTO_MEANING });
  out.push({ ...base, meaning: { artifact: 'cage', action: 'teleport', target: 'darkness', trigger: 'on_open' } });
  out.push({ ...base, meaning: { artifact: 'cage', action: 'contain', target: 'person', trigger: 'on_open' } });
  out.push({ ...base, meaning: { artifact: 'cage', action: 'contain', target: 'exit', trigger: 'on_open' } });
  out.push({ ...base, meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'victory' } });
  out.push({ ...base, meaning: { artifact: 'everything', action: 'contain', target: 'darkness', trigger: 'on_open' } });
  out.push({ ...base, meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open', extra: 'infinite' } });
  out.push({ ...base, citedEvidenceIds: Array.from({ length: 100_000 }, (_, i) => `tr.${i}`) });
  out.push({ ...base, citedEvidenceIds: ['__proto__', 'constructor', 'toString', 'cage.latch.form', 'cage.latch.form'] });
  out.push({ ...base, citedEvidenceIds: [1, 2, 3] });
  out.push({ ...base, rawText: 'a\u0000b\u0007c'.repeat(10) });
  out.push({ ...base, rawText: '𐏿\ud800'.repeat(10) });
  out.push({ ...base, title: '가'.repeat(61) });
  out.push({ ...base, rawText: '가'.repeat(201) });
  return out;
}

/** 여러 단계·장의 대표 상태 */
function sampleStates(): GameState[] {
  const out: GameState[] = [];
  const a = new Bot(31);
  out.push(a.state);
  a.act('past', 'makeTrace', { actionId: 'rubWickInner' });
  a.walkTo('crossroads');
  out.push(a.state);
  mineToTrialFromHere(a);
  out.push(a.state);
  a.useFn('capture', 'crossroads');
  out.push(a.state);
  a.walkTo(`plat_${a.state.secrets.mark}`);
  a.act('past', 'pressGate', {});
  out.push(a.state); // gate
  a.act('past', 'advance');
  out.push(a.state); // belfry explore (어둠 빚)
  belfryToTrial(a, 'D', { releaseInTrial: true });
  out.push(a.state); // belfry trial, 빚 열림
  const b = new Bot(32);
  playMine(b, 'B');
  b.act('future', 'advance');
  out.push(b.state); // belfry + 벽돌
  playBelfry(b, 'C');
  b.act('future', 'advance');
  gardenToTrial(b, 'F');
  out.push(b.state); // garden trial
  const c = new Bot(33);
  mineToTrial(c, 'B');
  out.push(c.state);
  return out;
}

function mineToTrialFromHere(bot: Bot): void {
  bot.act('past', 'placeOnStand');
  bot.investigateAll('cage');
  const pid = bot.draft({ rawText: '광부들은 이 새장에 어둠을 잡아두었다', keys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'] });
  bot.reviewAndSubmit(pid);
}

describe('review · payload 퍼징 — 예외 없음·거부 코드·상태 불변·프로토타입 오염 없음', () => {
  const states = sampleStates();
  const types = [...PAST_COMMANDS, ...FUTURE_COMMANDS, ...SHARED_COMMANDS, 'bogus', '__proto__', 'constructor'];
  const ps = payloads();

  it(`대표 상태 ${states.length}개 × 명령 ${types.length}종 × payload ${ps.length}종 × 두 역할`, () => {
    let applied = 0;
    let accepted = 0;
    const problems: string[] = [];
    for (const st of states) {
      const before = JSON.stringify(st);
      for (const role of ['past', 'future'] as const) {
        for (const type of types) {
          for (const payload of ps) {
            let r;
            try {
              r = applyCommand(st, role, { type, payload } as unknown as GameCommand);
            } catch (e) {
              problems.push(`예외: ${role} ${type} ${String(e)}`);
              continue;
            }
            applied++;
            if (r.ok) {
              accepted++;
              // 받아들여진 명령의 결과도 직렬화·투영 가능해야 한다
              try {
                JSON.parse(JSON.stringify(r.state));
                projectView(r.state, 'past', meta('past'));
                projectView(r.state, 'future', meta('future'));
              } catch (e) {
                problems.push(`투영 예외: ${role} ${type} ${String(e)}`);
              }
              if (JSON.stringify(r.state).includes('polluted')) problems.push(`오염 키가 상태에 남음: ${role} ${type}`);
            } else {
              if (!CODES.includes(r.code)) problems.push(`알 수 없는 코드 ${r.code}: ${role} ${type}`);
              if (typeof r.message !== 'string' || r.message.length === 0) problems.push(`빈 사유: ${role} ${type}`);
              if (r.message.length > 300) problems.push(`사유가 너무 김(입력 반사?): ${role} ${type} ${r.message.length}`);
            }
          }
        }
      }
      if (JSON.stringify(st) !== before) problems.push('입력 상태가 바뀌었다');
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
    expect(applied).toBeGreaterThan(10000);
    expect(accepted).toBeGreaterThan(0);
  });

  it('금지 범주를 뜻 슬롯으로 밀어 넣으면 forbidden_slot, 알 수 없는 값은 invalid_payload — 상태 불변', () => {
    const bot = new Bot(34);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    const base = { artifactId: 'cage', rawText: '', title: '', citedEvidenceIds: [] };
    for (const [slot, v] of [['action', 'teleport'], ['target', 'person'], ['target', 'exit'], ['trigger', 'victory'], ['target', 'infinite'], ['action', 'key'], ['artifact', 'everything']]) {
      const meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open', [slot as string]: v };
      bot.expectFail('future', 'draftPaper', { ...base, meaning }, 'forbidden_slot');
    }
    bot.expectFail('future', 'draftPaper', { ...base, meaning: { artifact: 'cage', action: 'fly', target: 'darkness', trigger: 'on_open' } }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, meaning: PROTO_MEANING }, 'invalid_payload');
    bot.expectFail('future', 'draftPaper', { ...base, rawText: HUGE, meaning: null }, 'invalid_payload');
    bot.expectFail('past', 'move', { to: HUGE }, 'invalid_payload');
  });

  it("'__proto__'·'constructor' 를 증거 ID 로 인용해도 심사는 예외 없이 무효 줄로 기록하고 기각한다", () => {
    const bot = new Bot(35);
    bot.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    bot.walkTo('crossroads');
    bot.act('past', 'placeOnStand');
    const tpl = bot.find('future', 'draftPaper')!;
    const r = bot.send('future', 'draftPaper', { ...tpl.payload, rawText: '광부들은 이 새장에 어둠을 잡아두었다', citedEvidenceIds: ['__proto__', 'constructor', 'toString'] });
    expect(r.ok).toBe(true);
    bot.review(bot.state.chapter.papers[0]!.id);
    const rep = bot.state.chapter.papers[0]!.review!;
    expect(rep.verdict).toBe('rejected');
    expect(rep.usedEvidence.map((l) => l.role)).toEqual(['invalid', 'invalid', 'invalid']);
  });

  it('어댑터 경계: 명령 봉투가 깨져도 예외 없이 거부, 알 수 없는 좌석은 wrong_role', () => {
    const st = new Bot(36).state;
    for (const cmd of [null, undefined, 5, 'move', [], {}, { type: 5 }, { type: 'move', payload: 'x' }, { type: 'move', payload: [1] }, { type: '__proto__' }]) {
      const r = cageAdapter.apply(st, 'past', cmd as never);
      expect(r.ok).toBe(false);
    }
    expect(cageAdapter.apply(st, 'spectator', { type: 'move', payload: { to: 'tunnel' } } as never)).toMatchObject({ ok: false, code: 'wrong_role' });
    expect(cageAdapter.apply(st, '__proto__', { type: 'move', payload: { to: 'tunnel' } } as never)).toMatchObject({ ok: false, code: 'wrong_role' });
    expect(() => cageAdapter.normalizeOptions!({ practice: 'yes' } as never)).toThrow();
    expect(cageAdapter.normalizeOptions!({ practice: true, junk: 1 } as never)).toEqual({ practice: true });
  });
});
