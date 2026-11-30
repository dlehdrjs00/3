/**
 * 8개 경로 전수 무모델 리플레이 — 실제 방 서버(startServer, :memory:) + 실제 WebSocket 두 좌석.
 * [담당: 리플레이 작업자]
 *
 * 진행 방식
 *  - 경로마다 방 하나: 과거 소켓이 방을 만들고 'past' 로, 미래 소켓이 방 코드로 'future' 로 입장한다.
 *  - 지휘(이 파일)는 "누가 언제 무엇을 할지"라는 대본만 정한다. 각 봇의 판단은 자기 소켓이 받은 뷰에서만 나온다.
 *    봇 사이에 건너가는 값은 방의 최신 버전 숫자(RoomClock)뿐이다.
 *  - 지휘가 직접 단언하는 기대값은 공개 규칙표(@cage/game content)와 대본에서 온다. 서버 상태는 읽지 않는다.
 */
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  ARTIFACTS,
  BURN_DIARY,
  FINAL_SIGNAL_TEXT,
  FUNCTIONS,
  PERSON_LABELS,
  PERSON_RULE_NOTE,
  RELEASE_DIARY,
  renderMeaning,
  type CatalogView,
  type FunctionId,
  type FutureView,
  type PastNodeView,
  type PastView,
} from '@cage/game';
import { startServer, type RunningServer } from '../../apps/server/src/server.ts';
import { safeParse } from '../../apps/client/src/screens/future/draft.ts';
import { auditFutureRaw, auditPastRaw, type AuditResult } from './audit.ts';
import { FutureBot, PastBot, type PaperScript } from './bots.ts';
import { canonicalJson, Checker, endsInPastTense, type CheckRecord } from './check.ts';
import {
  BELFRY_FUNCTION,
  BELFRY_PAPER,
  FUNCTION_NAME,
  GARDEN_FUNCTION,
  GARDEN_PAPER,
  MINE_FUNCTION,
  MINE_PAPER,
  ROUTES,
  futureTexts,
  type RouteSpec,
} from './routes.ts';
import { REPLAY_SEED_OPTION, seededCageAdapter } from './seededAdapter.ts';
import { ReplayError, RoomClock, WsSeat } from './wsSeat.ts';

const GAME_ID = 'cage-scholars';

export interface ChapterSummary {
  chapterId: 'mine' | 'belfry' | 'garden';
  functionId: string;
  functionName: string;
  /** 시험 되감기 횟수(관문 직전 과거 화면 기준) */
  resets: number;
  /** 일부러 엉뚱한 곳에 쓴 내용 */
  wrong: string;
  /** 그때 서버가 관문을 거절한 이유 */
  gateLocked: string;
  /** 빚 처리(2장) */
  debt: string | null;
  /** 과거 화면에 드러난 비밀 기호 */
  revealed: string;
  /** 논문 뜻 출처 */
  meaningSource: string | null;
  orthodox: boolean;
}

export interface RouteResult {
  id: string;
  seed: number | null;
  ok: boolean;
  /** 진행 중 예외(있으면 그 지점에서 멈춤) */
  error: string | null;
  failures: CheckRecord[];
  checks: number;
  chapters: ChapterSummary[];
  commands: { past: number; future: number; total: number };
  staleRetries: number;
  ms: number;
  catalogHash: string | null;
  /** 도록 마지막 면 route 를 '기능 → 기능 → 기능' 으로 */
  routeString: string | null;
  /** 1장 유물(새장)의 도록 일기 */
  cageDiary: string | null;
  noonNight: boolean;
  audit: { past: AuditResult | null; future: AuditResult | null };
  workarounds: string[];
  catalog: CatalogView | null;
}

export interface RunOptions {
  /** 경로 i 의 시드 = seedBase + i. null 이면 서버가 시드를 뽑는다(결정론 비교 불가) */
  seedBase: number | null;
  routes?: RouteSpec[];
  /** 진행 기록 */
  log?: (line: string) => void;
}

export interface RunResult {
  ok: boolean;
  routes: RouteResult[];
  ms: number;
  server: { wsUrl: string };
}

export interface ReplayReport {
  ok: boolean;
  runs: RunResult[];
  determinism: {
    checked: boolean;
    ok: boolean;
    /** 경로별 [1회차 해시, 2회차 해시] */
    pairs: { id: string; first: string | null; second: string | null; same: boolean }[];
    /** 1회차 도록 해시가 경로마다 모두 다른가 */
    distinct: boolean;
  };
  env: { node: string; platform: string; arch: string };
  seedBase: number | null;
}

export function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export function catalogHash(c: CatalogView): string {
  return sha256(canonicalJson(c));
}

// ─────────────────────────────────────────────────────────────
// 한 경로
// ─────────────────────────────────────────────────────────────

interface RouteCtx {
  spec: RouteSpec;
  past: PastBot;
  future: FutureBot;
  ck: Checker;
  chapters: ChapterSummary[];
  workarounds: string[];
  /** 2장 최종 방출 칸의 조명(과거 화면에서 읽음) */
  releaseLighting: string | null;
  releaseNode: string | null;
  releaseNodeName: string | null;
  brickFaceName: string | null;
}

const phaseOf = (v: PastView | FutureView) => v.common.chapter.phase;
const chapterOf = (v: PastView | FutureView) => v.common.chapter.id;

/** SA-R51: 칸 그래프의 인물 — 과거 지도에 ☺ + 글자로만 보이고, 행동(payload)의 대상이 되지 않는다 */
function checkPersons(ctx: RouteCtx, label: string, chapterId: 'mine' | 'belfry' | 'garden', expectNode: string): void {
  const { past, ck } = ctx;
  const want = PERSON_LABELS[chapterId];
  const persons = past.v.map.nodes.flatMap((n) => n.features.filter((f) => f.tag.startsWith('person:')).map((f) => ({ node: n.id, f })));
  ck.check(
    `${label}: 과거 지도에 인물 ${Object.keys(want).length}명(${expectNode})`,
    persons.length === Object.keys(want).length && persons.every((p) => p.node === expectNode && p.f.tag in want),
    persons.map((p) => `${p.node}:${p.f.tag}`).join(',') || '없음',
  );
  ck.check(
    `${label}: 인물은 ☺ 기호 + 글자(누구 — 무엇, ${PERSON_RULE_NOTE})`,
    persons.every((p) => p.f.symbol === '☺' && p.f.label.includes(want[p.f.tag] ?? '\u0000') && p.f.label.includes(PERSON_RULE_NOTE)),
    persons.map((p) => `${p.f.symbol ?? '-'} ${p.f.label}`).join(' / '),
  );
  ck.check(`${label}: 행동 payload 에 인물 태그 없음`, !JSON.stringify(past.v.actions.map((a) => a.payload)).includes('person:'));
}

/** 일부러 막힌 관문을 눌러 본다 — 화면에서 비활성 + 서버 거절(gate_locked) */
async function expectGateLocked(ctx: RouteCtx, label: string, choice?: string): Promise<string> {
  const { past, ck } = ctx;
  const { action, out } = await past.press('pressGate', choice === undefined ? {} : { choice });
  ck.check(`${label}: 관문 버튼 비활성`, action.enabled === false, action.reason);
  ck.check(
    `${label}: 서버가 관문을 거절(gate_locked)`,
    out.receipt.status === 'rejected' && out.receipt.error?.code === 'gate_locked',
    `${out.receipt.status} ${out.receipt.error?.code ?? ''} ${out.receipt.error?.message ?? ''}`,
  );
  ck.check(`${label}: 거절 뒤 단계 그대로(trial)`, phaseOf(past.v) === 'trial');
  return out.receipt.error?.message ?? '';
}

/** 되감기 — 양쪽 화면에서 횟수 확인 */
async function resetTrial(ctx: RouteCtx, label: string, expectResets: number): Promise<void> {
  const { past, future, ck } = ctx;
  await past.act('resetTrial');
  ck.equal(`${label}: 되감기 횟수(과거 화면)`, past.v.trial.resets, expectResets);
  await future.seat.sync();
  ck.equal(`${label}: 되감기 횟수(미래 화면 pastStatus)`, future.v.pastStatus.trialResets, expectResets);
}

/** 미래: 조사 → 논문 → 심사 → 제출. 논문 ID 와 요약을 돌려준다 */
async function futureWritesPaper(
  ctx: RouteCtx,
  label: string,
  script: PaperScript,
  expectFunction: string,
  revisePaperId?: string,
): Promise<{ paperId: string; meaningSource: string | null; orthodox: boolean }> {
  const { future, ck } = ctx;
  const paperId = await future.draft(script, revisePaperId);
  const drafted = future.paper(paperId);
  if (script.choice === 'auto') ck.equal(`${label}: 뜻 자동 채택(후보 1개)`, drafted.meaningSource, 'auto');
  else ck.equal(`${label}: 뜻 출처`, drafted.meaningSource, script.choice);
  ck.check(`${label}: 인용 증거 ${script.citeKeys.length}개 저장`, drafted.citedEvidenceIds.length === script.citeKeys.length);
  ck.equal(`${label}: 저장된 뜻`, drafted.meaning, script.expectMeaning ?? script.tiles ?? drafted.meaning);
  const reviewed = await future.review(paperId);
  const r = reviewed.review;
  ck.check(`${label}: 심사 승인`, r?.verdict === 'approved', JSON.stringify(r?.reasons ?? []));
  ck.equal(`${label}: 심사 기능`, r?.functionId ?? null, expectFunction);
  const roles = new Set((r?.usedEvidence ?? []).map((e) => e.role));
  ck.check(`${label}: 심사서에 형태·흔적·맥락 근거 표시`, roles.has('form') && roles.has('trace') && roles.has('context'), [...roles].join(','));
  ck.check(`${label}: 정설(3종 충족)`, r?.orthodox === true);
  // SA-R31: '관련 출토 맥락(선택)' 줄은 정설 미달 승인에만 — 정설 승인 심사서의 부족한 근거는 비어 있다
  ck.equal(`${label}: 정설 승인 심사서의 부족한 근거 없음`, r?.missing ?? null, []);
  ck.check(`${label}: 지지한 작용 표시`, (r?.supportedActions.length ?? 0) > 0);
  ck.check(`${label}: 제출 가능`, reviewed.canSubmit === true, reviewed.statusLabel);
  const submitted = await future.submit(paperId);
  ck.equal(`${label}: 제출 후 논문 상태`, submitted.status, 'approved');
  return { paperId, meaningSource: drafted.meaningSource, orthodox: r?.orthodox === true };
}

// ── 1장 · 갱도 ─────────────────────────────────────────────

async function playMine(ctx: RouteCtx): Promise<void> {
  const { spec, past, future, ck } = ctx;
  await past.seat.waitFor((v) => chapterOf(v) === 'mine' && phaseOf(v) === 'explore', '1장 탐색');
  checkPersons(ctx, '1장 과거', 'mine', 'entrance');

  // 과거: 첫 1분 — 심지를 새장 안쪽에 문질러 받침대에 둔다
  await past.act('makeTrace', { actionId: 'rubWickInner' });
  const stand = spec.mine === 'A' ? past.nodeWith('mark', { stand: true }) : past.nodeWith('furnace', { stand: true });
  await past.walkTo(stand.id);
  await past.act('placeOnStand');

  // 미래: 이름 모를 물건이 먼저 등장
  await future.seat.waitFor((v) => v.museum.some((a) => a.id === 'cage' && a.excavated), '1장 새장 출토');
  const cageF = future.artifact('cage')!;
  ck.equal('1장 미래: 기능 확정 전 이름', cageF.name, ARTIFACTS.cage.unknownName);
  await future.investigateAll('cage');
  ck.check('1장 미래: 안쪽 그을음 조사됨', !!future.evidence('soot@inner'));
  // UI 미리보기와 같은 파서: 기준 문장 → 해당 후보 하나
  const pre = safeParse(MINE_PAPER[spec.mine].rawText, 'mine', 'cage');
  ck.check(
    '1장 기준 문장 → 해당 후보 1순위',
    pre.ok && pre.result.candidates[0]?.functionId === MINE_FUNCTION[spec.mine],
    pre.ok ? pre.result.candidates.map((c) => c.functionId).join(',') : '파서 없음',
  );
  let revise: string | undefined;
  if (spec.mineFirstDraftWithoutTrace) {
    // 먼저 장소(출토 맥락)만으로 흔적을 대신하려다 기각 → 제의용 도구, 재검토 대기 → 같은 논문을 고쳐 복구
    const first = { ...MINE_PAPER[spec.mine], citeKeys: MINE_PAPER[spec.mine].citeKeys.filter((k) => !k.includes('@')) };
    revise = await future.draft(first);
    const rejected = await future.review(revise);
    ck.equal('1장 첫 초안: 형태+맥락만 → 기각', rejected.review?.verdict, 'rejected');
    ck.check(
      '1장 첫 초안: 부족한 근거=동적 흔적, 이유에 장소만으로는 안 됨',
      (rejected.review?.missing ?? []).some((m) => m.kind === 'trace') &&
        (rejected.review?.reasons ?? []).some((r) => r.includes('장소만으로')),
      JSON.stringify(rejected.review?.reasons ?? []),
    );
    ck.check('1장 첫 초안: 다음 행동 안내', (rejected.review?.nextActions.length ?? 0) > 0);
    ck.check(
      '1장 첫 초안: 기각 심사서에는 선택 항목(정설 요건 — 선택) 줄이 없다',
      !(rejected.review?.missing ?? []).some((m) => m.label.includes('선택')),
      JSON.stringify(rejected.review?.missing ?? []),
    );
    ck.equal('1장 첫 초안: 상태 제의용', rejected.status, 'ritual');
    ck.check('1장 첫 초안: 제의용 전시로 남음', future.v.exhibits.some((x) => x.status === 'ritual' && x.label === '제의용 도구, 재검토 대기'));
    await past.seat.sync();
    ck.equal('1장 첫 초안: 과거에게는 상태 신호만(ritual)', past.v.reviewSignal.state, 'ritual');
    ck.check('1장 첫 초안: 과거에게 기능 없음', past.v.grant === null && !past.find('useFunction'));
  }
  const paper = await futureWritesPaper(ctx, '1장 논문', MINE_PAPER[spec.mine], MINE_FUNCTION[spec.mine], revise);
  if (revise) {
    ck.check('1장 같은 논문을 고쳐 승인 → 그 논문의 제의용 전시가 걷힘', !future.v.exhibits.some((x) => x.paperId === revise && x.status === 'ritual'));
  }

  // 과거: 기능 카드만 받는다(논문 원문 없음)
  await past.seat.waitFor((v) => v.grant !== null, '1장 기능 부여');
  ck.equal('1장 과거: 부여된 기능', past.v.grant?.functionId, MINE_FUNCTION[spec.mine]);
  ck.equal('1장 과거: 심사 신호', past.v.reviewSignal.state, 'approved');

  // 일부러 엉뚱한 곳에
  let wrong: string;
  const platform0 = past.v.map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:')))!;
  if (spec.mine === 'A') {
    const pocket = past.nodeWith('dark_pocket');
    await past.useFn('capture', pocket.id);
    ck.equal('1장 엉뚱: 새장에 어둠 1', past.handContents('cage', 'darkness'), 1);
    const cap = past.find('useFunction', (p) => p.op === 'capture' && p.target === stand.id);
    ck.check('1장 엉뚱: 새장이 차서 갈림길을 못 담음(비활성)', cap?.enabled === false, cap?.reason);
    wrong = `${pocket.name}의 어둠을 담음 → 새장이 차서 갈림길을 못 담음`;
  } else {
    await past.useFn('takeEmber');
    await past.useFn('releaseBird');
    ck.equal('1장 엉뚱: 불씨 1 낭비', past.resource('embers'), 1);
    wrong = `${past.node(stand.id).name}에서 빛새를 놓쳐 불씨 낭비`;
  }
  await past.walkTo(platform0.id);
  const gateLocked = await expectGateLocked(ctx, '1장 엉뚱');
  await resetTrial(ctx, '1장 되감기', 1);
  ck.equal('1장 되감기: 위치 복원', past.position, stand.id);
  if (spec.mine === 'A') ck.equal('1장 되감기: 새장 비움', past.handContents('cage', 'darkness'), 0);
  else ck.equal('1장 되감기: 불씨 복원', past.resource('embers'), 2);
  ck.check('1장 되감기: 드러난 표식 없음', past.v.revealed.length === 0);

  // 정상 경로
  if (spec.mine === 'A') {
    await past.useFn('capture', stand.id);
  } else {
    await past.useFn('takeEmber');
    ck.equal('1장 빛새: 화로 불씨 차감', past.resource('embers'), 1);
    await past.walkTo(past.nodeWith('mark').id);
    await past.useFn('releaseBird');
  }
  const mark = past.revealed('mark');
  const plat = past.platformForMark();
  await past.walkTo(plat.id);
  const resetsBefore = past.v.trial.resets;
  const gate = await past.act('pressGate', {});
  ck.equal('1장 관문 통과', phaseOf(past.v), 'gate');

  // 같은 명령 재전송 → 처음 영수증, 버전·보상 그대로
  const dup = await past.seat.sendEnvelope(gate.envelope);
  ck.check(
    '1장 관문 명령 재전송 → 처음 영수증(duplicate)',
    dup.receipt.duplicate === true && dup.receipt.status === 'committed' && dup.version === gate.version,
    `${dup.receipt.status} dup=${String(dup.receipt.duplicate)} v${dup.version}/${gate.version}`,
  );

  await future.seat.waitFor((v) => phaseOf(v) === 'gate', '1장 관문(미래)');
  ck.equal('1장 미래: 확정 전시 1개', future.v.exhibits.filter((x) => x.status === 'fixed').length, 1);
  ck.equal('1장 미래: 기능 확정 후 새장 이름', future.artifact('cage')?.name, ARTIFACTS.cage.name);

  // 확정 직후 과거 재접속(서버가 발급한 좌석 키)
  await past.seat.close();
  await past.seat.open();
  const back = await past.seat.resume();
  ck.check('1장 확정 직후 재접속: 같은 버전·같은 단계', back.version === gate.version && phaseOf(back.view) === 'gate');
  ck.equal('1장 재접속 뒤 지층 기록 1개', back.view.layers.length, 1);
  ck.equal('1장 지층 기록: 다음 장 빚 1개', back.view.layers[0]?.debts.length, 1);

  ctx.chapters.push({
    chapterId: 'mine',
    functionId: MINE_FUNCTION[spec.mine],
    functionName: FUNCTION_NAME[MINE_FUNCTION[spec.mine]!]!,
    resets: resetsBefore,
    wrong,
    gateLocked,
    // 과거 화면의 지층 요약에 적힌 다음 장 빚(관찰값)
    debt: back.view.layers[0]?.debts.length ? `다음 장 빚: ${back.view.layers[0].debts.join(' / ')}` : '다음 장 빚 없음',
    revealed: `${mark.symbol} ${mark.valueLabel}`,
    meaningSource: paper.meaningSource,
    orthodox: paper.orthodox,
  });

  await future.advance();
}

// ── 2장 · 종루 ─────────────────────────────────────────────

async function releaseDarkness(ctx: RouteCtx, nodeId: string, label: string): Promise<void> {
  const { past, ck } = ctx;
  await past.walkTo(nodeId);
  const n = past.node(nodeId);
  await past.act('resolveDebt', { op: 'releaseDarkness' });
  const d = past.v.debts.find((x) => x.kind === 'release_darkness');
  ck.equal(`${label}: 빚 회수됨`, d?.status, 'resolved');
  ck.equal(`${label}: 새장 비움`, past.handContents('cage', 'darkness'), 0);
  ctx.releaseNode = n.id;
  ctx.releaseNodeName = n.name;
  ctx.releaseLighting = n.lighting;
}

const LIGHTING_KO: Record<string, string> = { sun: '햇빛 칸', dim: '그늘 칸', dark: '어두운 칸', lamp: '등잔 칸' };
const lightingKo = (l: string | null) => (l ? (LIGHTING_KO[l] ?? l) : '-');

async function playBelfry(ctx: RouteCtx): Promise<void> {
  const { spec, past, future, ck } = ctx;
  await past.seat.waitFor((v) => chapterOf(v) === 'belfry' && phaseOf(v) === 'explore', '2장 탐색');
  checkPersons(ctx, '2장 과거', 'belfry', 'yard');
  const debtNotes: string[] = [];

  // 이전 결과 참조 (과거 화면)
  if (spec.mine === 'A') {
    ck.check('2장 과거: 이월 새장에 1장 어둠 1', past.handContents('cage', 'darkness') >= 1);
    ck.equal('2장 과거: 어둠 방출 빚 열림', past.v.debts.find((d) => d.kind === 'release_darkness')?.status, 'open');
    ck.check(
      '2장 과거: 어둠 풀기 행동이 있다',
      past.find('resolveDebt')?.enabled === true,
      past.find('resolveDebt')?.reason,
    );
  } else {
    ck.equal('2장 과거: 탄 자국 빚 열림', past.v.debts.find((d) => d.kind === 'burn_mark')?.status, 'open');
    ck.check(
      '2장 과거: 마당에 탄 자국 벽돌',
      past.v.map.nodes.some((n) => n.features.some((f) => f.tag === 'burnt_brick')),
    );
    ck.check('2장 과거: 풀 어둠 없음', !past.find('resolveDebt'));
  }
  ck.equal('2장 과거: 고착된 1장 기능', past.v.fixedFunctions[0]?.functionId, MINE_FUNCTION[spec.mine]);

  // 어둠 경로: 탐색 중 방출
  if (spec.mine === 'A' && spec.release && !spec.release.inTrialFirst) {
    await releaseDarkness(ctx, spec.release.at, '2장 방출');
    debtNotes.push(`${ctx.releaseNodeName}에서 방출(${lightingKo(ctx.releaseLighting)})`);
  }

  // 흔적 → 받침대
  let stand: PastNodeView;
  if (spec.belfry === 'C') {
    stand = past.nodeWith('frame', { stand: true });
    await past.walkTo(stand.id);
    await past.act('makeTrace', { actionId: 'hangAndStrike' });
  } else {
    await past.act('makeTrace', { actionId: 'polishInner' });
    stand = past.nodeWith('sunbeam', { stand: true });
    await past.walkTo(stand.id);
  }
  await past.act('placeOnStand');

  // 미래: 새 청동판 + 이월 새장(+ 벽돌)
  await future.seat.waitFor((v) => v.museum.some((a) => a.id === 'plate' && a.excavated), '2장 청동판 출토');
  const cageF = future.artifact('cage');
  ck.equal('2장 미래: 이월 새장', cageF?.carriedFrom ?? null, 'mine');
  ck.equal('2장 미래: 이월 새장의 고착 기능', cageF?.fixedFunction?.functionId ?? null, MINE_FUNCTION[spec.mine]);
  await future.investigate('cage', 'inner');
  const carriedKey = spec.mine === 'A' ? 'dark_residue@inner' : 'ember_scorch@inner';
  const carried = future.evidence(carriedKey);
  ck.check(`2장 미래: 1장 시험 흔적 ${carriedKey} 이 이월 새장에 남음`, carried?.chapterId === 'mine', carried?.label);

  if (spec.mine === 'B') {
    ck.check('2장 미래: 탄 자국 벽돌 출토', future.artifact('brick')?.excavated === true);
    ck.equal('2장 미래: 탄 자국 빚 열림', future.v.debts.find((d) => d.kind === 'burn_mark')?.status, 'open');
    await future.investigate('brick', 'top');
    const arrow = future.mustEvidence('burn_arrow@top');
    const brick = future.artifact('brick')!;
    const sideFaces = brick.faces.filter((f) => f.id !== 'top' && f.id !== 'site');
    const face = sideFaces.find((f) => arrow.label.includes(f.name));
    if (!face) throw new ReplayError(`탄 자국 문장에서 면을 읽지 못했다: ${arrow.label}`);
    if (spec.brickWrongFaceFirst) {
      const other = sideFaces.find((f) => f.id !== face.id)!;
      await future.investigate('brick', other.parts[0]!.id);
      ck.equal('2장 미래: 다른 면 조사로는 빚이 그대로', future.v.debts.find((d) => d.kind === 'burn_mark')?.status, 'open');
      debtNotes.push(`${other.name} 먼저 조사(무관)`);
    }
    await future.investigate('brick', face.parts[0]!.id);
    ck.equal('2장 미래: 가리킨 면 조사 → 빚 회수', future.v.debts.find((d) => d.kind === 'burn_mark')?.status, 'resolved');
    ctx.brickFaceName = face.name;
    debtNotes.push(`탄 자국 → ${face.name} 조사`);
    await past.seat.sync();
    ck.equal('2장 과거: 벽돌 빚 회수 소식', past.v.debts.find((d) => d.kind === 'burn_mark')?.status, 'resolved');
  }

  await future.investigateAll('plate');
  if (spec.mine === 'A' && ctx.releaseNodeName) {
    const band = future.evidence('ctx.belfry.black_band');
    ck.check(
      '2장 미래: 청동판 출토 맥락에 방출 자리의 검은 띠',
      !!band && band.label.includes(ctx.releaseNodeName),
      band?.label,
    );
  }

  const bp = await futureWritesPaper(ctx, '2장 논문', BELFRY_PAPER[spec.belfry], BELFRY_FUNCTION[spec.belfry]!);
  if (spec.belfry === 'D') {
    const p = future.paper(bp.paperId);
    ck.check('2장 해석 불가 문장: 전시 제목으로 보존', p.parse.unknown === true && p.title === BELFRY_PAPER.D.rawText, p.title);
  }

  // 과거: 시험
  await past.seat.waitFor((v) => v.grant !== null, '2장 기능 부여');
  ck.equal('2장 과거: 부여된 기능', past.v.grant?.functionId, BELFRY_FUNCTION[spec.belfry]);

  let firstBandId: string | null = null;
  if (spec.mine === 'A' && spec.release?.inTrialFirst) {
    await releaseDarkness(ctx, spec.release.inTrialFirst, '2장 시험 중 방출');
    debtNotes.push(`시험 중 ${ctx.releaseNodeName}에서 방출(${lightingKo(ctx.releaseLighting)})`);
    // 미래: 먼지가 흐트러진 출토 맥락을 다시 조사 → 그 자리의 검은 띠
    await future.seat.sync();
    ck.check('2장 미래: 방출 뒤 청동판 출토 맥락이 바뀜(changed)', future.artifact('plate')?.faces.some((f) => f.parts.some((p) => p.id === 'site' && p.changed)) === true);
    await future.investigate('plate', 'site');
    const band = future.evidence('ctx.belfry.black_band');
    ck.check('2장 미래: 시험 중 방출 자리의 검은 띠', !!band && band.label.includes(ctx.releaseNodeName!), band?.label);
    firstBandId = band?.id ?? null;
  }

  // 일부러 엉뚱한 곳에
  let wrong: string;
  const levers = past.nodeWith('levers');
  if (spec.belfry === 'C') {
    await past.walkTo('stair');
    await past.useFn('resonate');
    wrong = `${past.node('stair').name}(종틀 없음)에서 울림`;
  } else {
    await past.useFn('reflect', 'stair');
    wrong = `${past.node(stand.id).name}에서 ${past.node('stair').name}으로 반사(관측 틈 아님)`;
  }
  ck.equal('2장 엉뚱: 횟수 1 소모', past.v.grant?.chargesLeft, 1);
  ck.check('2장 엉뚱: 걸쇠 번호 모름', past.v.revealed.length === 0);
  await past.walkTo(levers.id);
  const gateLocked = await expectGateLocked(ctx, '2장 엉뚱', '1');
  await resetTrial(ctx, '2장 되감기', 1);
  ck.equal('2장 되감기: 위치 복원', past.position, stand.id);
  ck.equal('2장 되감기: 횟수 복원', past.v.grant?.chargesLeft, 2);

  if (spec.mine === 'A' && spec.release?.inTrialFirst) {
    // 시험 중 방출은 되감기로 취소 — 같은 빚을 두 번 적립하지 않는다
    ck.equal('2장 되감기: 방출 취소 → 빚 다시 열림', past.v.debts.find((d) => d.kind === 'release_darkness')?.status, 'open');
    ck.equal('2장 되감기: 새장에 어둠 복원', past.handContents('cage', 'darkness'), 1);
    debtNotes.push('되감기로 방출 취소');
  }

  // 정상 경로
  if (spec.belfry === 'C') await past.useFn('resonate');
  else await past.useFn('reflect', past.nodeWith('slit').id);
  const latch = past.revealed('latch');

  if (spec.mine === 'A' && spec.release?.inTrialFirst) {
    await releaseDarkness(ctx, spec.release.at, '2장 다시 방출');
    debtNotes.push(`${ctx.releaseNodeName}에서 다시 방출(${lightingKo(ctx.releaseLighting)})`);
    // 미래가 다시 조사하면 새 자리의 검은 띠만 현존
    await future.investigate('plate', 'site');
    const bands = future.v.evidence.filter((e) => e.present && e.key === 'ctx.belfry.black_band');
    ck.check(
      '2장 미래: 다시 조사 → 새 자리의 검은 띠 하나만',
      bands.length === 1 && bands[0]!.label.includes(ctx.releaseNodeName!),
      bands.map((b) => b.label).join(' / '),
    );
    ck.check(
      '2장 미래: 되감기로 사라진 검은 띠는 인용 불가(present=false)',
      !!firstBandId && future.v.evidence.some((e) => e.id === firstBandId && !e.present),
      firstBandId ?? '첫 검은 띠 없음',
    );
  }

  await past.walkTo(levers.id);
  const choice = past.leverChoice();
  const resetsBefore = past.v.trial.resets;
  await past.act('pressGate', { choice });
  ck.equal('2장 관문 통과', phaseOf(past.v), 'gate');
  await future.seat.waitFor((v) => phaseOf(v) === 'gate', '2장 관문(미래)');
  ck.equal('2장 미래: 확정 전시 2개', future.v.exhibits.filter((x) => x.status === 'fixed').length, 2);

  ctx.chapters.push({
    chapterId: 'belfry',
    functionId: BELFRY_FUNCTION[spec.belfry]!,
    functionName: FUNCTION_NAME[BELFRY_FUNCTION[spec.belfry]!]!,
    resets: resetsBefore,
    wrong,
    gateLocked,
    debt: debtNotes.join(' → '),
    revealed: `${latch.symbol} ${latch.valueLabel}`,
    meaningSource: bp.meaningSource,
    orthodox: bp.orthodox,
  });

  await past.advance();
}

// ── 3장 · 정원 ─────────────────────────────────────────────

async function playGarden(ctx: RouteCtx): Promise<void> {
  const { spec, past, future, ck } = ctx;
  await past.seat.waitFor((v) => chapterOf(v) === 'garden' && phaseOf(v) === 'explore', '3장 탐색');
  checkPersons(ctx, '3장 과거', 'garden', 'tower');
  ck.equal('3장 과거: 고착 기능 2개', past.v.fixedFunctions.map((f) => f.functionId), [MINE_FUNCTION[spec.mine], BELFRY_FUNCTION[spec.belfry]]);

  let stand: PastNodeView;
  if (spec.garden === 'E') {
    await past.walkTo(past.nodeWith('well').id);
    await past.act('makeTrace', { actionId: 'scoopWater' });
    stand = past.nodeWith('buoy', { stand: true });
    await past.walkTo(stand.id);
  } else {
    stand = past.nodeWith('filter_gate', { stand: true });
    await past.walkTo(stand.id);
    await past.act('makeTrace', { actionId: 'pourSilt' });
  }
  await past.act('placeOnStand');

  // 미래: 이월 청동판 = 다음 층의 증거
  await future.seat.waitFor((v) => v.museum.some((a) => a.id === 'bowl' && a.excavated), '3장 그릇 출토');
  const plateF = future.artifact('plate');
  ck.equal('3장 미래: 이월 청동판', plateF?.carriedFrom ?? null, 'belfry');
  ck.equal('3장 미래: 이월 청동판의 고착 기능', plateF?.fixedFunction?.functionId ?? null, BELFRY_FUNCTION[spec.belfry]);
  const plateKey = spec.belfry === 'C' ? 'vibration@rim' : 'light_mark@inner';
  await future.investigate('plate', spec.belfry === 'C' ? 'rim' : 'inner');
  const pe = future.evidence(plateKey);
  ck.check(`3장 미래: 2장 시험 흔적 ${plateKey} 이 다음 층 증거로`, pe?.chapterId === 'belfry', pe?.label);

  await future.investigateAll('bowl');
  const gp = await futureWritesPaper(ctx, '3장 논문', GARDEN_PAPER[spec.garden], GARDEN_FUNCTION[spec.garden]!);

  await past.seat.waitFor((v) => v.grant !== null, '3장 기능 부여');
  ck.equal('3장 과거: 부여된 기능', past.v.grant?.functionId, GARDEN_FUNCTION[spec.garden]);

  // 일부러 엉뚱한 곳에
  let wrong: string;
  const tower = past.nodeWith('signal_posts');
  if (spec.garden === 'E') {
    await past.walkTo(past.nodeWith('well').id);
    await past.useFn('scoop');
    const channel = past.nodeWith('filter_gate');
    await past.walkTo(channel.id);
    await past.useFn('pour');
    ck.equal('3장 엉뚱: 우물물 1 낭비', past.resource('well_water'), 2);
    wrong = `${channel.name}에 물을 부음(부표 아님)`;
  } else {
    const well = past.nodeWith('well');
    await past.useFn('filter', well.id);
    ck.equal('3장 엉뚱: 횟수 1 소모', past.v.grant?.chargesLeft, 1);
    wrong = `${well.name}을 거름(거름판 아님)`;
  }
  await past.walkTo(tower.id);
  const gateLocked = await expectGateLocked(ctx, '3장 엉뚱', 'east');
  await resetTrial(ctx, '3장 되감기', 1);
  ck.equal('3장 되감기: 위치 복원', past.position, stand.id);
  if (spec.garden === 'E') ck.equal('3장 되감기: 우물물 복원', past.resource('well_water'), 3);
  else ck.equal('3장 되감기: 횟수 복원', past.v.grant?.chargesLeft, 2);

  // 정상 경로
  if (spec.garden === 'E') {
    const well = past.nodeWith('well');
    for (let i = 0; i < 2; i++) {
      await past.walkTo(well.id);
      await past.useFn('scoop');
      await past.walkTo(stand.id);
      await past.useFn('pour');
    }
  } else {
    await past.useFn('filter', stand.id);
  }
  const pattern = past.revealed('pattern');
  await past.walkTo(tower.id);
  const choice = past.postChoice();
  // SA-R73: 관문 선택지 라벨에 2장에서 고착된 청동판 기능(기호 + 글자). payload 는 {choice} 그대로
  const belfryFn = BELFRY_FUNCTION[spec.belfry] as 'resonate' | 'reflect';
  const fin = FINAL_SIGNAL_TEXT[belfryFn];
  const icon = FUNCTIONS[belfryFn as FunctionId].icon;
  const gateActs = past.v.actions.filter((a) => a.type === 'pressGate');
  ck.check(
    '3장 관문 선택지: 모두 2장 청동판 기능(기호+글자) 라벨',
    gateActs.length === 3 && gateActs.every((a) => a.label.startsWith(`${icon} ${fin.choice} `) && Object.keys(a.payload).join() === 'choice'),
    gateActs.map((a) => `${a.label} ${JSON.stringify(a.payload)}`).join(' / '),
  );
  const resetsBefore = past.v.trial.resets;
  await past.act('pressGate', { choice });
  ck.equal('3장 관문 통과 → 도록', phaseOf(past.v), 'ended');

  ctx.chapters.push({
    chapterId: 'garden',
    functionId: GARDEN_FUNCTION[spec.garden]!,
    functionName: FUNCTION_NAME[GARDEN_FUNCTION[spec.garden]!]!,
    resets: resetsBefore,
    wrong,
    gateLocked,
    debt: null,
    revealed: `${pattern.symbol} ${pattern.valueLabel}`,
    meaningSource: gp.meaningSource,
    orthodox: gp.orthodox,
  });

  await future.seat.waitFor((v) => v.common.ended, '도록(미래)');
}

// ── 결말 단언 ───────────────────────────────────────────────

function checkEnding(ctx: RouteCtx): CatalogView | null {
  const { spec, past, future, ck } = ctx;
  ck.check('결말: 과거 ended', past.v.common.ended === true);
  ck.check('결말: 미래 ended', future.v.common.ended === true);
  const cp = past.v.catalog;
  const cf = future.v.catalog;
  if (!cp || !cf) {
    ck.check('결말: 도록이 양쪽에 있다', false);
    return null;
  }
  ck.check('결말: 두 좌석의 도록이 같다', canonicalJson(cp) === canonicalJson(cf));
  ck.equal('결말: 도록 엔트리 3개(장 순서)', cp.entries.map((e) => e.chapterId), ['mine', 'belfry', 'garden']);
  const expectNames = [MINE_FUNCTION[spec.mine], BELFRY_FUNCTION[spec.belfry], GARDEN_FUNCTION[spec.garden]].map((f) => FUNCTION_NAME[f!]);
  ck.equal('결말: 도록 마지막 면 경로', cp.route.map((r) => r.functionName), expectNames);
  ck.check('결말: 모든 엔트리 정설', cp.entries.every((e) => e.orthodox && !!e.anecdote));
  ck.check('결말: 엔트리마다 고정 증거·사용 시설·일기', cp.entries.every((e) => e.evidence.length >= 3 && e.facilities.length > 0 && e.diary.length > 0));
  ck.equal('결말: 1장 승인 문장 = 기준 문장 원문', cp.entries[0]?.sentence, MINE_PAPER[spec.mine].rawText);

  // 1장 새장 일기 — 2장 빚 회수 결과에서
  const cageDiary = cp.entries[0]?.diary ?? '';
  if (spec.mine === 'A') {
    ck.equal('결말: 새장 일기 = 방출 자리 일기', cageDiary, RELEASE_DIARY[ctx.releaseNode ?? ''] ?? '(없음)');
  } else {
    ck.equal('결말: 새장 일기 = 탄 자국 일기', cageDiary, BURN_DIARY);
  }
  const noon = canonicalJson(cp).includes('정오에 잠깐 밤이 왔다');
  const expectNoon = spec.mine === 'A' && ctx.releaseLighting === 'sun';
  ck.check(
    `결말: '정오에 잠깐 밤이 왔다' ${expectNoon ? '있음(낮 칸 방출)' : '없음'}`,
    noon === expectNoon,
    `방출 칸 ${ctx.releaseNode ?? '-'}(${ctx.releaseLighting ?? '-'})`,
  );

  // 2장 엔트리: 이전 장 빚 회수 사건
  const belfryEvents = cp.entries[1]?.events ?? [];
  if (spec.mine === 'A') {
    ck.check(
      '결말: 2장 사건에 새장 어둠 방출 자리',
      belfryEvents.some((e) => e.includes('새장 어둠') && !!ctx.releaseNodeName && e.includes(ctx.releaseNodeName)),
      belfryEvents.join(' / '),
    );
  } else {
    ck.check(
      '결말: 2장 사건에 벽돌 탄 자국 면',
      belfryEvents.some((e) => e.includes('탄 자국') && !!ctx.brickFaceName && e.includes(ctx.brickFaceName)),
      belfryEvents.join(' / '),
    );
  }
  // 3장: 2장 고착 기능으로 마지막 신호
  const belfryFn = BELFRY_FUNCTION[spec.belfry] as 'resonate' | 'reflect';
  const fin = FINAL_SIGNAL_TEXT[belfryFn];
  ck.check(
    '결말: 3장 마지막 신호 = 2장 기능(청동판 동작 + 고착 기능 이름)',
    (cp.entries[2]?.events ?? []).some((e) => e.includes(fin.action) && e.includes(FUNCTIONS[belfryFn as FunctionId].name)),
    (cp.entries[2]?.events ?? []).join(' / '),
  );
  // 4차 시제 통일: 마지막 신호 사건 문장은 과거형 — 상수(FINAL_SIGNAL_TEXT.action)가 과거형이고, 도록 사건이 그 상수로 시작해 과거형으로 끝난다
  ck.check(`결말: 3장 마지막 신호 동작(상수)은 과거형 — ${fin.action}`, endsInPastTense(fin.action), fin.action);
  const finalSignal = (cp.entries[2]?.events ?? []).filter((e) => e.startsWith(fin.action));
  ck.check(
    '결말: 3장 마지막 신호 사건은 과거형 동작으로 시작해 과거형으로 끝난다(현재형 울린다·던진다 없음)',
    finalSignal.length === 1 && finalSignal.every((e) => endsInPastTense(e) && !/울린다|던진다/.test(e)),
    (cp.entries[2]?.events ?? []).join(' / '),
  );
  // 지층·도록의 사건·일기 문장은 모두 과거형으로 끝난다(시제 통일 회귀 — 승인 문장·맺음말 표제는 화자 문장이라 제외)
  const notPast = cp.entries.flatMap((e) => [...e.events, e.diary].filter((t) => !endsInPastTense(t)).map((t) => `${e.chapterId}: ${t}`));
  ck.check('결말: 도록 사건·일기 문장은 모두 과거형', notPast.length === 0, notPast.join(' / '));
  // SA-R73: 마지막 면의 사용 시설에 청동판(공명|반사)
  ck.check(
    `결말: 3장 사용 시설에 ${fin.facility}(엔트리·마지막 면)`,
    (cp.entries[2]?.facilities ?? []).includes(fin.facility) && (cp.route[2]?.facilities ?? []).includes(fin.facility),
    `${(cp.entries[2]?.facilities ?? []).join(',')} | ${(cp.route[2]?.facilities ?? []).join(',')}`,
  );
  ck.check('결말: 맺음말 = 2장 기능 일기 + 표제', cp.closing.startsWith(fin.diary) && cp.closing.endsWith('학계에서는 이것을 새장으로 본다.'));
  // §13 승인 문장: 원문이 확정 뜻을 그대로 말할 때만 원문, 아니면 타일 조립 문장(원문은 전시 제목으로 남는다)
  const bpS = BELFRY_PAPER[spec.belfry];
  ck.equal('결말: 2장 승인 문장 = 타일 조립 문장', cp.entries[1]?.sentence, renderMeaning(bpS.tiles!));
  if (spec.belfry === 'D') {
    ck.check(
      '결말: 2장 해석 불가 원문은 승인 문장이 아니라 전시 제목으로',
      cp.entries[1]?.sentence !== bpS.rawText && cp.entries[1]?.title === bpS.rawText,
      `${cp.entries[1]?.title} / ${cp.entries[1]?.sentence}`,
    );
  }
  const gpS = GARDEN_PAPER[spec.garden];
  ck.equal(
    `결말: 3장 승인 문장 = ${spec.garden === 'E' ? '원문(확정 뜻을 그대로 말함)' : '타일 조립 문장'}`,
    cp.entries[2]?.sentence,
    spec.garden === 'E' ? gpS.rawText : renderMeaning(gpS.tiles!),
  );
  // SA-R51: 인물은 도록에도 없다
  const cpJson = canonicalJson(cp);
  ck.check(
    '결말: 도록에 인물(태그·☺·라벨) 없음',
    !cpJson.includes('person:') && !cpJson.includes('☺') && !cpJson.includes(PERSON_RULE_NOTE),
  );
  // 같은 논문을 고쳐 고착하면 그 논문의 제의용 전시는 확정 전시로 대체된다
  ck.equal('결말: 남은 제의용 전시 없음', cp.rituals.length, 0);

  // 보상 관문당 1회
  const fixed = future.v.exhibits.filter((x) => x.status === 'fixed');
  ck.equal('결말: 확정 전시 3개(관문당 1회)', fixed.map((x) => x.chapterId), ['mine', 'belfry', 'garden']);
  ck.equal('결말: 지층 기록 3개', future.v.layers.length, 3);
  return cp;
}

export async function runRoute(spec: RouteSpec, wsUrl: string, seed: number | null): Promise<RouteResult> {
  const t0 = performance.now();
  const ck = new Checker();
  const clock = new RoomClock();
  const pastSeat = new WsSeat<PastView>(wsUrl, `${spec.id}.past`, clock);
  const futureSeat = new WsSeat<FutureView>(wsUrl, `${spec.id}.future`, clock);
  const ctx: RouteCtx = {
    spec,
    past: new PastBot(pastSeat),
    future: new FutureBot(futureSeat),
    ck,
    chapters: [],
    workarounds: [],
    releaseLighting: null,
    releaseNode: null,
    releaseNodeName: null,
    brickFaceName: null,
  };
  let error: string | null = null;
  let catalog: CatalogView | null = null;
  let intruder: WsSeat<unknown> | null = null;
  try {
    // 방 만들기 · 방 코드로 역할 하나씩
    await pastSeat.open();
    const options: Record<string, unknown> = seed === null ? {} : { [REPLAY_SEED_OPTION]: seed };
    const room = await pastSeat.create(GAME_ID, options);
    const pj = await pastSeat.join(GAME_ID, room.roomCode, 'past');
    await futureSeat.open();
    const fj = await futureSeat.join(GAME_ID, room.roomCode, 'future');
    ck.check(
      '입장 결과 {gameId,roomId,seatId,reconnectKey,version,view}',
      [pj, fj].every((j) => j.gameId === GAME_ID && j.roomId === room.roomId && !!j.reconnectKey && typeof j.version === 'number' && !!j.view),
    );
    ck.check('두 좌석 재접속 키가 다르다', pj.reconnectKey !== fj.reconnectKey);
    ck.equal('과거 뷰 역할', (pj.view as PastView).role, 'past');
    ck.equal('미래 뷰 역할', (fj.view as FutureView).role, 'future');
    // 방 코드는 좌석 소유권이 아니다
    intruder = new WsSeat<unknown>(wsUrl, `${spec.id}.intruder`, new RoomClock());
    await intruder.open();
    let taken = '';
    try {
      await intruder.join(GAME_ID, room.roomCode, 'past');
    } catch (e) {
      taken = (e as Error).message;
    }
    ck.check('방 코드만으로 앉은 좌석을 가져올 수 없다(seat_taken)', taken.includes('seat_taken'), taken || '입장됨');
    await intruder.close();

    await playMine(ctx);
    await playBelfry(ctx);
    await playGarden(ctx);
    catalog = checkEnding(ctx);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    await Promise.allSettled([pastSeat.close(), futureSeat.close(), intruder?.close()]);
  }

  // 정보 분리 감사 — 각 좌석이 받은 원문
  const auditPast = auditPastRaw(pastSeat.raw, futureTexts(spec));
  const auditFuture = auditFutureRaw(futureSeat.raw);
  ck.check('정보 분리: 과거 수신 원문에 미래 비공개 없음', auditPast.issues.length === 0, auditPast.issues.slice(0, 3).map((i) => `${i.needle}: ${i.excerpt}`).join(' | '));
  ck.check('정보 분리: 미래 수신 원문에 과거 비공개·비밀 없음', auditFuture.issues.length === 0, auditFuture.issues.slice(0, 3).map((i) => `${i.needle}: ${i.excerpt}`).join(' | '));
  // 음성 대조: 감사가 헛돌지 않는지 — 상대 좌석 원문을 넣으면 반드시 걸려야 한다
  ck.check('감사 음성 대조: 과거 원문을 미래 기준으로 검사하면 걸린다', auditFutureRaw(pastSeat.raw).issues.length > 0);
  ck.check('감사 음성 대조: 미래 원문을 과거 기준으로 검사하면 걸린다', auditPastRaw(futureSeat.raw, futureTexts(spec)).issues.length > 0);
  ck.check('낡은 버전 재시도 없음(순차 진행)', pastSeat.staleRetries + futureSeat.staleRetries === 0);

  const failures = ck.failures;
  const hash = catalog ? catalogHash(catalog) : null;
  return {
    id: spec.id,
    seed,
    ok: error === null && failures.length === 0,
    error,
    failures,
    checks: ck.records.length,
    chapters: ctx.chapters,
    commands: { past: pastSeat.sent, future: futureSeat.sent, total: pastSeat.sent + futureSeat.sent },
    staleRetries: pastSeat.staleRetries + futureSeat.staleRetries,
    ms: Math.round(performance.now() - t0),
    catalogHash: hash,
    routeString: catalog ? catalog.route.map((r) => r.functionName).join(' → ') : null,
    cageDiary: catalog?.entries[0]?.diary ?? null,
    noonNight: catalog ? canonicalJson(catalog).includes('정오에 잠깐 밤이 왔다') : false,
    audit: { past: auditPast, future: auditFuture },
    workarounds: ctx.workarounds,
    catalog,
  };
}

// ─────────────────────────────────────────────────────────────
// 전체
// ─────────────────────────────────────────────────────────────

export async function runAllRoutes(opts: RunOptions): Promise<RunResult> {
  const t0 = performance.now();
  const routes = opts.routes ?? ROUTES;
  // 시드를 고정할 때만 시드 고정 어댑터를 쓴다. 서버 시드 모드는 startServer 기본(cageAdapter 원본) 그대로.
  const server: RunningServer = await startServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    quiet: true,
    ...(opts.seedBase === null ? {} : { adapters: [seededCageAdapter()] }),
  });
  const results: RouteResult[] = [];
  try {
    for (let i = 0; i < routes.length; i++) {
      const spec = routes[i]!;
      const seed = opts.seedBase === null ? null : opts.seedBase + i;
      const r = await runRoute(spec, server.wsUrl, seed);
      opts.log?.(`  ${r.ok ? '통과' : '실패'} ${r.id} (시드 ${seed ?? '서버'}) ${r.ms}ms 명령 ${r.commands.total} 단언 ${r.checks}`);
      results.push(r);
    }
  } finally {
    await server.close();
  }
  return { ok: results.every((r) => r.ok), routes: results, ms: Math.round(performance.now() - t0), server: { wsUrl: server.wsUrl } };
}

/** 리플레이 전체: 8경로 × (결정론 비교면 2회) */
export async function runReplay(opts: { seedBase: number | null; determinism: boolean; routes?: RouteSpec[]; log?: (s: string) => void }): Promise<ReplayReport> {
  const runs: RunResult[] = [];
  const times = opts.determinism && opts.seedBase !== null ? 2 : 1;
  for (let k = 0; k < times; k++) {
    opts.log?.(`${k + 1}회차 재생 (새 서버, :memory:)`);
    const runOpts: RunOptions = { seedBase: opts.seedBase };
    if (opts.routes) runOpts.routes = opts.routes;
    if (opts.log) runOpts.log = opts.log;
    runs.push(await runAllRoutes(runOpts));
  }
  const first = runs[0]!;
  const second = runs[1];
  const pairs = first.routes.map((r) => {
    const s = second?.routes.find((x) => x.id === r.id);
    const sh = s?.catalogHash ?? null;
    return { id: r.id, first: r.catalogHash, second: sh, same: !!r.catalogHash && r.catalogHash === sh };
  });
  const hashes = first.routes.map((r) => r.catalogHash).filter((h): h is string => !!h);
  const distinct = new Set(hashes).size === hashes.length;
  const checked = !!second;
  const detOk = !checked || pairs.every((p) => p.same);
  return {
    ok: runs.every((r) => r.ok) && detOk && distinct,
    runs,
    determinism: { checked, ok: detOk, pairs, distinct },
    env: { node: process.version, platform: process.platform, arch: process.arch },
    seedBase: opts.seedBase,
  };
}
