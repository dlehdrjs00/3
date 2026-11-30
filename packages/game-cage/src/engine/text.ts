/**
 * 엔진 문구 — 시설 이름, 드러난 값 표시, 담긴 것, 빚 문장, 단계 라벨.
 * 원칙: LayerEvent.text 와 미래 피드에는 칸 이름·비밀 값(표식/걸쇠/문양)을 넣지 않는다.
 *       비밀 값은 LayerEvent.data 에만 두고(미래 투영 때 제거), 과거 피드·도록에서만 풀어 쓴다.
 */
import type {
  ArtifactId,
  DebtState,
  DebtView,
  GameState,
  Phase,
  RevealView,
  Role,
} from '../contract.ts';
import { ARTIFACTS } from '../content/artifacts.ts';
import { DIRECTION_LABELS, LATCH_LABELS, MARK_LABELS, PATTERN_LABELS } from '../content/labels.ts';
import { CHAPTERS } from '../content/chapters.ts';
import { fixedFunctionOf, josa } from './util.ts';

/** 사용 시설 이름(도록·지층 기록용). 칸 이름·비밀 값과 겹치지 않게 짓는다. */
export const FACILITY = {
  pocket: '통로의 고인 어둠',
  markFloor: '갈림길 바닥 표식',
  furnace: '화로',
  platformGate: '발판 관문',
  frame: '종틀과 추',
  sunbeam: '창턱 햇빛',
  slit: '관측 틈',
  levers: '걸쇠 레버',
  well: '우물',
  buoy: '부표',
  filterGate: '거름판',
  waterwheel: '수차',
  signalPosts: '신호 기둥',
} as const;

export type SecretKind = 'mark' | 'latch' | 'pattern';

export function secretLabel(kind: SecretKind, value: string): { label: string; symbol: string } {
  if (kind === 'mark') return MARK_LABELS[value as keyof typeof MARK_LABELS] ?? { label: value, symbol: '?' };
  if (kind === 'latch') return LATCH_LABELS[value as keyof typeof LATCH_LABELS] ?? { label: value, symbol: '?' };
  return PATTERN_LABELS[value as keyof typeof PATTERN_LABELS] ?? { label: value, symbol: '?' };
}

/** 사건 data 에 비밀 값을 싣는다(미래 투영 때 data 는 제거된다) */
export function secretData(kind: SecretKind, value: string): Record<string, string> {
  const l = secretLabel(kind, value);
  return { secret: kind, value, valueLabel: l.label, symbol: l.symbol };
}

const REVEAL_TITLE: Record<SecretKind, string> = {
  mark: '갈림길 표식',
  latch: '떨린 걸쇠 번호',
  pattern: '신호 문양',
};

/** 과거 전용: 드러난 정보 */
export function revealViews(state: GameState): RevealView[] {
  const out: RevealView[] = [];
  const r = state.chapter.world.revealed;
  for (const kind of ['mark', 'latch', 'pattern'] as SecretKind[]) {
    const v = r[kind];
    if (!v) continue;
    const l = secretLabel(kind, v);
    out.push({ kind, label: REVEAL_TITLE[kind], valueLabel: l.label, symbol: l.symbol });
  }
  return out;
}

/** 그릇 내용물 라벨 */
export const CONTENT_LABELS: Record<string, string> = {
  darkness: '담긴 어둠',
  ember: '빛새(불씨)',
  water: '물',
};

/** 미래에게 보이는 유물 이름: 기능 확정 전에는 unknownName */
export function futureArtifactName(state: GameState, id: ArtifactId): string {
  const def = ARTIFACTS[id];
  return fixedFunctionOf(state, id) ? def.name : def.unknownName;
}

export function lightingText(lighting: string): string {
  return lighting === 'sun' ? '햇빛 드는 칸' : lighting === 'dim' ? '빛이 조금 드는 칸' : lighting === 'dark' ? '어두운 칸' : '등잔 불빛 칸';
}

/** 빚 라벨은 양쪽에 보이므로 양(손에 든 내용물)을 넣지 않는다 — 양은 Debt.data.amount 에만 */
export function debtLabelRelease(): string {
  return '새장에 담아 온 지난 지층의 어둠 — 다음 지층에서 풀어 주어야 한다';
}
export const DEBT_LABEL_BURN = '빛새가 스친 탄 자국 — 다음 지층에서 그 흔적을 읽어야 한다';

/** 역할별 빚 표시 */
export function debtView(state: GameState, d: DebtState, role: Role): DebtView {
  const base = { kind: d.debt.kind, fromChapter: d.debt.fromChapter, status: d.status, label: d.debt.label };
  if (d.debt.kind === 'release_darkness') {
    if (role === 'past') {
      const prompt =
        d.status === 'open'
          ? '새장 속 어둠을 원하는 칸에서 풀어 주어야 한다. 관문을 열기 전까지 — 어디서 푸느냐에 따라 다른 기록이 남는다.'
          : '새장 속 어둠을 풀어 주었다.';
      let resolutionText: string | null = null;
      if (d.status === 'resolved' && d.resolution) {
        const node = CHAPTERS[state.chapter.id].nodes.find((n) => n.id === d.resolution?.node);
        const name = node?.name ?? '어느 칸';
        resolutionText =
          d.resolution.lighting === 'sun'
            ? `${name}에서 풀었다 — 한낮에 잠깐 어둑해졌다가 흩어졌다.`
            : `${name}에서 풀었다 — 그 자리는 한낮에도 어두웠다.`;
      }
      return { ...base, prompt, resolutionText };
    }
    return {
      ...base,
      prompt:
        d.status === 'open'
          ? '과거가 지난 지층의 새장 속 어둠을 풀어 주어야 한다. 미래가 할 일은 없다.'
          : '과거가 새장 속 어둠을 풀었다.',
      resolutionText: d.status === 'resolved' ? '과거가 새장의 어둠을 풀었다 — 이 지층 유물의 출토 맥락에 무언가 남았을지 모른다.' : null,
    };
  }
  // burn_mark
  const face = d.resolution?.face ? String(d.resolution.face) : null;
  const faceName = face && face in DIRECTION_LABELS ? `${DIRECTION_LABELS[face as keyof typeof DIRECTION_LABELS]} 면` : '그 면';
  if (role === 'past') {
    return {
      ...base,
      prompt:
        d.status === 'open'
          ? '마당의 탄 자국 벽돌은 미래가 읽어야 한다. 과거가 할 일은 없다.'
          : '미래가 탄 자국 벽돌을 읽어 냈다.',
      resolutionText: d.status === 'resolved' ? `미래가 벽돌 ${faceName}에서 빛새 자국을 읽어 냈다.` : null,
    };
  }
  return {
    ...base,
    prompt:
      d.status === 'open'
        ? '그을린 벽돌 윗면의 화살 모양 탄 자국을 조사하고, 화살이 가리키는 면을 조사하라.'
        : '벽돌의 탄 자국을 읽어 냈다.',
    resolutionText: d.status === 'resolved' ? `벽돌 ${faceName}에서 지난 지층의 빛새 자국을 확인했다.` : null,
  };
}

/** 미래가 보는 과거 상태 라벨(위치·지도·드러난 정보 없음) */
export function pastStatusLabel(phase: Phase, resets: number): string {
  switch (phase) {
    case 'explore':
      return '과거가 현장을 살피며 흔적을 남기는 중';
    case 'excavate':
    case 'review':
      return '과거가 현장에서 기다리는 중 — 흔적이 더해지면 먼지가 흐트러진다';
    case 'trial':
      return resets > 0 ? `과거가 현장 시험 중 · 되감기 ${resets}회` : '과거가 현장 시험 중';
    case 'gate':
      return '관문이 열렸다 — 지층 기록이 고착되었다';
    case 'ended':
      return '모든 지층이 고착되었다 — 도록';
  }
}

export function nodeName(state: GameState, nodeId: string): string {
  return CHAPTERS[state.chapter.id].nodes.find((n) => n.id === nodeId)?.name ?? nodeId;
}

export function withObject(word: string): string {
  return josa(word, '을/를');
}
