/**
 * 1인 연습(공개 튜토리얼) 단계 판정 — 순수 함수. [담당: ux-tutorial]
 *
 * 입력은 연습에서 이미 받아 둔 두 좌석 뷰(과거·미래)뿐이다. 연습은 공개 튜토리얼이라 두 뷰를 함께 읽어도 되지만,
 * 이 모듈은 2인 본편에서는 호출되지 않는다(App 은 state/selectors.ts 의 practiceViews() 가 null 이면 안내를 그리지 않음).
 *
 * 체크리스트: 흔적 남기기 → 받침대 → 조사 → 문장·인용 → 심사 → 제출 → 기능 사용 → 표식 발판 → 관문 → 도록
 * 각 단계의 '끝남'은 뷰에 드러난 사실로만 판정한다. '지금' 단계는 끝나지 않은 첫 단계다.
 */
import {
  ARTIFACTS,
  CHAPTERS,
  FUNCTIONS,
  type ArtifactId,
  type ChapterDef,
  type FunctionDef,
  type FutureView,
  type PaperView,
  type PastView,
  type Phase,
  type Role,
} from '@cage/game';

export type StepId = 'trace' | 'stand' | 'investigate' | 'write' | 'review' | 'submit' | 'use' | 'platform' | 'gate' | 'catalog';
export type StepStatus = 'done' | 'now' | 'todo';

export interface TutorialStep {
  id: StepId;
  title: string;
  /** 이 단계를 조작하는 좌석 (도록은 어느 쪽이든 null) */
  seat: Role | null;
  status: StepStatus;
}

export interface TutorialTip {
  tone: 'info' | 'warn';
  text: string;
}

export interface TutorialNow {
  id: StepId;
  /** 0부터 */
  index: number;
  total: number;
  seat: Role | null;
  title: string;
  /** 지금 해야 할 일 */
  todo: string;
  /** 왜 — 규칙 한 줄 */
  why: string;
  /** 상황별 덧붙임(경고·요령) */
  tips: TutorialTip[];
}

export interface TutorialState {
  steps: TutorialStep[];
  /** null 이면 모든 단계를 마쳤다 */
  now: TutorialNow | null;
  doneCount: number;
  complete: boolean;
  phase: Phase;
}

export interface TutorialInput {
  past?: PastView;
  future?: FutureView;
}

/** 두 기준 문장 (원 명세) — 같은 새장·안쪽 그을음에서 두 학설이 모두 성립한다 */
export const STANDARD_SENTENCES: { functionId: 'dark_contain' | 'fire_spirit'; text: string }[] = [
  { functionId: 'dark_contain', text: '광부들은 이 새장에 어둠을 잡아두었다' },
  { functionId: 'fire_spirit', text: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다' },
];

const STEP_META: { id: StepId; title: string; seat: Role | null }[] = [
  { id: 'trace', title: '흔적 남기기', seat: 'past' },
  { id: 'stand', title: '받침대에 올려 두기', seat: 'past' },
  { id: 'investigate', title: '유물 조사', seat: 'future' },
  { id: 'write', title: '문장 쓰기·증거 인용', seat: 'future' },
  { id: 'review', title: '심사 받기', seat: 'future' },
  { id: 'submit', title: '제출 — 기능 부여', seat: 'future' },
  { id: 'use', title: '기능 사용', seat: 'past' },
  { id: 'platform', title: '표식 발판으로', seat: 'past' },
  { id: 'gate', title: '관문 통과', seat: 'past' },
  { id: 'catalog', title: '도록', seat: null },
];

const PHASE_ORDER: Phase[] = ['explore', 'excavate', 'review', 'trial', 'gate', 'ended'];

function phaseIndex(p: Phase): number {
  const i = PHASE_ORDER.indexOf(p);
  return i < 0 ? 0 : i;
}

function uniq<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

/** 이 장의 새 유물과 그 유물로 성립하는 기능들(근거 사전) */
function chapterRules(def: ChapterDef) {
  const artifact: ArtifactId = def.newArtifacts[0] ?? 'cage';
  const fns: FunctionDef[] = Object.values(FUNCTIONS).filter((f) => f.artifact === artifact);
  const formKeys = uniq(fns.flatMap((f) => f.requiredForm));
  const traceKeys = uniq(fns.flatMap((f) => f.requiredTrace as string[]));
  const ctxKeys = uniq(fns.flatMap((f) => f.orthodoxContext));
  const adef = ARTIFACTS[artifact];
  const partName = (id: string) => adef.parts.find((p) => p.id === id)?.name ?? id;
  const formParts = uniq(adef.staticEvidence.filter((e) => formKeys.includes(e.key)).map((e) => partName(e.partId)));
  const goodTraceActions = def.traceActions.filter((t) => t.artifact === artifact && traceKeys.includes(t.produces));
  const otherTraceActions = def.traceActions.filter((t) => t.artifact === artifact && !traceKeys.includes(t.produces));
  const traceParts = uniq(goodTraceActions.map((t) => partName(t.partId)));
  const stands = def.nodes
    .filter((n) => n.stand)
    .map((n) => ({
      node: n,
      fn: fns.find((f) => f.orthodoxContext.includes(n.stand!.contextKey)) ?? null,
    }));
  const markNode = def.nodes.find((n) => n.features.includes('mark')) ?? null;
  const furnaceNode = def.nodes.find((n) => n.features.includes('furnace')) ?? null;
  return { artifact, fns, formKeys, traceKeys, ctxKeys, formParts, traceParts, goodTraceActions, otherTraceActions, stands, markNode, furnaceNode, partName };
}

function quoteList(xs: string[]): string {
  return xs.map((x) => `‘${x}’`).join('·');
}

/** 가장 최근에 심사받은 논문 */
function latestReviewed(papers: PaperView[]): PaperView | undefined {
  let best: PaperView | undefined;
  for (const p of papers) {
    if (!p.review) continue;
    if (!best || (best.review && p.review.tick >= best.review.tick)) best = p;
  }
  return best;
}

/**
 * 두 좌석 뷰 → 튜토리얼 상태.
 * 뷰 하나가 아직 없으면(연결 중) 그 좌석에서만 알 수 있는 단계는 '끝나지 않음'으로 본다.
 */
export function deriveTutorial(input: TutorialInput): TutorialState {
  const { past, future } = input;
  // 두 좌석 뷰는 소켓마다 따로 도착한다 — 단계(phase)는 더 최신(버전이 큰) 뷰를 따른다
  const common = past && future ? (future.common.version > past.common.version ? future.common : past.common) : (past?.common ?? future?.common);
  const phase: Phase = common?.chapter.phase ?? 'explore';
  const pi = phaseIndex(phase);
  const chapterId = common?.chapter.id ?? 'mine';
  const def = CHAPTERS[chapterId];
  const R = chapterRules(def);

  // ── 과거 쪽 사실 ──
  const hand = past?.hand.find((a) => a.id === R.artifact);
  const traces = hand?.traces ?? [];
  const goodTraceInHand = traces.some((t) => R.traceKeys.includes(t.key));
  const here = past?.map.nodes.find((n) => n.here);
  const mark = past?.revealed.find((r) => r.kind === 'mark') ?? null;
  const grant = past?.grant ?? future?.grant ?? null;
  const contents = hand?.contents ?? [];
  const held = (kind: string) => contents.find((c) => c.kind === kind)?.amount ?? 0;
  const embers = past?.resources.find((r) => r.id === 'embers')?.amount;

  // ── 미래 쪽 사실 ──
  const ev = (future?.evidence ?? []).filter((e) => e.present && e.artifactId === R.artifact);
  const hasForm = ev.some((e) => e.kind === 'form' && R.formKeys.includes(e.key));
  const hasTrace = ev.some((e) => e.kind === 'trace' && R.traceKeys.includes(e.key));
  const hasCtx = ev.some((e) => e.kind === 'context');
  const hasOrthodoxCtx = ev.some((e) => e.kind === 'context' && R.ctxKeys.includes(e.key));
  const papers = future?.papers ?? [];
  const goodTraceSeen = ev.some((e) => e.kind === 'trace' && R.traceKeys.includes(e.key));

  // ── 단계별 끝남 ──
  const done: Record<StepId, boolean> = {
    trace: pi >= 3 || goodTraceInHand || goodTraceSeen,
    stand: pi >= 1 || !!hand?.placedAt,
    investigate: pi >= 3 || (hasForm && hasTrace),
    write: pi >= 3 || papers.some((p) => !!p.meaning && p.citedEvidenceIds.length > 0),
    review: pi >= 3 || papers.some((p) => p.review?.verdict === 'approved' && !p.reviewStale),
    submit: pi >= 3,
    use: pi >= 4 || !!mark,
    platform: pi >= 4 || (!!mark && !!here && here.features.some((f) => f.tag.startsWith('platform:') && f.symbol === mark.symbol)),
    gate: pi >= 4,
    catalog: pi >= 5,
  };

  const firstOpen = STEP_META.findIndex((m) => !done[m.id]);
  const steps: TutorialStep[] = STEP_META.map((m, i) => ({
    id: m.id,
    title: m.title,
    seat: m.seat,
    status: done[m.id] ? 'done' : i === firstOpen ? 'now' : 'todo',
  }));
  const doneCount = steps.filter((s) => s.status === 'done').length;
  if (firstOpen < 0) {
    return { steps, now: null, doneCount, complete: true, phase };
  }

  const meta = STEP_META[firstOpen]!;
  const tips: TutorialTip[] = [];
  let todo = '';
  let why = '';

  switch (meta.id) {
    case 'trace': {
      const good = R.goodTraceActions[0];
      todo = good
        ? `과거 화면 ‘행동’의 ‘흔적 남기기’에서 ‘${good.label}’를 누른다.`
        : '과거 화면 ‘행동’의 ‘흔적 남기기’에서 물건에 흔적을 남긴다.';
      why = '흔적은 미래가 읽는 유일한 증거다. 흔적에는 안/밖 위치와 생긴 시점이 기록되고, 동적 흔적 없이는 어떤 학설도 승인되지 않는다.';
      if (traces.length > 0 && !goodTraceInHand) {
        tips.push({
          tone: 'warn',
          text: `지금 남긴 흔적은 ${quoteList(uniq(traces.map((t) => t.label.split(' — ')[0] ?? t.label)))}뿐이다. 바깥 흔적은 안쪽 잔여물 근거가 될 수 없다 — 대조 실험으로 남겨 두고 안쪽에도 문질러 보자.`,
        });
      } else if (R.otherTraceActions.length) {
        tips.push({
          tone: 'info',
          text: `${quoteList(R.otherTraceActions.map((t) => t.label))}는 대조 실험이다 — 남겨도 되지만 심사에서 근거가 되지 않는다.`,
        });
      }
      if (pi >= 1) tips.push({ tone: 'info', text: '이미 받침대에 올렸어도 흔적은 계속 더할 수 있다. 미래 쪽 부위에 먼지가 흐트러진 표시가 생긴다.' });
      break;
    }
    case 'stand': {
      const standNames = R.stands.map((s) => s.node.name);
      todo = `지도에서 받침대(⊓)가 있는 칸(${standNames.join(' 또는 ')})으로 이동해 ‘받침대에 물건 올려 두기’를 누른다.`;
      why = '올려 둔 자리가 미래가 읽는 출토 맥락이 된다. 받침대에 올려야 미래의 발굴대에 물건이 나타난다.';
      const map = R.stands.filter((s) => s.fn).map((s) => `${s.node.stand!.name} → ${s.fn!.icon} ${s.fn!.name}의 정설 맥락`);
      if (map.length) tips.push({ tone: 'info', text: `${map.join(' / ')}. 맥락은 선택 근거라 어디에 두어도 승인은 된다.` });
      if (here && !here.stand) tips.push({ tone: 'info', text: `지금 선 ‘${here.name}’에는 받침대가 없다.` });
      break;
    }
    case 'investigate': {
      const parts = uniq([...R.formParts, ...R.traceParts, '출토 맥락']);
      todo = `미래 화면 ‘유물 뷰어’에서 면을 돌려(◀ ▶ 또는 면 바로 가기) ${quoteList(parts)}을 돋보기(⌕)로 조사한다.`;
      why = '미래는 자기가 조사한 증거만 인용할 수 있다. 과거의 화면은 볼 수 없고, 유물에 남은 흔적만 읽는다.';
      tips.push({
        tone: 'info',
        text: `조사 현황: ▣ 형태 ${hasForm ? '✓' : '○'} · ≋ 흔적 ${hasTrace ? '✓' : '○'} · ⌖ 맥락 ${hasCtx ? '✓' : '○'}`,
      });
      const changed = future?.museum.find((a) => a.id === R.artifact)?.faces.some((f) => f.parts.some((p) => p.changed));
      if (changed) tips.push({ tone: 'warn', text: '먼지가 흐트러진(⟳) 부위가 있다 — 조사한 뒤 과거가 흔적을 더했다. 다시 조사해야 내용이 보인다.' });
      break;
    }
    case 'write': {
      todo = '‘과거형 문장’에 학설을 쓰고(또는 타일로 뜻 조립), 증거 보드에서 형태·흔적·맥락을 체크해 인용한 뒤 ‘저장하고 심사 받기’를 누른다.';
      why = '자유 문장·제목은 전시용이다. 심사에는 확정한 뜻(해석 후보 또는 타일)과 인용한 증거만 쓰인다.';
      tips.push({
        tone: 'info',
        text: `기준 문장 — ${STANDARD_SENTENCES.map((s, i) => `${i === 0 ? '①' : '②'} 「${s.text}」(${FUNCTIONS[s.functionId].icon} ${FUNCTIONS[s.functionId].name})`).join(' ')}. 같은 증거에서 둘 다 성립한다.`,
      });
      tips.push({ tone: 'info', text: '해석 후보가 둘 이상이면 작성자가 고른다. 사전에 없는 문구는 전시 제목으로 보존되고, 타일로 뜻을 확정한다.' });
      if (papers.some((p) => !p.meaning)) tips.push({ tone: 'warn', text: '저장한 논문 중 뜻이 미확정인 것이 있다 — ‘편집 불러오기’로 해석 후보를 고르거나 타일로 확정해 다시 저장하자.' });
      if (papers.some((p) => !!p.meaning && p.citedEvidenceIds.length === 0)) tips.push({ tone: 'warn', text: '인용한 증거가 없는 논문이 있다 — 증거 보드에서 체크해 인용하자.' });
      break;
    }
    case 'review': {
      todo = '논문 목록에서 ‘심사 받기’(또는 작성 칸의 ‘저장하고 심사 받기’)를 누른다.';
      why = '승인 조건은 호환되는 형태 + 동적 흔적이다. 장소(맥락)만으로 흔적을 대신할 수 없고, 맥락까지 갖추면 정설 표식이 붙는다.';
      const last = latestReviewed(papers);
      if (last?.review && last.reviewStale) {
        tips.push({ tone: 'warn', text: '유물이 바뀌어(새 흔적) 심사서가 낡았다(⟳) — 다시 심사를 받자.' });
      } else if (last?.review?.verdict === 'rejected') {
        tips.push({
          tone: 'warn',
          text: '기각 — ‘제의용 도구, 재검토 대기’로 전시된다. 수정 기회는 줄지 않는다. 심사서의 ‘부족한 근거’와 ‘다음 행동’을 보고 고쳐 다시 심사하자.',
        });
      }
      break;
    }
    case 'submit': {
      todo = '승인된 논문의 ‘제출 — 과거에게 기능 부여’를 누른다.';
      why = '승인된 학설 하나가 과거에게 유한한 기능 1개를 준다. 과거에게는 기능 아이콘·동작 힌트만 가고 문장·제목은 가지 않는다.';
      if (hasOrthodoxCtx) tips.push({ tone: 'info', text: '관련 출토 맥락까지 인용했다면 심사서에 ★ 정설 표식이 붙고 도록에 일화가 실린다.' });
      break;
    }
    case 'use': {
      const fid = grant?.functionId;
      const markName = R.markNode?.name ?? '표식이 있는 칸';
      if (fid === 'fire_spirit') {
        const op = (o: string) => FUNCTIONS.fire_spirit.ops.find((x) => x.op === o)?.label ?? o;
        if (held('ember') > 0) {
          todo = `새장에 빛새(불씨)가 있다. ‘${markName}’으로 가서 ‘기능 사용’의 ‘${op('releaseBird')}’를 누른다.`;
        } else {
          todo = `‘${R.furnaceNode?.name ?? '화로'}’에서 ‘기능 사용’의 ‘${op('takeEmber')}’ → ‘${markName}’으로 가서 ‘${op('releaseBird')}’.`;
        }
        if (embers === 0 && held('ember') === 0) {
          tips.push({ tone: 'warn', text: '화로의 불씨를 다 썼다 — ‘시험 되감기’로 시험 시작 상태(불씨·위치·흔적)로 돌아가자. 빚과 보상은 쌓이지 않는다.' });
        }
      } else if (fid === 'dark_contain') {
        const op = FUNCTIONS.dark_contain.ops[0]?.label ?? '어둠 담기';
        todo = `‘${markName}’ 또는 그 옆 칸에서 ‘기능 사용’의 ‘${op} → ${markName}’(그 칸에 서 있으면 ‘→ 지금 칸’)을 누른다.`;
        if (held('darkness') > 0) {
          tips.push({ tone: 'warn', text: '새장이 이미 찼다 — 표식 없는 어둠을 담았다. ‘시험 되감기’로 시험 시작 상태로 돌아가자. 빚과 보상은 쌓이지 않는다.' });
        }
      } else {
        todo = '과거 화면 ‘기능 카드’를 보고 ‘기능 사용’ 버튼으로 표식이 있는 곳에 기능을 쓴다.';
      }
      const f = fid ? FUNCTIONS[fid] : null;
      why = f
        ? `기능은 기능 표의 거리·대상 안에서만 작동한다(${f.icon} ${f.name}: ${f.rangeLabel}). 엉뚱한 곳에 쓰면 오류가 아니라 낭비 — 되감기로 회복한다.`
        : '기능은 기능 표의 거리·대상 안에서만 작동한다. 엉뚱한 곳에 쓰면 낭비 — 되감기로 회복한다.';
      tips.push({ tone: 'info', text: '그동안 미래는 ‘힌트 보내기’로 동작 아이콘만 보낼 수 있다(쪽지 없음).' });
      break;
    }
    case 'platform': {
      const target = mark ? past?.map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === mark.symbol)) : undefined;
      todo = mark
        ? `드러난 표식은 ${mark.symbol} ${mark.valueLabel}. 지도에서 ‘${target?.name ?? `${mark.valueLabel} 발판`}’으로 이동한다.`
        : '드러난 표식과 같은 무늬의 발판으로 이동한다.';
      why = '드러난 표식은 과거에게만 보인다. 길을 고르는 것은 현장의 과거다.';
      break;
    }
    case 'gate': {
      const g = past?.actions.find((a) => a.type === 'pressGate');
      todo = `발판 위에서 ‘행동’의 ‘관문 통과${g ? ` — ${g.label}` : ''}’을 누른다.`;
      why = '관문을 넘으면 그때의 기능과 결과만 지층 기록에 고정된다. 넘기 전에는 되감거나 가설 수정을 요청할 수 있다.';
      break;
    }
    case 'catalog': {
      todo = '도록에서 ‘인쇄’ 또는 HTML·JSON 저장을 해 본다.';
      why = '도록에는 고정된 실제 증거·승인 문장·사용 시설·아이의 일기가 전시품마다 실린다.';
      break;
    }
  }

  return {
    steps,
    now: { id: meta.id, index: firstOpen, total: STEP_META.length, seat: meta.seat, title: meta.title, todo, why, tips },
    doneCount,
    complete: false,
    phase,
  };
}

/** 단계 상태 기호 + 글자 (색만으로 구별하지 않는다) */
export const STEP_STATUS_TEXT: Record<StepStatus, { sym: string; text: string }> = {
  done: { sym: '✓', text: '끝남' },
  now: { sym: '▶', text: '지금' },
  todo: { sym: '○', text: '남음' },
};
