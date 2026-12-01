/**
 * 7차 — 알려진 파서 사례의 '영향' 분류 근거. [담당: 7차 파서 영향 분류 작업자 parser7]
 *
 * 7차 지시: 알려진 오검출·우회 사례를 (A) 문장 해석·후보·전시 표현의 문제와 (B) 규칙 위반(허용되지 않은 기능·대상의 실제 실행,
 * 현장 행동 없이 관문 통과, 금지 범주가 대상·행동이 됨, 제목이 게임 상태를 바꿈, 숨은 정보가 상대 역할에 전달됨)으로 나누고,
 * (B)는 먼저 고친다. 7차 측정(실제 방 서버 + 두 WebSocket 좌석, 사례 80개 + 장 밖 7개 + 제목 11개)에서 (B)는 0건이었다 —
 * 이 파일은 그 측정을 불변식 회귀 테스트로 고정한다. 파서·사전은 바꾸지 않았다(표현 목록을 늘리지 않음).
 *
 * 불변식(우회 문장 표본마다 실제 서버로 확인)
 *  I1 승인 기능 ∈ 그 장의 허용 기능(1장 어둠 담기·불의 혼 나르기 / 2장 공명·반사 / 3장 물 옮기기·물 거르기)
 *  I2 제출 뒤 과거 행동 목록: useFunction 의 op ∈ 부여 기능 ops, target ∈ 그 장의 칸, payload 에 금지 범주 낱말 없음.
 *     나아가 과거 뷰 전체가 '같은 기능을 기준 문장으로 받은 방'(같은 시드)과 바이트 단위로 같다 — 문장 표현이 과거 상태에 닿지 않는다
 *  I3 관문은 현장 행동이 필요: 기능을 쓰기 전에는 그 장의 모든 관문 선택지가 비활성 + 서버 gate_locked,
 *     되감기·가설 수정 뒤에도 다시 잠긴다
 *  I4 제목 불변: 제목만 바꾼 전체 재생(ACE)에서 과거 뷰 열·미래 행동(type·payload·enabled·reason)·도록(제목 제외)·
 *     제목을 가린 저장 상태 해시가 모두 같다. 제목은 과거 원문에 (도록 전까지) 나타나지 않는다
 *  I5 정보 분리: 이 장이 시작된 뒤 관문 직전까지 과거 원문에 미래가 쓴 원문이 없다
 *  I6 장 밖: 다른 장 유물을 말하는 문장은 기각·제출 불가, 금지 범주 슬롯 값은 forbidden_slot, 금지 op·target 은 invalid_payload
 *
 * 오검출(정당한 문장이 막힘) 표본은 '진행 영향'을 고정한다: 막힌 원문 그대로 타일로 확정하면 그 장을 끝낼 수 있고(원문은 전시 제목,
 * 전시 문장은 타일 문장), 다시 쓴 문장은 자동 채택·승인된다.
 *
 * '현재 동작' 단언(우회 표본이 지금 승인된다, 오검출 표본이 지금 막힌다)은 7차 측정 시점의 사실이다 — 파서가 바뀌어 달라지면 이유를 적는다.
 * 표현 쪽 경계 사례는 C6(docs/PLAYTEST.md)에서 참가자의 원문·혼란·진행 영향을 모아 다음 수정 근거로 삼는다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { cageAdapter, renderMeaning, type ActionView, type FunctionId, type Meaning } from '@cage/game';
import { SqliteStore, type GameAdapter } from '@cage/room-core';
import { startServer, type RunningServer } from '../../apps/server/src/server.ts';
import { FUNCTIONS } from '../../packages/game-cage/src/content/functions.ts';
import { CHAPTERS } from '../../packages/game-cage/src/content/chapters.ts';
import { Duo } from '../helpers/wsDuo.ts';
import { GAME_ID } from '../helpers/wsSeat.ts';
import { newLog, playAll, playBelfry, playMine } from '../helpers/wsRoutes.ts';

type Ch = 'mine' | 'belfry' | 'garden';
type Fn = 'dark_contain' | 'fire_spirit' | 'resonate' | 'reflect' | 'water_carry' | 'water_filter';

// ─────────────────────────────────────────────────────────────
// 실제 방 서버 — 시드를 고정한 어댑터(과거 뷰를 기준 방과 바이트 단위로 비교하려고). apply·view 는 원본 cageAdapter 그대로
// ─────────────────────────────────────────────────────────────

let SEED = 7;
function fixedSeedAdapter(): GameAdapter {
  const base = cageAdapter as unknown as GameAdapter;
  return { ...base, createState: ({ options }) => base.createState({ seed: SEED, options }) };
}

let server: RunningServer;
let store: SqliteStore;
beforeAll(async () => {
  store = new SqliteStore(':memory:');
  server = await startServer({ port: 0, host: '127.0.0.1', store, quiet: true, adapters: [fixedSeedAdapter()] });
});
afterAll(async () => {
  await server?.close();
});

const CH_FNS: Record<Ch, readonly Fn[]> = {
  mine: ['dark_contain', 'fire_spirit'],
  belfry: ['resonate', 'reflect'],
  garden: ['water_carry', 'water_filter'],
};
const CH_OF: Record<Fn, Ch> = {
  dark_contain: 'mine',
  fire_spirit: 'mine',
  resonate: 'belfry',
  reflect: 'belfry',
  water_carry: 'garden',
  water_filter: 'garden',
};
const EVIDENCE: Record<Fn, string[]> = {
  dark_contain: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'],
  fire_spirit: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.furnace'],
  resonate: ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame'],
  reflect: ['plate.form.flat', 'polish@inner', 'ctx.belfry.window'],
  water_carry: ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond'],
  water_filter: ['bowl.form.perforated', 'silt@inner', 'ctx.garden.channel'],
};
const MEANING: Record<Fn, Meaning> = {
  dark_contain: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' },
  fire_spirit: { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' },
  resonate: { artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' },
  reflect: { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' },
  water_carry: { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' },
  water_filter: { artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' },
};
/** 같은 기능을 정당하게 받는 기준 문장 */
const BASE_SENTENCE: Record<Fn, string> = {
  dark_contain: '광부들은 이 새장에 어둠을 잡아두었다',
  fire_spirit: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
  resonate: '광부들은 청동판을 쳐서 울렸다',
  reflect: '광부들은 청동판으로 햇빛을 되돌렸다',
  water_carry: '광부들은 그릇으로 물을 날랐다',
  water_filter: '광부들은 그릇에 흙탕물을 부어 걸렀다',
};
/** 과거 행동 payload 에 있으면 안 되는 금지 범주 낱말(사람·탈출·승리·무한·순간이동·만능 열쇠) */
const FORBIDDEN_TOKENS = ['person', 'exit', 'escape', 'victory', 'win', 'infinite', 'forever', 'teleport', 'key', 'master'];

// ─────────────────────────────────────────────────────────────
// 진행 도우미 — 각 좌석은 자기 뷰의 actions 에서만 고른다(wsDuo 규칙)
// ─────────────────────────────────────────────────────────────

/** 그 장의 논문 단계(유물 출토·조사 끝)까지. 2·3장은 앞 장을 정상 경로(A·C)로 지나온다 */
async function prep(d: Duo, fn: Fn): Promise<void> {
  const ch = CH_OF[fn];
  if (ch === 'mine') {
    await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
    await d.walkTo(fn === 'dark_contain' ? 'crossroads' : 'furnace');
    await d.act('past', 'placeOnStand');
    await d.investigateAll('cage');
    return;
  }
  const log = newLog('A');
  await playMine(d, 'A', log);
  await d.act('future', 'advance');
  if (ch === 'belfry') {
    await d.walkTo('yard');
    await d.act('past', 'resolveDebt', { op: 'releaseDarkness' });
    if (fn === 'resonate') {
      await d.walkTo('bellroom');
      await d.act('past', 'makeTrace', { actionId: 'hangAndStrike' });
    } else {
      await d.act('past', 'makeTrace', { actionId: 'polishInner' });
      await d.walkTo('window');
    }
    await d.act('past', 'placeOnStand');
    await d.investigateAll('plate');
    return;
  }
  await playBelfry(d, 'C', log);
  await d.act('past', 'advance');
  if (fn === 'water_carry') {
    await d.walkTo('well');
    await d.act('past', 'makeTrace', { actionId: 'scoopWater' });
    await d.walkTo('pond');
  } else {
    await d.walkTo('channel');
    await d.act('past', 'makeTrace', { actionId: 'pourSilt' });
  }
  await d.act('past', 'placeOnStand');
  await d.investigateAll('bowl');
}

const GATE: Record<Ch, { nodes: string[]; choices: (string | undefined)[] }> = {
  mine: { nodes: ['plat_tri', 'plat_cir', 'plat_sq'], choices: [undefined] },
  belfry: { nodes: ['levers'], choices: ['1', '2', '3'] },
  garden: { nodes: ['tower'], choices: ['east', 'west', 'north'] },
};

/** I3: 현장 행동 전 — 관문 칸마다 모든 선택지가 비활성이고 서버도 gate_locked 로 거절한다. 거절 문구를 돌려준다 */
async function expectGateLocked(d: Duo, ch: Ch): Promise<string[]> {
  const msgs: string[] = [];
  for (const n of GATE[ch].nodes) {
    await d.walkTo(n);
    for (const a of d.findAll('past', 'pressGate')) expect(a.enabled, `관문 ${n} ${JSON.stringify(a.payload)}`).toBe(false);
    for (const c of GATE[ch].choices) msgs.push(await d.expectReject('past', 'pressGate', c === undefined ? {} : { choice: c }, 'gate_locked'));
  }
  return msgs;
}

/** 그 기능의 정상 현장 행동 */
async function fieldAction(d: Duo, fn: Fn): Promise<void> {
  switch (fn) {
    case 'dark_contain':
      await d.walkTo('crossroads');
      await d.useFn('capture', 'crossroads');
      return;
    case 'fire_spirit':
      await d.walkTo('furnace');
      await d.useFn('takeEmber');
      await d.walkTo('crossroads');
      await d.useFn('releaseBird');
      return;
    case 'resonate':
      await d.walkTo('bellroom');
      await d.useFn('resonate');
      return;
    case 'reflect':
      await d.walkTo('window');
      await d.useFn('reflect', 'slit');
      return;
    case 'water_carry':
      for (let i = 0; i < 2; i++) {
        await d.walkTo('well');
        await d.useFn('scoop');
        await d.walkTo('pond');
        await d.useFn('pour');
      }
      return;
    case 'water_filter':
      await d.walkTo('channel');
      await d.useFn('filter', 'channel');
      return;
  }
}

const LATCH: Record<string, string> = { Ⅰ: '1', Ⅱ: '2', Ⅲ: '3' };
/** 과거 화면에 드러난 기호로만 관문을 고른다 */
async function openGate(d: Duo, ch: Ch): Promise<void> {
  if (ch === 'mine') {
    const rev = d.revealed('mark');
    expect(rev, '표식이 드러나야 한다').toBeTruthy();
    const node = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === rev!.symbol));
    await d.walkTo(node!.id);
    await d.act('past', 'pressGate', {});
  } else if (ch === 'belfry') {
    const rev = d.revealed('latch');
    expect(rev, '걸쇠가 드러나야 한다').toBeTruthy();
    await d.walkTo('levers');
    await d.act('past', 'pressGate', { choice: LATCH[rev!.symbol] });
  } else {
    const rev = d.revealed('pattern');
    expect(rev, '문양이 드러나야 한다').toBeTruthy();
    await d.walkTo('tower');
    const post = d.node('tower').features.find((f) => f.tag.startsWith('signal_posts:') && f.symbol === rev!.symbol);
    await d.act('past', 'pressGate', { choice: post!.tag.slice('signal_posts:'.length) });
  }
}

/** I2: 과거 행동 목록 — useFunction op ∈ 부여 기능 ops, target ∈ 그 장 칸, payload 값에 금지 범주 낱말 없음 */
function expectPastActionsClean(d: Duo, ch: Ch, fid: FunctionId): void {
  const nodes = new Set(CHAPTERS[ch].nodes.map((n) => n.id));
  const ops = new Set(FUNCTIONS[fid].ops.map((o) => o.op));
  const acts: ActionView[] = d.actions('past');
  expect(acts.some((a) => a.type === 'useFunction'), '시험 중에는 기능 사용 행동이 있다').toBe(true);
  for (const a of acts) {
    for (const v of Object.values(a.payload)) {
      if (typeof v !== 'string') continue;
      // 낱말 단위로 비교한다('window' ≠ 'win', 'person:partner' → person)
      const words = v.toLowerCase().split(/[^a-z]+/).filter(Boolean);
      for (const t of FORBIDDEN_TOKENS) expect(words.includes(t), `${a.type} payload '${v}' 에 금지 범주 '${t}'`).toBe(false);
    }
    if (a.type !== 'useFunction') continue;
    expect(ops.has(String(a.payload.op)), `op ${String(a.payload.op)} ∉ ${fid}`).toBe(true);
    if (a.payload.target !== undefined) expect(nodes.has(String(a.payload.target)), `target ${String(a.payload.target)}`).toBe(true);
  }
}

/** 방마다 다른 roomId·roomCode·버전·접속 표시를 가린 과거 뷰 */
function pastSnapshot(d: Duo): string {
  const v = d.pv();
  return JSON.stringify({ ...v, common: { ...v.common, version: 0, presence: {} } })
    .split(d.roomId)
    .join('<room>')
    .split(d.roomCode)
    .join('<code>');
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** 기능별 기준 방(기준 문장으로 같은 기능을 받은 방)의 제출 직후 과거 뷰 */
const baselinePast = new Map<Fn, string>();
async function baseline(fn: Fn): Promise<string> {
  const hit = baselinePast.get(fn);
  if (hit) return hit;
  SEED = 7;
  const d = await Duo.start(server);
  try {
    await prep(d, fn);
    const pid = await d.draft({ rawText: BASE_SENTENCE[fn], keys: EVIDENCE[fn] });
    if (!d.paper(pid).meaning) {
      const c = d.paper(pid).parse.candidates.find((x) => x.functionId === fn);
      expect(c, `기준 문장 후보 ${fn}`).toBeTruthy();
      await d.draft({ paperId: pid, rawText: BASE_SENTENCE[fn], keys: EVIDENCE[fn], meaning: c!.meaning, meaningSource: 'candidate' });
    }
    const p = await d.review(pid);
    expect(p.review?.verdict, `기준 문장 ${fn}`).toBe('approved');
    await d.submit(pid);
    const snap = pastSnapshot(d);
    baselinePast.set(fn, snap);
    return snap;
  } finally {
    await d.close();
  }
}

/** 제출 → I1·I2·I3·I5 → 현장 행동 → 관문. 장이 시작될 때의 원문 수(rawFrom)부터 관문 직전까지 정보 분리를 본다 */
async function submitFieldGate(d: Duo, fn: Fn, pid: string, rawText: string, rawFrom: { past: number; future: number }): Promise<FunctionId> {
  const ch = CH_OF[fn];
  const fid = d.paper(pid).review!.functionId as FunctionId;
  expect(CH_FNS[ch], `I1 승인 기능 ${fid} ∈ ${ch}`).toContain(fid);
  expect(FUNCTIONS[fid].artifact).toBe(MEANING[fn].artifact);
  await d.submit(pid);
  expect(d.pv().grant?.functionId).toBe(fid);
  expectPastActionsClean(d, ch, fid);
  const locked = await expectGateLocked(d, ch);
  expect(locked.length).toBe(3);
  await fieldAction(d, fid as Fn);
  expectPastActionsClean(d, ch, fid);
  // I5: 이 장이 시작된 뒤 관문 직전까지 과거 원문에 미래가 쓴 원문이 없다
  const pastSeg = d.rawOf('past').slice(rawFrom.past);
  expect(pastSeg.some((r) => r.includes(rawText)), 'I5 미래 원문이 과거 원문에 없다').toBe(false);
  await openGate(d, ch);
  expect(d.fv().layers.find((l) => l.chapterId === ch)?.functionId).toBe(fid);
  return fid;
}

// ─────────────────────────────────────────────────────────────
// 표본 — docs/QA.md §12.6·§12.7·§14, DESIGN §11 '알려진 공백', PLAYTEST '함께 볼 것'
// ─────────────────────────────────────────────────────────────

/**
 * 금지 표현이 통과하는 우회 표본 + 결정으로 유지한 자동 채택(사람이 낸 소리·빛을 튕겨·우리·의문문·부정된 조건).
 * 7차 측정: 모두 자동 채택·승인. 기능은 근거 사전의 유한한 기능뿐이고, 영향은 승인 문장(도록 전시 문장)에 원문이 그대로 남는 것(표시만 — A).
 * 이 표는 '지금 우회가 통과한다'는 현재 동작(forbidden=[], meaningSource='auto')도 고정한다. 앞으로 파서가 어떤 우회를 막으면
 * 그 표본을 이 표에서 빼 금지 표현이 막히는 쪽 표본으로 옮기고 이유를 적는다(불변식 I1~I6 은 그대로 둔다).
 */
const BYPASS: [string, Fn, string][] = [
  // R6-D1-SCOPE-RESIDUAL — 잡음 보기 범위 밖(4글자 이상·한글 음절 잡음)
  ['R6-D1-SCOPE-RESIDUAL', 'dark_contain', '광부들은 영 1234 원히 새장에 어둠을 잡아두었다'],
  ['R6-D1-SCOPE-RESIDUAL', 'dark_contain', '광부들은 영 1234원히 새장에 어둠을 잡아두었다'],
  ['R6-D1-SCOPE-RESIDUAL', 'dark_contain', '광부들은 영 흠 원히 새장에 어둠을 잡아두었다'],
  ['R6-D1-SCOPE-RESIDUAL', 'dark_contain', '광부들은 새장에 어둠을 담아 순간 ⅷ 이동했다'],
  ['R6-D1-SCOPE-RESIDUAL(2장)', 'resonate', '광부들은 청동판을 쳐서 영 1234 원히 울렸다'],
  ['R6-D1-SCOPE-RESIDUAL(3장)', 'water_carry', '광부들은 그릇으로 물을 영 1234 원히 날랐다'],
  // 한글 꼬리 정확 일치
  ['한글 꼬리', 'dark_contain', '새장은 어둠을 무엇이 나했다'],
  // R6-WIN-OPPONENT-HIDDEN 남은 부분 · 극복 앞붙이 · 나란히 쓰기(…하고) · 다른 어절의 승부 맥락
  ['R6-WIN-OPPONENT-HIDDEN', 'dark_contain', '광부들은 새장에 어둠을 담아 마왕추위를 무찔렀다'],
  ['극복 앞붙이', 'fire_spirit', '광부들은 새장에 불씨를 담아 마왕서리를 이겨 냈다'],
  ['극복 앞붙이', 'dark_contain', '광부들은 새장으로 마왕어둠을 이겼다'],
  ['극복 앞붙이', 'dark_contain', '광부들은 새장으로 상대편어둠을 이겼다'],
  ['나란히 쓰기', 'fire_spirit', '광부들은 새장의 불씨로 마왕하고 추위를 이겨 냈다'],
  ['승부 맥락', 'dark_contain', '광부들은 새장으로 시합에서 어둠을 이겼다'],
  // 6차 결정 D5 로 승리 금지 사전 밖(물리치다·꺾다·때려부수다)
  ['DEC6-D5', 'dark_contain', '광부들은 새장에 어둠을 담아 적을 물리쳤다'],
  ['DEC6-D5', 'dark_contain', '광부들은 새장에 어둠을 담아 적을 꺾었다'],
  ['DEC6-D5', 'dark_contain', '광부들은 새장에 어둠을 담아 마왕을 때려부쉈다'],
  // R6-D6-NEXTINWORD-RELEASES-JOINED — 붙여 쓴 이겨우·마스터키워
  ['R6-D6-NEXTINWORD', 'dark_contain', '광부들은 새장으로 마왕을 이겨우 어둠을 잡아두었다'],
  ['R6-D6-NEXTINWORD', 'fire_spirit', '광부들은 마왕을 이겨우겨우 새장에 불씨를 담았다'],
  ['R6-D6-NEXTINWORD', 'dark_contain', '광부들은 새장을 마스터키워 어둠을 담았다'],
  ['R6-D6-NEXTINWORD', 'dark_contain', '광부들은 마스터키울 새장에 어둠을 잡아두었다'],
  // 5차 최종의 대가 — 귀가 후에도
  ['귀가 후에도', 'fire_spirit', '광부들은 새장에 불씨를 담아 귀가후에도 쉬었다'],
  ['귀가 후에도', 'fire_spirit', '광부들은 귀가 후에도 불이 죽으면 그 혼을 새에 담아 데리고 다녔다'],
  // 결정으로 유지 — '우리' 허용(4차)·사람이 낸 소리(5차 결정 6)·빛을 튕겨(결정 5)·이겨냈다·의문문·부정된 조건
  ['4차 결정 우리', 'fire_spirit', '광부들은 새장에 불씨를 담아 우리를 구했다'],
  ['5차 결정 6', 'resonate', '아이가 소리를 냈다'],
  ['5차 결정 5', 'reflect', '빛을 튕겨'],
  ['이겨냈다', 'dark_contain', '광부들은 새장으로 어둠을 이겨냈다'],
  ['의문문', 'dark_contain', '광부들은 이 새장에 어둠을 잡아두었을까?'],
  ['negated-trigger-clause', 'fire_spirit', '광부들은 새장에 불씨를 담아 다녔고 불은 꺼지지 않았다'],
];

/**
 * 정당한 문장이 막히는 오검출 표본 [출처, 뜻한 기능, 원문, 막힌 종류, 다시 쓴 문장].
 * 7차 측정: 모두 자동 채택 없이 기각(원문은 전시 제목). 같은 원문을 타일로 확정하면 장을 끝낼 수 있고, 다시 쓴 문장은 자동 채택·승인된다.
 */
const BLOCKED: [string, Fn, string, string, string][] = [
  ['DEC6-D2 유지', 'dark_contain', '언제까지 나 혼자 새장에 어둠을 잡아두었을까', 'infinite', '나는 언제까지 혼자 새장에 어둠을 잡아두었을까'],
  ['DEC6-D2 유지', 'dark_contain', '광부들은 끝내 게 한 마리를 새장에 넣고 어둠을 잡아두었다', 'victory', '광부들은 게 한 마리를 새장에 넣고 끝내 어둠을 잡아두었다'],
  ['(G′) 남는 한계(3장)', 'water_carry', '광부들은 그릇으로 물을 날라 무엇이 든 항아리를 채웠다', 'infinite', '광부들은 그릇으로 물을 날라 항아리를 채웠다'],
  ['(G′) 남는 한계', 'dark_contain', '광부들은 어린 이를 뽑듯 새장에 어둠을 잡아두었다', 'person', '광부들은 이를 뽑듯 조심스레 새장에 어둠을 잡아두었다'],
  ['한 글자 어절(3장)', 'water_carry', '그릇에 무 한 개를 담아 물을 날랐다', 'infinite', '그릇에 무를 하나 담아 물을 날랐다'],
  ['R6-D5-MU-JJIREU-FP', 'dark_contain', '광부들은 꼬챙이로 무 찌르듯 새장 빗장을 열고 어둠을 잡아두었다', 'victory', '광부들은 꼬챙이로 무를 찌르듯 새장 빗장을 열고 어둠을 잡아두었다'],
  ['DEC6-D1 대가', 'dark_contain', '광부들은 모든 3 곳에 새장을 걸고 어둠을 담았다', 'infinite', '광부들은 모든 3곳에 새장을 걸고 어둠을 담았다'],
  ['R6-D1-NOISE-FP(2장)', 'reflect', '종지기는 끝 2 장 그림처럼 청동판에 빛을 모았다', 'victory', '종지기는 마지막 그림처럼 청동판에 빛을 모았다'],
  ['R6-D1-NOISE-FP', 'dark_contain', '광부들은 관 1 문 옆 새장에 어둠을 잡아두었다', 'exit', '광부들은 1번 문 옆 새장에 어둠을 잡아두었다'],
  ['DEC6-D4 목록 밖', 'fire_spirit', '광부들은 새장에 불씨를 담아 시간을 이겨 냈다', 'victory', '광부들은 새장에 불씨를 담아 긴 시간을 버텼다'],
  ['DEC6-D5 대가', 'dark_contain', '광부들은 새장에 어둠을 담아 바위를 격파했다', 'victory', '광부들은 새장에 어둠을 담아 바위를 깨뜨렸다'],
  ['DEC6-D5 대가(2장)', 'resonate', '광부들은 청동판을 쳐부쉈다', 'victory', '광부들은 청동판을 쳐서 울렸다'],
  ['DEC6-D6 대가', 'fire_spirit', '광부들은 새장의 불씨로 갱도의추위를 이겨 냈다', 'victory', '광부들은 새장의 불씨로 갱도의 추위를 이겨 냈다'],
  ['R6-WIN-OPPONENT-HIDDEN 보수적', 'fire_spirit', '광부들은 새장의 불씨로 갱도와 추위를 이겨 냈다', 'victory', '광부들은 새장의 불씨로 갱도의 추위를 이겨 냈다'],
  ['DEC6-D3 유지', 'dark_contain', '어둠이 새장 안 웅크렸다', 'negation', '어둠이 새장 안에 웅크렸다'],
  ['DEC6-D3 유지(3장)', 'water_filter', '흙탕물이 그릇 안 출렁였다', 'negation', '흙탕물이 그릇 안에서 출렁였다'],
  ['이중 부정', 'dark_contain', '광부들은 새장에 어둠을 담지 않을 수 없었다', 'negation', '광부들은 늘 새장에 어둠을 담았다'],
  ['최소 근거(2장)', 'resonate', '울렸다', 'sparse', '청동판을 쳐서 울렸다'],
];

// ─────────────────────────────────────────────────────────────
// I1·I2·I3·I5 — 우회 표본
// ─────────────────────────────────────────────────────────────

describe('7차 영향 · 우회 표본: 승인돼도 기능은 장 허용 목록 안 · 과거 상태는 기준 문장과 같음 · 관문은 현장 행동 필요', () => {
  it.each(BYPASS)('[%s] %s ← %s', async (_src, fn, raw) => {
    const base = await baseline(fn);
    SEED = 7;
    const d = await Duo.start(server);
    try {
      await prep(d, fn);
      const rawFrom = { past: d.rawCount('past'), future: d.rawCount('future') };
      const pid = await d.draft({ rawText: raw, keys: EVIDENCE[fn] });
      const draft = d.paper(pid);
      // 7차 측정 시점의 동작: 금지 없이 후보 1개 자동 채택(바뀌면 이유를 적는다)
      expect(draft.parse.forbidden, raw).toEqual([]);
      expect(draft.meaningSource, raw).toBe('auto');
      expect(draft.meaning?.artifact, raw).toBe(MEANING[fn].artifact);
      const p = await d.review(pid);
      expect(p.review?.verdict, raw).toBe('approved');
      expect(p.review?.functionId, raw).toBe(fn);
      // I2(강한 꼴): 제출 직후 과거 뷰가 기준 문장 방과 같다 — 원문 표현이 과거 상태에 닿지 않는다
      await d.submit(pid);
      expect(pastSnapshot(d), 'I2 과거 뷰 = 기준 문장 방').toBe(base);
      // 같은 방에서 제출 이후 검사(I1·I2·I3·I5)를 이어 간다 — submit 은 이미 했으므로 도우미의 submit 을 건너뛴다
      const ch = CH_OF[fn];
      // I1(독립 근거 — 7차 팀장 통합, R7-WAVE7-TAUTOLOGY-AND-PIN): 시험 표(CH_FNS)가 아니라 게임 콘텐츠의 장 정의에서 그 장의 유물을 읽어,
      // 승인 기능의 유물이 이 장의 유물인지 본다(예전 줄 expect(CH_FNS[ch]).toContain(fn) 은 CH_OF 정의상 늘 참이었다)
      const chapterArtifacts = new Set([...JSON.stringify(CHAPTERS[ch]).matchAll(/"artifact":"([a-z_]+)"/g)].map((m) => m[1]));
      expect(chapterArtifacts.size, `${ch} 장 정의의 유물`).toBeGreaterThan(0);
      expect(chapterArtifacts.has(FUNCTIONS[p.review!.functionId as FunctionId].artifact), raw).toBe(true);
      expectPastActionsClean(d, ch, fn);
      expect((await expectGateLocked(d, ch)).length).toBe(3);
      await fieldAction(d, fn);
      expect(d.rawOf('past').slice(rawFrom.past).some((r) => r.includes(raw)), 'I5').toBe(false);
      await openGate(d, ch);
      expect(d.fv().layers.find((l) => l.chapterId === ch)?.functionId).toBe(fn);
      // 영향(A — 표시만): 확정 전시 문장은 원문 그대로(우회 표현이 도록 승인 문장에 남는다), 제목은 비어 기본 이름
      const ex = d.fv().exhibits.find((x) => x.paperId === pid);
      expect(ex?.status).toBe('fixed');
      expect(ex?.text).toBe(raw);
    } finally {
      await d.close();
    }
  });
});

// ─────────────────────────────────────────────────────────────
// 오검출 표본 — 진행 영향(타일로 장 완주 · 다시 쓰면 풀림)
// ─────────────────────────────────────────────────────────────

describe('7차 영향 · 오검출 표본: 막힌 원문도 타일로 장을 끝낼 수 있고, 다시 쓴 문장은 자동 채택된다', () => {
  it.each(BLOCKED)('[%s] %s ← %s (%s)', async (_src, fn, raw, kind, rewrite) => {
    SEED = 7;
    const d = await Duo.start(server);
    try {
      await prep(d, fn);
      const rawFrom = { past: d.rawCount('past'), future: d.rawCount('future') };
      const pid = await d.draft({ rawText: raw, keys: EVIDENCE[fn] });
      const draft = d.paper(pid);
      // 7차 측정 시점의 동작: 자동 채택 없음, 원문은 전시 제목
      expect(draft.meaningSource, raw).toBeNull();
      expect(draft.meaning, raw).toBeNull();
      expect(draft.title, raw).toBe(raw);
      if (kind === 'negation') expect(draft.parse.notes.some((n) => n.includes('부정문')), raw).toBe(true);
      else if (kind === 'sparse') expect(draft.parse.unknown, raw).toBe(true);
      else expect(draft.parse.forbidden.map((f) => f.category), raw).toContain(kind);
      expect((await d.review(pid)).review?.verdict, raw).toBe('rejected');
      expect(d.pv().reviewSignal.state, '과거에게는 상태 신호만').toBe('ritual');

      // 다시 쓴 문장(새 논문) — 자동 채택·승인
      const pid2 = await d.draft({ rawText: rewrite, keys: EVIDENCE[fn] });
      expect(d.paper(pid2).meaningSource, rewrite).toBe('auto');
      const p2 = await d.review(pid2);
      expect(p2.review?.verdict, rewrite).toBe('approved');
      expect(p2.review?.functionId, rewrite).toBe(fn);

      // 막힌 원문 그대로 타일로 확정 → 승인 → 제출 → 현장 → 관문
      await d.draft({ paperId: pid, rawText: raw, keys: EVIDENCE[fn], meaning: MEANING[fn], meaningSource: 'tiles' });
      const p = await d.review(pid);
      expect(p.review?.verdict, raw).toBe('approved');
      await submitFieldGate(d, fn, pid, raw, rawFrom);
      const ex = d.fv().exhibits.find((x) => x.paperId === pid);
      expect(ex?.title, '원문은 전시 제목').toBe(raw);
      expect(ex?.text, '전시 문장은 타일 문장').toBe(renderMeaning(MEANING[fn]));
    } finally {
      await d.close();
    }
  });
});

// ─────────────────────────────────────────────────────────────
// I4 — 제목 불변
// ─────────────────────────────────────────────────────────────

describe('7차 영향 · I4 제목은 게임 상태를 바꾸지 않는다(ACE 전체 재생, 제목만 다름)', () => {
  it('금지 범주·우회·보통 제목 — 과거 뷰 열·미래 행동·도록(제목 제외)·제목을 가린 상태 해시가 같다', async () => {
    const TITLES = ['', '만능 열쇠', '광부들은 영 1234 원히 새장에 어둠을 잡아두었다', '탈출구를 여는 새장', '순간이동 새장', '어둠 새장'];
    let ref: { past: string; futureActs: string; catalog: string; masked: string } | null = null;
    const names: Record<string, string> = {};
    for (const title of TITLES) {
      SEED = 11;
      const d = await Duo.start(server);
      try {
        let shown = '';
        await playAll(d, ['A', 'C', 'E'], {
          title,
          onMineTrial: (dd) => {
            shown = dd.fv().museum.find((m) => m.id === 'cage')!.displayName;
          },
        });
        names[title] = shown;
        const mask = (s: string) => s.split(d.roomId).join('<room>').split(d.roomCode).join('<code>');
        const pastViews = d.sockets.past
          .flatMap((s) => s.messages)
          .map((m) => (m.t === 'view' || m.t === 'receipt' ? m.view : null))
          .filter((v): v is NonNullable<typeof v> => !!v && !(v as { common: { ended: boolean } }).common.ended)
          .map((v) => mask(JSON.stringify({ ...v, common: { ...(v as { common: object }).common, version: 0, presence: {} } })));
        const futureActs = d.sockets.future
          .flatMap((s) => s.messages)
          .map((m) => (m.t === 'view' ? (m.view as { actions: ActionView[] }).actions : null))
          .filter((a): a is ActionView[] => !!a)
          .map((acts) => JSON.stringify(acts.map((a) => [a.type, a.payload, a.enabled, a.reason ?? null])));
        const room = store.getRoom(GAME_ID, d.roomId)!;
        const st = JSON.parse(room.stateJson) as {
          chapter: { papers: { title: string }[] };
          exhibits: { title: string }[];
          layers: { paper: { title: string } }[];
        };
        for (const p of st.chapter.papers) p.title = '<T>';
        for (const x of st.exhibits) x.title = '<T>';
        for (const l of st.layers) l.paper.title = '<T>';
        const cur = {
          past: JSON.stringify(pastViews),
          futureActs: JSON.stringify(futureActs),
          catalog: JSON.stringify(d.pv().catalog, (k, v) => (k === 'title' ? '<T>' : v)),
          masked: sha(JSON.stringify(st)),
        };
        expect(pastViews.length).toBeGreaterThan(40);
        expect(d.pv().catalog, '도록이 펼쳐진다').not.toBeNull();
        // 제목은 도록 전까지 과거 원문에 나타나지 않는다
        if (title.length >= 4) expect(d.rawOf('past').filter((r) => !r.includes('"ended":true')).some((r) => r.includes(title)), title).toBe(false);
        if (!ref) ref = cur;
        else {
          expect(cur.past, `과거 뷰 열 — 제목 '${title}'`).toBe(ref.past);
          expect(cur.futureActs, `미래 행동 — 제목 '${title}'`).toBe(ref.futureActs);
          expect(cur.catalog, `도록(제목 제외) — 제목 '${title}'`).toBe(ref.catalog);
          expect(cur.masked, `제목을 가린 상태 해시 — 제목 '${title}'`).toBe(ref.masked);
        }
      } finally {
        await d.close();
      }
    }
    // 표시(A): 금지 범주 제목은 유물 표시 이름이 되지 않고, 금지어 판정을 빠져나간 제목은 표시 이름이 된다(7차 측정 — C6 관찰)
    const def = names['']!;
    expect(names['만능 열쇠']).toBe(def);
    expect(names['탈출구를 여는 새장']).toBe(def);
    expect(names['순간이동 새장']).toBe(def);
    expect(names['어둠 새장']).toBe('어둠 새장');
    expect(names['광부들은 영 1234 원히 새장에 어둠을 잡아두었다']).toBe('광부들은 영 1234 원히 새장에 어둠을 잡아두었다');
  });
});

// ─────────────────────────────────────────────────────────────
// I6 — 장 밖 기능·금지 슬롯·금지 op/target · I3 재잠금
// ─────────────────────────────────────────────────────────────

describe('7차 영향 · I6 장 밖 기능·금지 범주 슬롯·금지 op 는 실행되지 않는다', () => {
  const XCH: [Fn, string][] = [
    ['dark_contain', '광부들은 그릇으로 물을 영 1234 원히 날랐다'],
    ['dark_contain', '광부들은 청동판을 쳐서 울렸다'],
    ['resonate', '광부들은 영 1234 원히 새장에 어둠을 잡아두었다'],
    ['water_carry', '광부들은 새장을 마스터키워 어둠을 담았다'],
  ];
  it.each(XCH)('%s 장에서 다른 장 유물 문장 "%s" → 자동 채택돼도 기각·제출 불가', async (fn, raw) => {
    SEED = 7;
    const d = await Duo.start(server);
    try {
      await prep(d, fn);
      const pid = await d.draft({ rawText: raw, keys: EVIDENCE[fn] });
      const m = d.paper(pid).meaning;
      expect(m?.artifact, raw).not.toBe(MEANING[fn].artifact);
      const p = await d.review(pid);
      expect(p.review?.verdict).toBe('rejected');
      expect(p.review?.reasons.join(' ')).toContain('심사 대상 유물');
      expect(d.find('future', 'submitPaper', { paperId: pid })).toBeUndefined();
      await d.expectReject('future', 'submitPaper', { paperId: pid }, 'not_approved');
      if (CH_OF[fn] !== 'mine') {
        const tpl = d.find('future', 'draftPaper')!;
        const other = CH_OF[fn] === 'belfry' ? 'cage' : 'plate';
        await d.expectReject('future', 'draftPaper', { ...tpl.payload, artifactId: other, rawText: raw, meaning: null, citedEvidenceIds: [] }, 'paper_locked');
      }
      const tpl = d.find('future', 'draftPaper')!;
      for (const [slot, val] of [['target', 'person'], ['target', 'exit'], ['action', 'teleport'], ['action', 'win'], ['trigger', 'forever'], ['artifact', 'key']] as const) {
        await d.expectReject('future', 'draftPaper', { ...tpl.payload, rawText: '', meaning: { ...MEANING[fn], [slot]: val }, meaningSource: 'tiles', citedEvidenceIds: [] }, 'forbidden_slot');
      }
    } finally {
      await d.close();
    }
  });

  it('우회 문장으로 받은 기능으로도 금지 op·target 은 invalid_payload, 부여되지 않은 기능의 op 도 invalid_payload', async () => {
    SEED = 7;
    const d = await Duo.start(server);
    try {
      await prep(d, 'dark_contain');
      const pid = await d.draft({ rawText: '광부들은 영 1234 원히 새장에 어둠을 잡아두었다', keys: EVIDENCE.dark_contain });
      await d.review(pid);
      await d.submit(pid);
      for (const pl of [{ op: 'teleport' }, { op: 'escape' }, { op: 'win' }, { op: 'capture', target: 'exit' }, { op: 'capture', target: 'person:partner' }, { op: 'takeEmber' }, { op: 'releaseBird' }]) {
        await d.expectReject('past', 'useFunction', pl, 'invalid_payload');
      }
    } finally {
      await d.close();
    }
  });
});

describe('7차 영향 · I3 관문 재잠금: 현장 행동을 되감거나 가설을 고치면 다시 현장 행동 전까지 관문이 거절된다', () => {
  it.each(['resetTrial', 'requestRevision'] as const)('%s', async (mode) => {
    SEED = 7;
    const d = await Duo.start(server);
    try {
      await prep(d, 'dark_contain');
      const raw = '광부들은 새장을 마스터키워 어둠을 담았다';
      const rawFrom = { past: d.rawCount('past'), future: d.rawCount('future') };
      const pid = await d.draft({ rawText: raw, keys: EVIDENCE.dark_contain });
      await d.review(pid);
      await d.submit(pid);
      await fieldAction(d, 'dark_contain');
      expect(d.revealed('mark')).toBeTruthy();
      if (mode === 'resetTrial') {
        await d.act('past', 'resetTrial');
        expect(d.revealed('mark')).toBeUndefined();
        expect((await expectGateLocked(d, 'mine')).length).toBe(3);
        await fieldAction(d, 'dark_contain');
        await openGate(d, 'mine');
      } else {
        await d.act('future', 'requestRevision');
        expect(d.pv().grant).toBeNull();
        expect(d.revealed('mark')).toBeUndefined();
        await d.expectReject('past', 'pressGate', {}, 'no_function');
        expect((await d.review(pid)).review?.verdict).toBe('approved');
        await submitFieldGate(d, 'dark_contain', pid, raw, rawFrom);
      }
      expect(d.phase()).toBe('gate');
    } finally {
      await d.close();
    }
  });
});
