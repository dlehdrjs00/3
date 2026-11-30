/**
 * 장면 미리보기 PNG (의존성 없음: node:zlib 으로 직접 인코딩).
 *
 *   npx tsx scripts/render-level.ts --level main --solution main-A --beats 8,10-11 [--q 0123] [--out docs/qa/tmp] [--scale 2]
 *   npx tsx scripts/render-level.ts --level main --plan my-plan.json --beats 42-43
 *   npx tsx scripts/render-level.ts --level rehearsal1 --beats 0          (빈 계획, 0 = 초기 정지 장면)
 *
 * 한 장에 박마다 한 줄: 서브포즈 q0~q3 의 관객 스크린 + 맨 오른쪽에 무대 뒤 도면(그 박 끝 상태).
 * 스크린 색: 검정 = 실제 그림자 S, 파랑 선 = 목표 T 윤곽, 빨강 = 누락(T∖S), 주황 = 돌출(S∖T),
 * 자홍 = 배우 노출 픽셀, 초록 테두리 = 부위 판정 창, 배우·장치 윤곽은 각자 색 점선.
 * 머리글 1줄: 박·q·전체 IoU·최대 노출(배우)·부위 창 IoU(부위 id 앞 두 글자 + 값, 관객 그림자 S 전체 기준 — 필수 박 큐가 쓰는 값).
 * 머리글 2줄: HOLD = 그 박 판정 보고서(cueChecks, kind 'hold')의 걸쇠 유지 IoU 를 그 서브포즈 값으로 그대로 옮긴 것
 *   (역할 id 앞 두 글자 + 값, 0.80 미만이면 X·빨강). 걸쇠 유지는 H = 연결된 비고정 작동기 ∪ 역할 소품 그림자만 재므로(R-7.4b·R-12.6)
 *   몸·머리 그림자가 섞이는 1줄 부위 창 IoU 와 다르다(예: main-double-yawn 46박 q1 = 1줄 JA0.57, 2줄 HOLD JA0.14X — 판정은 0.14).
 *   빈 박에만 있고, 잠금 전에는 창 안 장치가 그 박에 움직인 빈 박에만 있다. 기록이 없는 박은 'HOLD -'.
 * 도면 위 꼬리표: SUS 의심(박 끝) +오차+노출, 직전 박 끝에 무대가 잠겼으면 LOCK(이 박 걸쇠 유지 실패 = POST_EXIT_CUE).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';
import {
  CUE_IOU_MIN,
  MASK_H,
  MASK_W,
  actionsForBeat,
  cellAnchor,
  emptyPlan,
  judgeScene,
  parsePlan,
  rasterize,
  sceneAt,
  sceneOfState,
  simulate,
  windowToPixels,
  type BeatReport,
  type LevelData,
  type Plan,
  type Scene,
  type SimResult,
  type Subpose,
} from '../src/core/index';
import { getLevel, SOLUTIONS } from '../src/levels/index';

// ───────────────────────────── PNG ─────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

export function encodePNG(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

// ───────────────────────────── 래스터 그림판 ─────────────────────────────

type RGB = [number, number, number];

class Img {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    bg: RGB = [255, 255, 255],
  ) {
    this.data = new Uint8Array(w * h * 3);
    this.fill(0, 0, w, h, bg);
  }
  set(x: number, y: number, c: RGB): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = (y * this.w + x) * 3;
    this.data[k] = c[0];
    this.data[k + 1] = c[1];
    this.data[k + 2] = c[2];
  }
  fill(x0: number, y0: number, w: number, h: number, c: RGB): void {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y0 + h); y++)
      for (let x = Math.max(0, x0); x < Math.min(this.w, x0 + w); x++) this.set(x, y, c);
  }
  rect(x0: number, y0: number, w: number, h: number, c: RGB): void {
    this.line(x0, y0, x0 + w, y0, c);
    this.line(x0 + w, y0, x0 + w, y0 + h, c);
    this.line(x0 + w, y0 + h, x0, y0 + h, c);
    this.line(x0, y0 + h, x0, y0, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, dash = 0): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      if (dash > 0 && Math.floor(i / dash) % 2 === 1) continue;
      this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB, filled = false): void {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (filled ? d <= r : Math.abs(d - r) < 0.6) this.set(cx + x, cy + y, c);
      }
  }
  blit(src: Img, ox: number, oy: number): void {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const k = (y * src.w + x) * 3;
        this.set(ox + x, oy + y, [src.data[k]!, src.data[k + 1]!, src.data[k + 2]!]);
      }
  }
  text(x: number, y: number, s: string, c: RGB, scale = 1): void {
    let cx = x;
    for (const ch of s.toUpperCase()) {
      const g = FONT[ch] ?? FONT['?']!;
      for (let row = 0; row < 5; row++)
        for (let col = 0; col < 3; col++)
          if (g[row]! & (4 >> col)) this.fill(cx + col * scale, y + row * scale, scale, scale, c);
      cx += 4 * scale;
    }
  }
}

/** 3×5 비트맵 글꼴(행마다 3비트) */
const FONT: Record<string, number[]> = {
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 7, 1, 7], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 1, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7],
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [7, 4, 4, 4, 7], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4],
  G: [7, 4, 5, 5, 7], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 7], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [7, 5, 5, 5, 7], P: [7, 5, 7, 4, 4], Q: [7, 5, 5, 7, 1], R: [6, 5, 6, 5, 5],
  S: [7, 4, 7, 1, 7], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7], ' ': [0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 2], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0],
  '+': [0, 2, 7, 2, 0], '/': [1, 1, 2, 4, 4], '=': [0, 7, 0, 7, 0], '%': [5, 1, 2, 4, 5], '?': [7, 1, 2, 0, 2], '(': [1, 2, 2, 2, 1],
  ')': [4, 2, 2, 2, 4], '>': [4, 2, 1, 2, 4], '<': [1, 2, 4, 2, 1], '*': [5, 2, 7, 2, 5], '#': [5, 7, 5, 7, 5],
};

const COL = {
  bg: [246, 240, 228] as RGB,
  S: [20, 18, 16] as RGB,
  Tline: [40, 110, 230] as RGB,
  missing: [235, 90, 80] as RGB,
  protrude: [245, 160, 40] as RGB,
  exposed: [220, 40, 200] as RGB,
  window: [40, 170, 80] as RGB,
  text: [30, 30, 30] as RGB,
  header: [255, 255, 255] as RGB,
};

function hex(c: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!m) return [120, 120, 120];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ───────────────────────────── 관객 스크린 ─────────────────────────────

function screenPanel(level: LevelData, scene: Scene, scale: number): { img: Img; label: string } {
  const j = judgeScene(level, scene);
  const W = MASK_W;
  const H = MASK_H;
  const img = new Img(W * scale, H * scale, COL.bg);
  const put = (i: number, jj: number, c: RGB): void => img.fill(i * scale, (H - 1 - jj) * scale, scale, scale, c);
  const m = j.masks;
  for (let jj = 0; jj < H; jj++)
    for (let i = 0; i < W; i++) {
      const k = jj * W + i;
      if (m.exposed.data[k]) put(i, jj, COL.exposed);
      else if (m.protrude.data[k]) put(i, jj, COL.protrude);
      else if (m.S.data[k]) put(i, jj, COL.S);
      else if (m.missing.data[k]) put(i, jj, COL.missing);
    }
  // T 윤곽
  for (let jj = 0; jj < H; jj++)
    for (let i = 0; i < W; i++) {
      const k = jj * W + i;
      if (!m.T.data[k]) continue;
      const edge =
        i === 0 || jj === 0 || i === W - 1 || jj === H - 1 || !m.T.data[k - 1] || !m.T.data[k + 1] || !m.T.data[k - W] || !m.T.data[k + W];
      if (edge) put(i, jj, COL.Tline);
    }
  // 배우·장치 윤곽
  for (const c of scene.casters) {
    if (c.kind !== 'actorBody' && c.kind !== 'device') continue;
    const mk = rasterize(level, [c.screen]);
    const color: RGB =
      c.kind === 'actorBody' ? hex(level.actors.find((a) => a.id === c.actorId)?.color ?? '#888888') : [230, 200, 40];
    for (let jj = 0; jj < H; jj++)
      for (let i = 0; i < W; i++) {
        const k = jj * W + i;
        if (!mk.data[k]) continue;
        const edge = !mk.data[k - 1] || !mk.data[k + 1] || !mk.data[k - W] || !mk.data[k + W];
        if (edge && (i + jj) % 2 === 0) put(i, jj, color);
      }
  }
  // 부위 창
  for (const p of level.parts) {
    if (!p.window) continue;
    const pw = windowToPixels(level, p.window);
    img.rect(pw.i0 * scale, (H - pw.j1) * scale, (pw.i1 - pw.i0) * scale - 1, (pw.j1 - pw.j0) * scale - 1, COL.window);
  }
  let worst = 0;
  let who = '';
  for (const [a, e] of Object.entries(j.exposure)) if (e > worst) [worst, who] = [e, a];
  const parts = Object.entries(j.partIoU)
    .filter(([pid]) => level.parts.find((p) => p.id === pid)?.window)
    .map(([pid, v]) => `${pid.slice(0, 2)}${v.toFixed(2)}`)
    .join(' ');
  const label = `Q${scene.q ?? 'S'} IOU${j.iou.toFixed(3)} EXP${worst.toFixed(2)}${who ? ' ' + who.slice(0, 3) : ''} ${parts}${j.bowClass ? ' BOW' + j.bowClass : ''}`;
  return { img, label };
}

// ───────────────────────────── 무대 뒤 도면 ─────────────────────────────

function planPanel(level: LevelData, res: SimResult | null, beat: number, w: number, h: number): Img {
  const img = new Img(w, h, [36, 30, 26]);
  const st = res ? res.states[Math.min(beat, res.states.length - 1)]! : null;
  const xs: number[] = [level.light.x];
  for (let r = 0; r < level.rails.length; r++) for (let c = 0; c < level.columns.length; c++) xs.push(cellAnchor(level, { r, c }).x);
  for (const e of level.exits) xs.push(e.pos.x);
  const minX = Math.min(...xs) - 0.6;
  const maxX = Math.max(...xs) + 0.6;
  const X = (x: number): number => 16 + ((x - minX) / (maxX - minX)) * (w - 32);
  const Z = (z: number): number => 14 + (z / level.screen.z) * (h - 28);
  const L = { x: X(level.light.x), y: Z(0) };
  // 스크린
  img.line(0, Z(level.screen.z), w, Z(level.screen.z), [200, 200, 200]);
  // 광선
  for (let c = 0; c < level.columns.length; c++) {
    const a = cellAnchor(level, { r: level.rails.length - 1, c });
    img.line(L.x, L.y, X(a.x), Z(a.z), [80, 70, 60], 3);
  }
  // 레일
  for (const r of level.rails) img.line(8, Z(r.z), w - 8, Z(r.z), [110, 95, 80]);
  img.circle(L.x, L.y, 5, [255, 220, 120], true);
  // 칸
  for (let r = 0; r < level.rails.length; r++)
    for (let c = 0; c < level.columns.length; c++) {
      const a = cellAnchor(level, { r, c });
      img.rect(X(a.x) - 9, Z(a.z) - 9, 18, 18, [150, 135, 115]);
      img.text(X(a.x) - 9, Z(a.z) + 11, `${r + 1}${c + 1}`, [150, 135, 115]);
    }
  // 출구
  for (const e of level.exits) {
    img.fill(X(e.pos.x) - 6, Z(e.pos.z) - 6, 12, 12, [60, 150, 90]);
    for (const f of e.from) {
      const a = cellAnchor(level, f);
      img.line(X(a.x), Z(a.z), X(e.pos.x), Z(e.pos.z), [60, 150, 90], 2);
    }
  }
  // 바퀴·큐
  for (const wsp of level.wheels) {
    const a = cellAnchor(level, wsp.cell);
    const ws = st?.wheels[wsp.id];
    img.circle(X(a.x) - 5, Z(a.z) - 5, 4, ws?.running ? [255, 200, 60] : [150, 140, 120]);
  }
  for (const cq of level.cues) {
    const a = cellAnchor(level, cq.cell);
    img.fill(X(a.x) - 9, Z(a.z) - 8, 7, 3, [255, 200, 60]);
  }
  if (st) {
    for (const act of Object.values(st.actuators)) {
      const a = cellAnchor(level, act.cell);
      img.fill(X(a.x) + 2, Z(a.z) - 8, 6, 6, act.fixed ? [150, 150, 150] : [240, 190, 70]);
    }
    for (const sg of Object.values(st.signals)) {
      const act = st.actuators[sg.actuatorId];
      const wsp = level.wheels.find((x) => x.id === sg.sourceId) ?? level.cues.find((x) => x.id === sg.sourceId);
      if (!act || !wsp) continue;
      const a = cellAnchor(level, act.cell);
      const b = cellAnchor(level, wsp.cell);
      img.line(X(a.x) + 5, Z(a.z) - 5, X(b.x) - 5, Z(b.z) - 5, sg.spent ? [120, 110, 100] : [255, 210, 90], 2);
    }
    for (const actor of level.actors) {
      const as = st.actors[actor.id];
      if (!as?.cell) continue;
      const a = cellAnchor(level, as.cell);
      img.circle(X(a.x), Z(a.z) + 1, 5, hex(actor.color), true);
    }
  }
  img.text(4, 4, `B${beat}`, [240, 230, 210]);
  return img;
}

// ───────────────────────────── 실행 ─────────────────────────────

function parseBeats(spec: string, max: number): number[] {
  const out: number[] = [];
  for (const part of spec.split(',')) {
    const t = part.trim();
    if (!t) continue;
    const m = /^(\d+)-(\d+)$/.exec(t);
    if (m) for (let b = Number(m[1]); b <= Number(m[2]); b++) out.push(b);
    else out.push(Number(t));
  }
  return out.filter((b) => Number.isInteger(b) && b >= 0 && b <= max);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/**
 * 서브포즈 q 의 걸쇠 유지 꼬리표(머리글 2줄): 판정 보고서 값 그대로(재계산하지 않음 — UI·verify 와 같은 수치).
 * 반환 bad = 이 q 에서 0.80 미만인 역할이 있음.
 */
export function holdLabel(rep: BeatReport | undefined, q: Subpose): { text: string; bad: boolean } {
  const holds = rep ? rep.cueChecks.filter((c) => c.kind === 'hold') : [];
  if (!holds.length) return { text: 'HOLD -', bad: false };
  let bad = false;
  const parts = holds.map((c) => {
    const v = c.ious[q]!;
    const fail = !(v >= CUE_IOU_MIN);
    if (fail) bad = true;
    return `${c.roleId.slice(0, 2)}${v.toFixed(2)}${fail ? 'X' : ''}`;
  });
  return { text: `HOLD ${parts.join(' ')}`, bad };
}

export function renderSheet(level: LevelData, plan: Plan, beats: number[], qs: Subpose[], scale: number): Img {
  const res = simulate(level, plan, { untilBeat: Math.max(0, ...beats) });
  const pw = MASK_W * scale;
  const ph = MASK_H * scale;
  const head = 17;
  const planW = 300;
  const cols = beats.every((b) => b === 0) ? 1 : qs.length;
  const sheet = new Img(cols * (pw + 4) + planW + 4, beats.length * (ph + head + 4), [200, 195, 185]);
  beats.forEach((b, row) => {
    const y0 = row * (ph + head + 4);
    if (b === 0) {
      const { img, label } = screenPanel(level, sceneOfState(level, res.states[0]!), scale);
      sheet.blit(img, 0, y0 + head);
      sheet.text(2, y0 + 2, `B0 ${label}`, COL.text);
    } else {
      const prev = res.states[b - 1]!;
      const acts = actionsForBeat(plan, b);
      const rep = res.reports[b - 1];
      qs.forEach((q, k) => {
        const { img, label } = screenPanel(level, sceneAt(level, prev, acts, b, q), scale);
        sheet.blit(img, k * (pw + 4), y0 + head);
        sheet.text(k * (pw + 4) + 2, y0 + 2, `B${b} ${label}`, COL.text);
        const hl = holdLabel(rep, q);
        sheet.text(k * (pw + 4) + 2, y0 + 9, hl.text, hl.bad ? [200, 30, 30] : COL.text);
      });
      if (rep) {
        const tag = `SUS${rep.suspicionAfter} +${rep.errorAdded}+${rep.exposureAdded}${prev.locked ? ' LOCK' : ''}`;
        sheet.text(cols * (pw + 4) + 2, y0 + 2, tag, rep.errorAdded || rep.exposureAdded ? [200, 30, 30] : COL.text);
      }
    }
    sheet.blit(planPanel(level, res, b, planW, ph), cols * (pw + 4), y0 + head);
  });
  return sheet;
}

function main(): void {
  const levelId = arg('level') ?? 'main';
  const level = getLevel(levelId);
  let plan: Plan = emptyPlan(level.id);
  const solId = arg('solution');
  const planFile = arg('plan');
  if (solId) {
    const sol = SOLUTIONS.find((s) => s.id === solId);
    if (!sol) throw new Error(`해법 없음: ${solId}`);
    plan = sol.plan;
  } else if (planFile) {
    plan = parsePlan(readFileSync(planFile, 'utf8'));
  }
  const beats = parseBeats(arg('beats') ?? '0', level.totalBeats);
  const qs = (arg('q') ?? '0123').split('').map(Number).filter((q) => q >= 0 && q <= 3) as Subpose[];
  const scale = Number(arg('scale') ?? '1') || 1;
  const outDir = arg('out') ?? 'docs/qa/tmp';
  mkdirSync(outDir, { recursive: true });
  const sheet = renderSheet(level, plan, beats.length ? beats : [0], qs, scale);
  const name = arg('name') ?? `${level.id}-${solId ?? (planFile ? 'plan' : 'empty')}-${(arg('beats') ?? '0').replace(/[^0-9,-]/g, '').replace(/,/g, '_')}`;
  const file = join(outDir, `${name}.png`);
  writeFileSync(file, encodePNG(sheet.w, sheet.h, sheet.data));
  console.log(file);
}

if (process.argv[1] && /render-level/.test(process.argv[1])) main();
