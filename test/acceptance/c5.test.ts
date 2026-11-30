/**
 * C5 — 8개 경로 전수 무모델 리플레이 (실제 서버 port:0 + ':memory:' SQLite + WebSocket).
 *
 * 각 경로는 방 하나로 첫 방부터 도록까지 간다. 장마다 잘못된 지역에 기능을 써서 관문이 막히는 것을 확인하고,
 * resetTrial 로 회복한 뒤 진행한다. 다음 장에서 이전 결과(이월 새장·탄 자국 벽돌·검은 띠 맥락·이월 청동판 흔적)를
 * 실제로 참조한다. '정오에 잠깐 밤이 왔다' 는 낮 칸에서 어둠을 실제로 푼(관문으로 확정된) 경로의 도록에만 있다.
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FINAL_SIGNAL_TEXT, type CatalogView, type FutureView, type PastView } from '@cage/game';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import {
  BELFRY_FUNCTION,
  GARDEN_FUNCTION,
  MINE_FUNCTION,
  MINE_SENTENCE,
  playAll,
  type Route,
  type RouteLog,
} from '../helpers/wsRoutes.ts';

const NOON = '정오에 잠깐 밤이 왔다';

/** 경로별 2장 어둠 방출 계획 (어둠 경로만) */
const RELEASE_PLAN: Record<string, { releaseAt: string; releaseInTrial?: boolean; releaseFirstAt?: string; sun: boolean }> = {
  ACE: { releaseAt: 'yard', sun: true }, // 햇빛 마당 → 정오의 밤
  ACF: { releaseAt: 'bellroom', sun: false }, // 어둑한 종실에 지속 어둠 → 그래도 공명은 막히지 않는다
  ADE: { releaseAt: 'window', sun: true }, // 햇빛 창턱 → 잠깐 어두웠다 흩어짐 → 반사는 막히지 않는다
  // 시험 중 햇빛 마당에서 먼저 풀었다가 되감기 → 최종은 레버 벽(어둑) — 되감은 '정오의 밤'은 남지 않아야 한다
  ADF: { releaseAt: 'levers', releaseInTrial: true, releaseFirstAt: 'yard', sun: false },
};

const ROUTES: Route[] = [];
for (const a of ['A', 'B'] as const) for (const b of ['C', 'D'] as const) for (const c of ['E', 'F'] as const) ROUTES.push([a, b, c]);

export interface C5Result {
  route: string;
  log: RouteLog;
  catalog: CatalogView;
  commands: number;
  version: number;
}
export const c5Results: C5Result[] = [];

let server: RunningServer;
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
  // 검수 기록용 관측값 덤프(환경 변수를 줄 때만, 저장소 밖 경로로)
  if (process.env.ACC_DUMP_DIR) writeFileSync(`${process.env.ACC_DUMP_DIR}/c5.json`, JSON.stringify(c5Results, null, 2));
});

describe('C5 8개 경로 전수 리플레이 — 실제 서버·WebSocket·무모델 봇', () => {
  it('8개 경로 목록은 A/B × C/D × E/F 전부다', () => {
    expect(ROUTES.map((r) => r.join(''))).toEqual(['ACE', 'ACF', 'ADE', 'ADF', 'BCE', 'BCF', 'BDE', 'BDF']);
  });

  for (const r of ROUTES) {
    const name = r.join('');
    it(`C5 경로 ${name}: 첫 방 → 도록, 장마다 잘못 쓰기 → 관문 막힘 → 되감기 → 회복`, async () => {
      const d = await Duo.start(server);
      try {
        const plan = RELEASE_PLAN[name];
        const log = await playAll(d, r, {
          wrong: true,
          releaseAt: plan?.releaseAt,
          releaseInTrial: plan?.releaseInTrial,
          releaseFirstAt: plan?.releaseFirstAt,
        });

        // 장마다 잘못 쓴 뒤 관문이 실제로 막혔고(gate_locked), 되감기로 회복했다
        expect(log.resets).toBeGreaterThanOrEqual(3);
        expect(log.wrongGateMessages.length).toBeGreaterThanOrEqual(3);

        const pv = d.pv() as PastView;
        const fv = d.fv() as FutureView;
        // 두 좌석 모두 같은 도록 (끝난 뒤 전시 공개)
        expect(pv.catalog).toBeTruthy();
        expect(fv.catalog).toEqual(pv.catalog);
        const cat = pv.catalog!;
        expect(cat.practice).toBe(false);
        expect(cat.entries.map((e) => e.chapterId)).toEqual(['mine', 'belfry', 'garden']);
        expect(cat.route.map((x) => x.functionName)).toEqual(cat.entries.map((e) => e.functionName));
        expect(fv.layers.map((l) => l.functionId)).toEqual([MINE_FUNCTION[r[0]], BELFRY_FUNCTION[r[1]], GARDEN_FUNCTION[r[2]]]);
        // 전시품: 관문 ID 당 하나씩 정확히 셋
        const fixed = fv.exhibits.filter((x) => x.status === 'fixed');
        expect(fixed.map((x) => x.chapterId)).toEqual(['mine', 'belfry', 'garden']);
        // 각 전시품 옆: 고정된 실제 증거, 승인 문장, 사용 시설, 일기
        for (const e of cat.entries) {
          expect(e.evidence.length).toBeGreaterThanOrEqual(2);
          expect(e.evidence.some((x) => x.kind === 'form')).toBe(true);
          expect(e.evidence.some((x) => x.kind === 'trace')).toBe(true);
          expect(e.sentence.length).toBeGreaterThan(0);
          expect(e.facilities.length).toBeGreaterThan(0);
          expect(e.diary.length).toBeGreaterThan(0);
        }
        expect(cat.entries[0]!.sentence).toBe(MINE_SENTENCE[r[0]]);
        expect(cat.entries[0]!.orthodox).toBe(true);
        expect(cat.closing.endsWith('학계에서는 이것을 새장으로 본다.')).toBe(true);

        // 3장: 2장에서 고착한 청동판 기능으로 마지막 신호 (이전 결과의 실제 참조)
        expect(log.carriedPlateTrace).toContain(r[1] === 'C' ? 'vibration@rim' : 'light_mark@inner');
        // 마지막 신호 사건 앞부분은 과거형(4차 시제 통일 — 다른 지층 사건과 같은 시제). 상수와 글자 둘 다로 고정한다.
        const finalEvent = cat.entries[2]!.events.join(' / ');
        const fin = FINAL_SIGNAL_TEXT[r[1] === 'C' ? 'resonate' : 'reflect'];
        if (r[1] === 'C') {
          expect(fin.action).toBe('청동판을 신호대에 매달아 울렸다');
          expect(finalEvent).toContain('청동판을 신호대에 매달아 울렸다');
          expect(cat.closing).toContain('청동판 소리');
        } else {
          expect(fin.action).toBe('청동판으로 노을빛을 던졌다');
          expect(finalEvent).toContain('청동판으로 노을빛을 던졌다');
          expect(cat.closing).toContain('청동판 빛');
        }
        expect(finalEvent).not.toMatch(/울린다|던진다/);

        // 2장: 1장 빚을 플레이 가능한 사건으로 회수 (이전 결과의 실제 참조)
        const cageEntry = cat.entries[0]!;
        const json = JSON.stringify(cat);
        if (r[0] === 'A') {
          expect(log.releaseNode).toBe(plan!.releaseAt);
          expect(log.blackBandLabel).toBeTruthy();
          expect(cat.entries[1]!.events.join(' / ')).toContain('지난 지층의 새장 어둠을');
          if (plan!.sun) {
            expect(cageEntry.diary).toBe(`${NOON}.`);
            expect(json).toContain(NOON);
          } else {
            expect(cageEntry.diary).toContain('한낮에도 밤 같았다');
            expect(json).not.toContain(NOON);
          }
        } else {
          expect(log.burnFace).toBeTruthy();
          expect(cageEntry.diary).toContain('탄 자국');
          expect(cat.entries[1]!.events.join(' / ')).toContain('탄 자국에서 지난 지층의 빛새를 확인했다');
          expect(json).not.toContain(NOON);
        }

        // 고착은 관문을 넘은 시험의 사건만: 되감기 전 낭비 사건은 도록에 없다
        expect(log.wasteTexts.length).toBeGreaterThanOrEqual(3);
        const allEvents = cat.entries.flatMap((e) => e.events);
        for (const w of new Set(log.wasteTexts)) {
          const mineOnly = allEvents.filter((t) => t === w || t.startsWith(w + ' ('));
          expect(mineOnly, `되감은 사건이 고착됨: ${w}`).toEqual([]);
        }
        if (r[2] === 'E') expect(cat.entries[2]!.events.filter((t) => t.includes('연못에 물을 부었다')).length).toBe(2);

        // 정보 분리: 끝나기 전까지 미래 원문에 2장 걸쇠·3장 문양 값이 없다(도록 공개 전)
        const fraw = d.rawOf('future').slice(0, log.futureRawAt.gardenGate);
        for (const sym of ['Ⅰ', 'Ⅱ', 'Ⅲ', '★', '◆', '✚']) {
          expect(fraw.filter((t) => t.includes(sym)).length, `미래 원문에 ${sym}`).toBe(0);
        }

        c5Results.push({ route: name, log, catalog: cat, commands: d.log.length, version: d.version() });
      } finally {
        await d.close();
      }
    });
  }

  it('C5-추가 A·D·E: 관측 틈(어둑한 칸, 반사 표적)에 어둠을 풀어 지속 어둠이 남아도 반사로 걸쇠를 읽는다', async () => {
    const d = await Duo.start(server);
    try {
      const log = await playAll(d, ['A', 'D', 'E'], { releaseAt: 'slit' });
      expect(log.releaseLighting).toBe('dim');
      expect(log.blackBandLabel).toContain('관측 틈');
      const cat = d.pv().catalog!;
      expect(cat.entries[0]!.diary).toContain('관측 틈');
      expect(JSON.stringify(cat)).not.toContain(NOON);
    } finally {
      await d.close();
    }
  });

  it('C5-추가 B·C·F: 미래가 탄 자국 벽돌을 늦게 읽으면 레버 앞에서 debt_open → 시험 중 조사로 회수 → 되감아도 회수 유지 → 통과(빚이 장을 막지 않음)', async () => {
    const d = await Duo.start(server);
    try {
      const log = await playAll(d, ['B', 'C', 'F'], { burnReadLate: true });
      expect(log.burnFace).toBeTruthy();
      expect(d.pv().catalog!.entries[0]!.diary).toContain('탄 자국');
    } finally {
      await d.close();
    }
  });

  it('C5 경로 사이: 1장 일기·2장 빚 결과가 경로마다 다르고 정오의 밤은 낮 방출 경로에만 있다', () => {
    // 위 8개가 모두 통과했을 때만 의미가 있다
    expect(c5Results.length).toBe(8);
    const noon = c5Results.filter((x) => JSON.stringify(x.catalog).includes(NOON)).map((x) => x.route);
    expect(noon.sort()).toEqual(['ACE', 'ADE']);
    const diaries = new Set(c5Results.map((x) => x.catalog.entries[0]!.diary));
    expect(diaries.size).toBeGreaterThanOrEqual(4);
    const closings = new Set(c5Results.map((x) => x.catalog.closing));
    expect(closings.size).toBe(2);
  });
});
