/**
 * 레벨 데이터 정합성 검사. 문제 목록(한국어)을 돌려준다. 빈 배열 = 정상.
 */
import type { CellRef, LevelData, Rect, Subpose } from './types';
import { cellIn, inGrid, sameCell } from './geom';

export function checkLevel(level: LevelData): string[] {
  const out: string[] = [];
  const bad = (m: string): void => {
    out.push(m);
  };
  const cellOk = (c: CellRef | undefined, what: string): boolean => {
    if (!c || typeof c.r !== 'number' || typeof c.c !== 'number') {
      bad(`${what}: 칸 형식 오류`);
      return false;
    }
    if (!inGrid(level, c)) {
      bad(`${what}: 무대 밖 칸 (r=${c.r}, c=${c.c})`);
      return false;
    }
    return true;
  };
  const rectOk = (r: Rect | null, what: string): void => {
    if (!r) return;
    const W = level.screen.width;
    const H = level.screen.height;
    if (!(r.u0 < r.u1 && r.v0 < r.v1)) bad(`${what}: 창은 u0<u1, v0<v1 이어야 함`);
    if (r.u0 < 0 || r.v0 < 0 || r.u1 > W || r.v1 > H) bad(`${what}: 창이 스크린 밖으로 나감`);
  };

  // 시계·기본
  if (!(level.clock.beatSec > 0)) bad('clock.beatSec 는 양수여야 함');
  if (!(Number.isInteger(level.totalBeats) && level.totalBeats >= 1)) bad('totalBeats 는 1 이상의 정수');
  if (level.busBeat !== null && !(level.busBeat >= 1 && level.busBeat <= level.totalBeats)) bad('busBeat 범위 오류');
  if (!(level.suspicionLimit > 0)) bad('suspicionLimit 는 양수');
  if (!(level.screen.z > 0 && level.screen.width > 0 && level.screen.height > 0)) bad('screen 크기 오류');

  // 레일·열
  if (level.rails.length === 0) bad('레일이 없음');
  let lastZ = 0;
  level.rails.forEach((r, k) => {
    if (!(r.z > 0 && r.z < level.screen.z)) bad(`레일 ${r.id}: 0 < z < screen.z 여야 함`);
    if (k > 0 && !(r.z > lastZ)) bad(`레일 ${r.id}: z 는 인덱스 순으로 증가해야 함`);
    lastZ = r.z;
  });
  if (level.columns.length === 0) bad('열이 없음');

  // id 중복
  const dup = (ids: string[], what: string): void => {
    const s = new Set<string>();
    for (const id of ids) {
      if (s.has(id)) bad(`${what} id 중복: ${id}`);
      s.add(id);
    }
  };
  dup(level.actors.map((a) => a.id), '배우');
  dup(level.parts.map((p) => p.id), '부위');
  dup(level.roles.map((r) => r.id), '역할');
  dup(level.tools.map((t) => t.id), '도구');
  dup([...level.wheels.map((w) => w.id), ...level.cues.map((c) => c.id)], '동력원');
  dup(level.exits.map((e) => e.id), '출구');
  dup(level.setPieces.map((s) => s.id), '세트');

  for (const b of level.blocked) cellOk(b, '막힌 칸');
  for (const sp of level.setPieces) {
    cellOk(sp.cell, `세트 ${sp.id}`);
    if (sp.shape.polygon.length < 3) bad(`세트 ${sp.id}: 폴리곤 꼭짓점이 3개 미만`);
  }

  // 부위
  const partIds = new Set(level.parts.map((p) => p.id));
  const roleIds = new Set(level.roles.map((r) => r.id));
  for (const p of level.parts) {
    cellOk(p.cell, `부위 ${p.id}`);
    if (p.shape.polygon.length < 3) bad(`부위 ${p.id}: 폴리곤 꼭짓점이 3개 미만`);
    if (!(p.restP >= 0 && p.restP <= 1)) bad(`부위 ${p.id}: restP 는 0~1`);
    rectOk(p.window, `부위 ${p.id} 창`);
    if (p.motion.kind === 'role' && !roleIds.has(p.motion.roleId)) bad(`부위 ${p.id}: 없는 역할 ${p.motion.roleId}`);
    if (p.motion.kind === 'bow' && (!level.bow || level.bow.partId !== p.id)) bad(`부위 ${p.id}: bow 동작인데 level.bow 와 맞지 않음`);
  }

  // 역할
  for (const r of level.roles) {
    if (!partIds.has(r.partId)) bad(`역할 ${r.id}: 없는 부위 ${r.partId}`);
    const part = level.parts.find((p) => p.id === r.partId);
    if (part && !(part.motion.kind === 'role' && part.motion.roleId === r.id)) {
      bad(`역할 ${r.id}: 부위 ${r.partId} 의 motion 이 이 역할을 가리키지 않음`);
    }
    if (!(Number.isInteger(r.required.period) && r.required.period >= 1)) bad(`역할 ${r.id}: period 오류`);
    for (const x of r.required.residues) {
      if (!(Number.isInteger(x) && x >= 0 && x < r.required.period)) bad(`역할 ${r.id}: residue ${x} 범위 오류`);
    }
    if (r.designatedSubposes.length === 0) bad(`역할 ${r.id}: 지정 서브포즈가 비어 있음`);
    for (const q of r.designatedSubposes) if (![0, 1, 2, 3].includes(q as Subpose)) bad(`역할 ${r.id}: 서브포즈 ${q} 오류`);
    if (cellOk(r.post, `역할 ${r.id} 자리`) && cellIn(level.blocked, r.post)) bad(`역할 ${r.id}: 자리가 막힌 칸`);
    if (part && !part.window) bad(`역할 ${r.id}: 부위 ${r.partId} 에 판정 창(window)이 없음 — 부위 큐·교대 판정에 필요`);
    const holders = level.actors.filter((a) => a.roleId === r.id);
    if (holders.length > 1) bad(`역할 ${r.id}: 시작 시 둘 이상의 배우가 맡음`);
  }

  // 도구
  const toolById = new Map(level.tools.map((t) => [t.id, t]));
  for (const t of level.tools) {
    if (t.type === 'actuator') {
      if (t.shape.polygon.length < 3) bad(`도구 ${t.id}: 폴리곤 꼭짓점이 3개 미만`);
      if (!(t.restP >= 0 && t.restP <= 1)) bad(`도구 ${t.id}: restP 는 0~1`);
    } else if (t.type === 'cam') {
      if (t.profile.length !== t.period) bad(`캠 ${t.id}: profile 길이(${t.profile.length}) ≠ period(${t.period})`);
      t.profile.forEach((row, c) => {
        if (row.length !== 4) bad(`캠 ${t.id}: profile[${c}] 는 서브포즈 4개`);
        for (const v of row) if (!(v >= 0 && v <= 1)) bad(`캠 ${t.id}: profile[${c}] 값은 0~1`);
      });
    } else if (t.type === 'nail') {
      if (t.pins.length === 0) bad(`못 ${t.id}: pins 가 비어 있음`);
    }
  }

  // 배우
  const owner = new Map<string, string>();
  for (const a of level.actors) {
    if (cellOk(a.start, `배우 ${a.id} 시작`) && cellIn(level.blocked, a.start)) bad(`배우 ${a.id}: 시작 칸이 막힘`);
    if (a.roleId != null && !roleIds.has(a.roleId)) bad(`배우 ${a.id}: 없는 역할 ${a.roleId}`);
    if (a.deadlineBeat != null && !(a.deadlineBeat >= 1 && a.deadlineBeat <= level.totalBeats)) bad(`배우 ${a.id}: deadlineBeat 범위 오류`);
    // SPEC: 개별 마감은 출구에서 버스까지 남은 동선으로 정한다 → 마감 박 = ⌊(버스 박·박 길이 − 소요)/박 길이⌋
    if (level.busBeat != null && a.afterExit != null && a.deadlineBeat != null) {
      const expect = Math.floor((level.busBeat * level.clock.beatSec - a.afterExit.seconds) / level.clock.beatSec);
      if (a.deadlineBeat !== expect) bad(`배우 ${a.id}: deadlineBeat ${a.deadlineBeat} ≠ 버스 ${level.busBeat}박 − 소요 ${a.afterExit.seconds}초 = ${expect}박`);
    }
    for (const tid of a.workbench) {
      if (!toolById.has(tid)) bad(`배우 ${a.id}: 작업대에 없는 도구 ${tid}`);
      if (owner.has(tid)) bad(`도구 ${tid}: ${owner.get(tid)} 와 ${a.id} 작업대에 중복`);
      owner.set(tid, a.id);
    }
    for (const k of ['idle', 'walk', 'run'] as const) {
      if (!a.silhouettes[k] || a.silhouettes[k].length < 3) bad(`배우 ${a.id}: 실루엣 ${k} 오류`);
    }
  }
  for (let i = 0; i < level.actors.length; i++) {
    for (let j = i + 1; j < level.actors.length; j++) {
      if (sameCell(level.actors[i]!.start, level.actors[j]!.start)) bad(`배우 ${level.actors[i]!.id}, ${level.actors[j]!.id}: 같은 시작 칸`);
    }
  }

  // 동력원
  for (const w of level.wheels) {
    cellOk(w.cell, `바퀴 ${w.id}`);
    if (!w.allowedPeriods.includes(w.period)) bad(`바퀴 ${w.id}: period ${w.period} 가 allowedPeriods 에 없음`);
    if (!(Number.isInteger(w.phase) && w.phase >= 0 && w.phase < w.period)) bad(`바퀴 ${w.id}: phase 범위 오류`);
  }
  for (const c of level.cues) {
    cellOk(c.cell, `큐 ${c.id}`);
    for (const b of c.beats) if (!(b >= 1 && b <= level.totalBeats)) bad(`큐 ${c.id}: 박 ${b} 범위 오류`);
  }

  // 사전 배치
  const preCells: CellRef[] = [];
  const preIds = new Set<string>();
  for (const p of level.preinstalled) {
    const t = toolById.get(p.toolId);
    if (!t || t.type !== 'actuator') bad(`사전 배치 ${p.toolId}: 작동기 도구가 아님`);
    if (owner.has(p.toolId)) bad(`사전 배치 ${p.toolId}: 작업대에도 있음`);
    if (cellOk(p.cell, `사전 배치 ${p.toolId}`)) {
      if (cellIn(preCells, p.cell)) bad(`사전 배치 ${p.toolId}: 같은 칸에 작동기 둘`);
      preCells.push(p.cell);
    }
    preIds.add(p.toolId);
  }
  const linked = new Set<string>();
  for (const s of level.preinstalledSignals) {
    const t = toolById.get(s.toolId);
    if (!t || t.type === 'actuator') bad(`사전 신호 ${s.toolId}: 신호 도구가 아님`);
    if (owner.has(s.toolId)) bad(`사전 신호 ${s.toolId}: 작업대에도 있음`);
    const wheel = level.wheels.find((w) => w.id === s.sourceId);
    const cue = level.cues.find((c) => c.id === s.sourceId);
    if (!wheel && !cue) bad(`사전 신호 ${s.toolId}: 없는 동력원 ${s.sourceId}`);
    if (cue && t && t.type !== 'latch') bad(`사전 신호 ${s.toolId}: 큐에는 래치만`);
    if (wheel && t && t.type === 'cam' && t.period !== wheel.period) bad(`사전 신호 ${s.toolId}: 캠 주기 불일치`);
    if (!preIds.has(s.actuatorId)) bad(`사전 신호 ${s.toolId}: 작동기 ${s.actuatorId} 가 사전 배치되지 않음`);
    if (linked.has(s.actuatorId)) bad(`사전 신호 ${s.toolId}: 작동기 ${s.actuatorId} 에 신호 둘`);
    linked.add(s.actuatorId);
  }

  // 출구
  if (level.actors.some((a) => a.deadlineBeat != null) && level.exits.length === 0) bad('마감이 있는 배우가 있는데 출구가 없음');
  for (const e of level.exits) {
    if (e.from.length === 0) bad(`출구 ${e.id}: from 이 비어 있음`);
    for (const c of e.from) cellOk(c, `출구 ${e.id} from`);
    if (!(e.pos.z > 0)) bad(`출구 ${e.id}: pos.z 는 양수`);
  }

  // 인사
  if (level.bow) {
    const b = level.bow;
    const head = level.parts.find((p) => p.id === b.partId);
    if (!head) bad(`bow: 없는 부위 ${b.partId}`);
    else if (head.motion.kind !== 'bow') bad(`bow: 부위 ${b.partId} 의 motion 이 bow 가 아님`);
    else if (!head.window) bad(`bow: 부위 ${b.partId} 에 판정 창(window)이 없음 — 인사 분류에 필요`);
    if (!(b.windowStart <= b.windowEnd && b.windowEnd <= level.totalBeats && b.windowStart >= 1)) bad('bow: 창 범위 오류');
    if (!(b.cueBeat >= 1 && b.cueBeat + 1 <= level.totalBeats)) bad('bow: cueBeat 범위 오류');
    if (!(b.threshold > 0 && b.threshold <= 1)) bad('bow: threshold 는 0~1');
  }

  return out;
}
