/**
 * 인수 테스트 D5 (SPEC "인수 테스트" 표)
 *   실행: 8박 직후 되감고 같은 입력 반복. 저장 후 재시작·배속 재생
 *   합격: 배우·부품·게이지·최종 마스크 동일. 마지막 퇴장 뒤 무대 조작 불가
 * 기준 입력열 = main-A. "같은 결과"는 상태 해시(stateHash)와 마스크 해시(maskHash)로 비교한다.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  actionsForBeat,
  cloneState,
  judgeScene,
  maskHash,
  parsePlan,
  planIssues,
  rasterize,
  sceneAt,
  sceneOfState,
  serializePlan,
  simulate,
  stateHash,
  stepBeat,
  validateAction,
  type Action,
  type BeatActions,
  type LevelData,
  type Plan,
  type SimState,
} from '../src/core/index';
import { getLevel } from '../src/levels/index';
import { MAIN_A_ITEMS, planOf, type Item } from '../src/levels/solutions';
import { CELLS } from '../src/levels/stage';
import { Session } from '../src/ui/session';
import { SAVE_KEY, SaveStore } from '../src/ui/save';

const level = getLevel('main');
const plan = planOf('main', MAIN_A_ITEMS);
const REF = simulate(level, plan);
const LAST = level.totalBeats;

/** 비교 단위: 배우 / 부품(작동기·신호·바퀴·작업대) / 게이지(의심) / 최종 마스크 */
function facets(lv: LevelData, st: SimState, prev: SimState, pl: Plan) {
  const stillMask = rasterize(
    lv,
    sceneOfState(lv, st).casters.map((c) => c.screen),
  );
  const lastBeatS = judgeScene(lv, sceneAt(lv, prev, actionsForBeat(pl, st.beat), st.beat, 3)).masks.S;
  return {
    actors: JSON.stringify(st.actors),
    parts: JSON.stringify([st.actuators, st.signals, st.wheels, st.workbench, st.rolePieces]),
    gauge: st.suspicion,
    mask: maskHash(stillMask),
    judgedMask: maskHash(lastBeatS),
    bow: JSON.stringify(st.bowTrack),
    hash: stateHash(st),
  };
}

const REF_FACETS = facets(level, REF.states[LAST]!, REF.states[LAST - 1]!, plan);

function runFrom(start: SimState, from: number, pl: Plan = plan): SimState[] {
  const out: SimState[] = [start];
  let s = start;
  for (let n = from + 1; n <= LAST; n++) {
    s = stepBeat(level, s, actionsForBeat(pl, n)).state;
    out.push(s);
  }
  return out;
}

describe('D5 8박 직후 되감고 같은 입력 반복 — 배우·부품·게이지·최종 마스크 동일', () => {
  it('D5 기준 최종 상태(관측): 의심 8, 최종 마스크·판정 마스크 해시 고정, 상태 해시 결정적', () => {
    expect(REF_FACETS.gauge).toBe(REF.outcome.suspicionFinal);
    expect(REF_FACETS.gauge).toBeLessThan(level.suspicionLimit);
    // 두 번 돌려도 같은 값(결정성)
    const again = simulate(level, plan);
    expect(facets(level, again.states[LAST]!, again.states[LAST - 1]!, plan)).toEqual(REF_FACETS);
    expect(REF_FACETS.mask).toMatch(/^[0-9a-f]{16}$/);
  });

  it('D5 states[8]에서 이어 가기(8박 직후 정지 → 재개) → 9~110박 상태 전부 기준과 동일', () => {
    const tail = runFrom(cloneState(REF.states[8]!), 8);
    for (let k = 0; k < tail.length; k++) expect(stateHash(tail[k]!)).toBe(stateHash(REF.states[8 + k]!));
    const fin = tail[tail.length - 1]!;
    expect(facets(level, fin, tail[tail.length - 2]!, plan)).toEqual(REF_FACETS);
  });

  it('D5 states[7]로 되감아 8박을 같은 입력으로 다시 → 8박 교대·의심 동일, 끝까지 동일, 되감은 상태는 변하지 않음', () => {
    const h7 = stateHash(REF.states[7]!);
    const again8 = stepBeat(level, REF.states[7]!, actionsForBeat(plan, 8));
    expect(stateHash(REF.states[7]!)).toBe(h7); // 순수 함수: prev 를 바꾸지 않는다
    expect(stateHash(again8.state)).toBe(stateHash(REF.states[8]!));
    expect(again8.report.handovers).toEqual(REF.reports[7]!.handovers);
    expect(again8.report.suspicionAfter).toBe(REF.reports[7]!.suspicionAfter);
    expect(again8.report.subposes).toEqual(REF.reports[7]!.subposes);
    const tail = runFrom(again8.state, 8);
    const fin = tail[tail.length - 1]!;
    const f = facets(level, fin, tail[tail.length - 2]!, plan);
    expect(f.actors).toBe(REF_FACETS.actors);
    expect(f.parts).toBe(REF_FACETS.parts);
    expect(f.gauge).toBe(REF_FACETS.gauge);
    expect(f.mask).toBe(REF_FACETS.mask);
    expect(f.judgedMask).toBe(REF_FACETS.judgedMask);
    expect(f.hash).toBe(REF_FACETS.hash);
  });

  it('D5 UI 세션: 8박까지 진행 → 7박으로 되감기 → 8박 다시 → 끝까지 = simulate 와 같은 상태·결과', () => {
    const s = new Session(level, plan);
    for (let i = 0; i < 8; i++) s.step();
    const h8 = stateHash(s.state);
    expect(s.rewind()).toBe(true);
    expect(s.cursor).toBe(7);
    expect(stateHash(s.state)).toBe(stateHash(REF.states[7]!));
    s.step();
    expect(stateHash(s.state)).toBe(h8);
    s.goto(LAST);
    expect(stateHash(s.state)).toBe(REF_FACETS.hash);
    const o = s.outcome();
    expect(o.complete).toBe(true);
    expect(o.success).toBe(true);
    expect(o.suspicionFinal).toBe(REF.outcome.suspicionFinal);
    expect(o.bowCount).toBe(1);
  });

  it('D5 진행 중 계획을 지난 박에서 고쳤다가 원래대로 되돌려도 결과는 같다(캐시 무효화 후 재계산)', () => {
    const s = new Session(level, plan);
    s.goto(20);
    s.schedule(9, 'mat', null); // 인사 래치 삭제 → 8박으로 되감김
    expect(s.cursor).toBe(8);
    s.schedule(9, 'mat', MAIN_A_ITEMS.find(([b, a]) => b === 9 && a === 'mat')![2]);
    s.goto(LAST);
    expect(stateHash(s.state)).toBe(REF_FACETS.hash);
  });
});

/** 브라우저 localStorage 대역 */
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
}

describe('D5 저장 후 재시작 — 계획 왕복 뒤 같은 결과', () => {
  const g = globalThis as unknown as { window?: unknown };
  const hadWindow = 'window' in g;
  const prevWindow = g.window;
  afterEach(() => {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
  });

  it('D5 serializePlan → parsePlan 왕복: 같은 문자열, 같은 최종 상태·마스크', () => {
    const text = serializePlan(plan);
    const back = parsePlan(text);
    expect(serializePlan(back)).toBe(text);
    expect(back.entries.length).toBe(MAIN_A_ITEMS.length);
    const r = simulate(level, back);
    expect(facets(level, r.states[LAST]!, r.states[LAST - 1]!, back)).toEqual(REF_FACETS);
    expect(r.outcome).toEqual(REF.outcome);
  });

  it('D5 src/ui/save.ts 를 가짜 localStorage 로: 8박에서 저장 → 새 저장소로 불러와 재시작 → 8박 상태·최종 결과 동일', () => {
    const storage = new MemStorage();
    g.window = { localStorage: storage, setTimeout, clearTimeout };
    const a = new SaveStore();
    expect(a.available).toBe(true);
    a.setSettings({ speed: 4 });
    a.saveSlot('main', plan, 8);
    expect(a.flush()).toBe(true);
    expect(storage.getItem(SAVE_KEY)).toBeTruthy();

    // "재시작": 메모리 상태를 버리고 같은 저장소에서 새로 읽는다
    const b = new SaveStore();
    expect(b.data.lastLevelId).toBe('main');
    expect(b.data.settings.speed).toBe(4);
    const slot = b.slot('main')!;
    expect(slot.cursorBeat).toBe(8);
    expect(serializePlan(slot.plan)).toBe(serializePlan(plan));
    const s = new Session(level, slot.plan);
    s.goto(slot.cursorBeat);
    expect(stateHash(s.state)).toBe(stateHash(REF.states[8]!));
    s.goto(LAST);
    expect(stateHash(s.state)).toBe(REF_FACETS.hash);
    expect(s.outcome().success).toBe(true);
  });

  it('D5 저장 데이터가 손상돼도 불러오기는 기본값으로 견딘다(게임은 계속)', () => {
    const storage = new MemStorage();
    storage.setItem(SAVE_KEY, '{"version":1,"levels":{"main":{"plan":"망가짐"}}}');
    g.window = { localStorage: storage, setTimeout, clearTimeout };
    const b = new SaveStore();
    expect(b.slot('main')).toBeUndefined();
    expect(b.data.settings.speed).toBe(1);
  });
});

describe('D5 배속 재생 — 배속은 엔진 입력이 아니다(같은 결과)', () => {
  it('D5 src/core 에는 배속·타이머 의존이 없다 (SimOptions 는 untilBeat·judge 뿐)', () => {
    const dir = join(__dirname, '..', 'src', 'core');
    const bad: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && x !== 'types.ts')) {
      const src = readFileSync(join(dir, f), 'utf8');
      for (const re of [/\bspeed\b/, /배속/, /setTimeout|setInterval|requestAnimationFrame/, /performance\.now|Date\.now/]) {
        if (re.test(src)) bad.push(`${f}: ${re}`);
      }
    }
    expect(bad).toEqual([]);
    const types = readFileSync(join(dir, 'types.ts'), 'utf8');
    const block = /export interface SimOptions \{([\s\S]*?)\n\}/.exec(types)![1]!;
    const keys = [...block.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]);
    expect(keys).toEqual(['untilBeat', 'judge']);
  });

  it('D5 1×·2×·4× 재생 모사(프레임당 1·2·4박씩 진행) → 박마다 같은 상태, 같은 결과', () => {
    const hashes: string[][] = [];
    for (const perFrame of [1, 2, 4]) {
      const s = new Session(level, plan);
      const seen: string[] = [];
      while (s.cursor < LAST) {
        for (let k = 0; k < perFrame && s.cursor < LAST; k++) {
          s.step();
          seen.push(stateHash(s.state));
        }
      }
      expect(s.outcome().success).toBe(true);
      hashes.push(seen);
    }
    expect(hashes[1]).toEqual(hashes[0]);
    expect(hashes[2]).toEqual(hashes[0]);
    expect(hashes[0]!.length).toBe(LAST);
    expect(hashes[0]![LAST - 1]).toBe(REF_FACETS.hash);
  });

  it('D5 판정을 박 단위로 나눠 계산해도(untilBeat 조각) 같은 결과', () => {
    const part = simulate(level, plan, { untilBeat: 50 });
    expect(stateHash(part.states[50]!)).toBe(stateHash(REF.states[50]!));
    const rest = runFrom(part.states[50]!, 50);
    expect(stateHash(rest[rest.length - 1]!)).toBe(REF_FACETS.hash);
  });
});

describe('D5 마지막 퇴장 뒤 무대 조작 불가 — LOCKED 로 거부되고 상태 불변', () => {
  const TRIES: Array<[string, string, Action]> = [
    ['이동', 'maknae', { type: 'move', path: [{ r: CELLS.pass.r, c: CELLS.pass.c }], gait: 'walk' }],
    ['설치', 'mat', { type: 'install', tool: 'umbrella', cell: CELLS.cue }],
    ['고정·연결', 'maknae', { type: 'attach', tool: 'jawCam', source: 'jawWheel', actuator: 'clamp' }],
    ['조정(주기·위상)', 'maknae', { type: 'tune', wheel: 'jawWheel', period: 2, phase: 0 }],
    ['조정(정지)', 'dul', { type: 'stop', wheel: 'tailWheel' }],
    ['조정(옮기기)', 'mat', { type: 'shift', actuator: 'wingArm', cell: CELLS.matPost }],
    ['수동 연기', 'dul', { type: 'perform' }],
  ];

  it('D5 43박(맏이 퇴장) 끝에 잠김: 42박 끝은 아직 열림, lastExitBeat 43', () => {
    expect(REF.states[42]!.locked).toBe(false);
    expect(REF.states[43]!.locked).toBe(true);
    expect(REF.states[43]!.lastExitBeat).toBe(43);
    expect(REF.reports[42]!.events.some((e) => e.includes('무대 입력 잠김'))).toBe(true);
    const s = new Session(level, plan);
    expect(s.lockedAt(43)).toBe(false);
    expect(s.lockedAt(44)).toBe(true);
    expect(s.lockedAt(LAST)).toBe(true);
  });

  for (const [label, who, act] of TRIES) {
    it(`D5 잠긴 뒤 ${label}(${who}) → LOCKED, 그 박 상태는 대기와 동일`, () => {
      for (const n of [44, 60, LAST]) {
        const prev = REF.states[n - 1]!;
        const v = validateAction(level, prev, who, act, n);
        expect(v.ok).toBe(false);
        expect(v.reason).toBe('LOCKED');
        expect(v.message).toContain('잠김');
        const acts: BeatActions = { [who]: act };
        const tried = stepBeat(level, prev, acts);
        const idle = stepBeat(level, prev, {});
        expect(tried.report.actions.find((a) => a.actorId === who)).toMatchObject({ ok: false, reason: 'LOCKED' });
        expect(stateHash(tried.state)).toBe(stateHash(idle.state));
        expect(stateHash(tried.state)).toBe(stateHash(REF.states[n]!));
      }
    });
  }

  it('D5 잠긴 뒤 조작을 계획에 넣어도 미리 LOCKED 로 표시되고, 끝까지 돌린 결과는 기준과 같다', () => {
    const extra: Item[] = TRIES.map(([, who, act], k) => [44 + k * 9, who, act]);
    const p2 = planOf('main', [...MAIN_A_ITEMS, ...extra]);
    const issues = planIssues(level, p2);
    expect(issues.map((i) => [i.beat, i.actorId, i.reason])).toEqual(extra.map(([b, w]) => [b, w, 'LOCKED']));
    const r = simulate(level, p2);
    expect(stateHash(r.states[LAST]!)).toBe(REF_FACETS.hash);
    expect(r.outcome).toEqual(REF.outcome);
  });
});
