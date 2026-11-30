/**
 * 8개 경로 대본(DESIGN §14) — 어떤 경로·문장·타일·칸을 고를지는 두 사람이 대화로 정하는 몫이라 고정한다.
 * [담당: 리플레이 작업자]
 *
 *  1장: 기준 문장(rawText, 뜻 자동 채택) · 2장: 타일(C) / 해석 불가 문장 + 타일(D)
 *  3장: 문장 + 후보 고르기(E) / 타일(F)
 *  각 장에서 한 번 일부러 엉뚱한 곳에 기능을 쓰고 → 관문이 막힘 → resetTrial → 정상 경로로 회복.
 */
import type { Meaning } from '@cage/game';
import type { PaperScript } from './bots.ts';

export type MineRoute = 'A' | 'B';
export type BelfryRoute = 'C' | 'D';
export type GardenRoute = 'E' | 'F';
export type RouteId = `${MineRoute}${BelfryRoute}${GardenRoute}`;

export interface RouteSpec {
  id: RouteId;
  mine: MineRoute;
  belfry: BelfryRoute;
  garden: GardenRoute;
  /** 어둠 경로(A): 2장에서 새장 어둠을 풀 칸. inTrialFirst 가 있으면 시험 중 그 칸에서 먼저 풀고 되감은 뒤 at 에서 다시 푼다 */
  release?: { at: string; inTrialFirst?: string };
  /** 빛새 경로(B): 화살이 가리키지 않는 면을 먼저 조사해 본다 */
  brickWrongFaceFirst?: boolean;
  /** 1장: 먼저 흔적 없이(형태+맥락만) 써서 기각 → 같은 논문을 고쳐 복구 */
  mineFirstDraftWithoutTrace?: boolean;
}

export const ROUTES: RouteSpec[] = [
  { id: 'ACE', mine: 'A', belfry: 'C', garden: 'E', release: { at: 'yard' } },
  { id: 'ACF', mine: 'A', belfry: 'C', garden: 'F', release: { at: 'stair', inTrialFirst: 'yard' } },
  { id: 'ADE', mine: 'A', belfry: 'D', garden: 'E', release: { at: 'window' } },
  { id: 'ADF', mine: 'A', belfry: 'D', garden: 'F', release: { at: 'slit' } }, // 반사 표적 칸에 어둠을 풀어도 반사를 막지 않는다
  { id: 'BCE', mine: 'B', belfry: 'C', garden: 'E' },
  { id: 'BCF', mine: 'B', belfry: 'C', garden: 'F', brickWrongFaceFirst: true },
  { id: 'BDE', mine: 'B', belfry: 'D', garden: 'E' },
  { id: 'BDF', mine: 'B', belfry: 'D', garden: 'F', mineFirstDraftWithoutTrace: true },
];

/** 원 명세의 기준 문장 두 개 — 각각 정확히 입력한다 */
export const MINE_SENTENCE: Record<MineRoute, string> = {
  A: '광부들은 이 새장에 어둠을 잡아두었다',
  B: '광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다',
};

export const MINE_FUNCTION: Record<MineRoute, string> = { A: 'dark_contain', B: 'fire_spirit' };
export const BELFRY_FUNCTION: Record<BelfryRoute, string> = { C: 'resonate', D: 'reflect' };
export const GARDEN_FUNCTION: Record<GardenRoute, string> = { E: 'water_carry', F: 'water_filter' };

/** DESIGN §11: 기준 문장 → 이 뜻이 1순위 */
export const MINE_PAPER: Record<MineRoute, PaperScript> = {
  A: {
    rawText: MINE_SENTENCE.A,
    title: '',
    choice: 'auto',
    citeKeys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.crossroads'],
    expectMeaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' },
  },
  B: {
    rawText: MINE_SENTENCE.B,
    title: '',
    choice: 'auto',
    citeKeys: ['cage.form.latched_hollow', 'soot@inner', 'ctx.mine.furnace'],
    expectMeaning: { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' },
  },
};

const RESONATE: Meaning = { artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' };
const REFLECT: Meaning = { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' };
const CARRY: Meaning = { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' };
const FILTER: Meaning = { artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' };

export const BELFRY_PAPER: Record<BelfryRoute, PaperScript> = {
  // 타일만으로 뜻을 확정 + 전시 제목
  C: {
    rawText: '',
    title: '울리는 판',
    choice: 'tiles',
    tiles: RESONATE,
    citeKeys: ['plate.form.loop', 'rim_strike@rim', 'ctx.belfry.frame'],
  },
  // 사전에 없는 문구 → 전시 제목으로 보존(서버가 title=rawText), 뜻은 타일로 확정
  D: {
    rawText: '수로의 노래를 부르던 판',
    title: '',
    choice: 'tiles',
    tiles: REFLECT,
    citeKeys: ['plate.form.flat', 'polish@inner', 'ctx.belfry.window'],
  },
};

export const GARDEN_PAPER: Record<GardenRoute, PaperScript> = {
  // 문장 → 파서 후보를 작성자가 직접 고른다
  E: {
    rawText: '광부들은 그릇으로 물을 날랐다',
    title: '물 나르던 그릇',
    choice: 'candidate',
    candidateFunction: 'water_carry',
    citeKeys: ['bowl.form.handle', 'scale@inner', 'ctx.garden.pond'],
    expectMeaning: CARRY,
  },
  F: {
    rawText: '',
    title: '거르는 그릇',
    choice: 'tiles',
    tiles: FILTER,
    citeKeys: ['bowl.form.perforated', 'silt@inner', 'ctx.garden.channel'],
  },
};

/** 정상 진행 시 기대값(공개 규칙표 기준) */
export const FUNCTION_NAME: Record<string, string> = {
  dark_contain: '어둠 담기',
  fire_spirit: '불의 혼 나르기',
  resonate: '공명',
  reflect: '반사',
  water_carry: '물 옮기기',
  water_filter: '물 거르기',
};

/** 미래가 쓴 문자열(과거 원문 감사용) */
export function futureTexts(spec: RouteSpec): string[] {
  const out: string[] = [];
  for (const p of [MINE_PAPER[spec.mine], BELFRY_PAPER[spec.belfry], GARDEN_PAPER[spec.garden]]) {
    if (p.rawText) out.push(p.rawText);
    if (p.title) out.push(p.title);
  }
  return out;
}

export function routeById(id: string): RouteSpec | undefined {
  return ROUTES.find((r) => r.id === id);
}
