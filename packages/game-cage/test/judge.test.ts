import { describe, expect, it } from 'vitest';
import type { ArtifactId, ChapterId, EvidenceItem, JudgeInput, Meaning, TraceKey, TraceLocation } from '../src/contract.ts';
import { ARTIFACTS } from '../src/content/artifacts.ts';
import { judgePaper } from '../src/judge.ts';
import { parseSentence } from '../src/parser.ts';

// ─────────────────────────────────────────────────────────────
// 엔진 없이 직접 만드는 증거
// ─────────────────────────────────────────────────────────────

function stat(id: string, chapterId: ChapterId = 'mine'): EvidenceItem {
  for (const a of Object.values(ARTIFACTS)) {
    const s = a.staticEvidence.find((x) => x.id === id);
    if (s) return { id: s.id, artifactId: a.id, partId: s.partId, kind: s.kind, key: s.key, label: s.label, chapterId };
  }
  throw new Error(`정적 증거 없음: ${id}`);
}

function trace(id: string, artifactId: ArtifactId, key: TraceKey, chapterId: ChapterId = 'mine'): EvidenceItem {
  const location = key.split('@')[1] as TraceLocation;
  return {
    id,
    artifactId,
    partId: location,
    kind: 'trace',
    key,
    label: `흔적 ${key}`,
    location,
    createdTick: 3,
    layerVersion: 2,
    chapterId,
  };
}

function context(id: string, artifactId: ArtifactId, key: string, chapterId: ChapterId = 'mine'): EvidenceItem {
  return { id, artifactId, partId: 'site', kind: 'context', key, label: `맥락 ${key}`, createdTick: 4, chapterId };
}

const DARK: Meaning = { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' };
const FIRE: Meaning = { artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' };

const FORM = stat('cage.latch.form');
const RING = stat('cage.ring.form');
const MATERIAL = stat('cage.base.material');
const SOOT_IN = trace('tr.1', 'cage', 'soot@inner');
const SOOT_OUT = trace('tr.2', 'cage', 'soot@outer');
const CROSS = context('ctx.1', 'cage', 'ctx.mine.crossroads');
const FURNACE = context('ctx.2', 'cage', 'ctx.mine.furnace');
const ALL = [FORM, RING, MATERIAL, SOOT_IN, SOOT_OUT, CROSS, FURNACE];

function mk(over: Partial<JudgeInput>): JudgeInput {
  return {
    chapterId: 'mine',
    artifactId: 'cage',
    artifactStamp: 7,
    artifactVersion: 4,
    meaning: DARK,
    parse: null,
    citedEvidenceIds: [],
    evidence: ALL,
    investigated: ALL.map((e) => e.id),
    tick: 42,
    ...over,
  };
}

function expectRecoverable(r: ReturnType<typeof judgePaper>) {
  expect(r.verdict).toBe('rejected');
  expect(r.reasons.length).toBeGreaterThanOrEqual(1);
  expect(r.nextActions.length).toBeGreaterThanOrEqual(1);
}

describe('승인', () => {
  it('새장 형태 + 안쪽 그을음 + 어둠 담기 → 승인', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1'] }));
    expect(r.verdict).toBe('approved');
    expect(r.functionId).toBe('dark_contain');
    expect(r.orthodox).toBe(false);
    expect(r.usedEvidence.map((l) => l.role)).toEqual(['form', 'trace']);
    expect(r.supportedActions).toEqual([{ op: 'capture', label: '새장을 열어 어둠 담기' }]);
    // 승인됐지만 정설 미달 — 부족한 근거에 선택 항목(관련 맥락)만 (SA-R31)
    expect(r.missing).toEqual([{ kind: 'context', label: '관련 출토 맥락(정설 요건 — 선택)' }]);
    expect(r.nextActions.length).toBeGreaterThan(0);
  });

  it('같은 증거 + 불의 혼 의미 → 승인(다른 기능)', () => {
    const r = judgePaper(mk({ meaning: FIRE, citedEvidenceIds: ['cage.latch.form', 'tr.1'] }));
    expect(r.verdict).toBe('approved');
    expect(r.functionId).toBe('fire_spirit');
    expect(r.supportedActions.map((a) => a.op)).toEqual(['takeEmber', 'releaseBird']);
  });

  it('심사서 머리값은 입력 그대로', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1'] }));
    expect(r.artifactStamp).toBe(7);
    expect(r.artifactVersion).toBe(4);
    expect(r.chapterId).toBe('mine');
    expect(r.artifactId).toBe('cage');
    expect(r.tick).toBe(42);
  });

  it('2장·3장 기능', () => {
    const loop = stat('plate.loop.form', 'belfry');
    const flat = stat('plate.face.form', 'belfry');
    const rim = trace('tr.5', 'plate', 'rim_strike@rim', 'belfry');
    const pol = trace('tr.6', 'plate', 'polish@inner', 'belfry');
    const ev2 = [loop, flat, rim, pol];
    const base2 = { chapterId: 'belfry' as const, artifactId: 'plate' as const, evidence: ev2, investigated: ev2.map((e) => e.id) };
    const res = judgePaper(
      mk({ ...base2, meaning: { artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' }, citedEvidenceIds: ['plate.loop.form', 'tr.5'] }),
    );
    expect(res.verdict).toBe('approved');
    expect(res.functionId).toBe('resonate');
    const ref = judgePaper(
      mk({ ...base2, meaning: { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' }, citedEvidenceIds: ['plate.face.form', 'tr.6'] }),
    );
    expect(ref.verdict).toBe('approved');
    expect(ref.functionId).toBe('reflect');

    const handle = stat('bowl.handle.form', 'garden');
    const side = stat('bowl.side.form', 'garden');
    const scale = trace('tr.8', 'bowl', 'scale@inner', 'garden');
    const silt = trace('tr.9', 'bowl', 'silt@inner', 'garden');
    const ev3 = [handle, side, scale, silt];
    const base3 = { chapterId: 'garden' as const, artifactId: 'bowl' as const, evidence: ev3, investigated: ev3.map((e) => e.id) };
    const carry = judgePaper(
      mk({ ...base3, meaning: { artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' }, citedEvidenceIds: ['bowl.handle.form', 'tr.8'] }),
    );
    expect(carry.verdict).toBe('approved');
    expect(carry.functionId).toBe('water_carry');
    const filterMeaning: Meaning = { artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' };
    expect(judgePaper(mk({ ...base3, meaning: filterMeaning, citedEvidenceIds: ['bowl.side.form', 'tr.9'] })).verdict).toBe('approved');
    // 손잡이 형태로는 거르기 형태 근거가 되지 않는다
    const wrongForm = judgePaper(mk({ ...base3, meaning: filterMeaning, citedEvidenceIds: ['bowl.handle.form', 'tr.9'] }));
    expectRecoverable(wrongForm);
    expect(wrongForm.missing.map((x) => x.kind)).toContain('form');
    expect(wrongForm.nextActions.some((a) => a.includes('구멍 난 면'))).toBe(true);
  });
});

describe('근거 부족', () => {
  it('바깥 그을음만 + 형태 → 기각, 해당 줄 note, missing 에 동적 흔적', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.2'] }));
    expectRecoverable(r);
    const line = r.usedEvidence.find((l) => l.id === 'tr.2')!;
    expect(line.role).toBe('neutral');
    expect(line.note).toBe('바깥 흔적은 안쪽 잔여물 근거가 될 수 없다');
    expect(r.missing.map((m) => m.kind)).toContain('trace');
    expect(r.nextActions.some((a) => a.includes('문지르기'))).toBe(true);
  });

  it('형태 + 맥락만 → 기각, “장소만으로 동적 흔적을 대신할 수 없다”', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'ctx.1'] }));
    expectRecoverable(r);
    expect(r.reasons).toContain('장소만으로 동적 흔적을 대신할 수 없다');
    expect(r.missing.map((m) => m.kind)).toContain('trace');
    expect(r.usedEvidence.find((l) => l.id === 'ctx.1')!.role).toBe('context');
    expect(r.orthodox).toBe(false);
  });

  it('흔적만 → 기각, missing 에 형태', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['tr.1'] }));
    expectRecoverable(r);
    expect(r.missing.map((m) => m.kind)).toEqual(['form']);
    expect(r.nextActions.some((a) => a.includes('빗장'))).toBe(true);
  });

  it('맞지 않는 형태·재질은 중립', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.ring.form', 'cage.base.material', 'tr.1'] }));
    expectRecoverable(r);
    expect(r.usedEvidence.map((l) => l.role)).toEqual(['neutral', 'neutral', 'trace']);
  });

  it('아무것도 인용하지 않음 → 형태·흔적 모두 부족', () => {
    const r = judgePaper(mk({ citedEvidenceIds: [] }));
    expectRecoverable(r);
    expect(r.missing.map((m) => m.kind).sort()).toEqual(['form', 'trace']);
  });
});

describe('인용 검사', () => {
  it('같은 ID 두 번 → 기각, “같은 증거를 두 번 셀 수 없다”', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1', 'tr.1'] }));
    expectRecoverable(r);
    expect(r.usedEvidence).toHaveLength(3);
    expect(r.usedEvidence[2]!.role).toBe('invalid');
    expect(r.usedEvidence[2]!.note).toBe('같은 증거를 두 번 셀 수 없다');
    expect(r.reasons).toContain('증거 ID 중복');
    expect(r.nextActions).toContain('인용 목록에서 중복을 지워라');
  });

  it('미조사 ID → invalid “미래가 조사한 항목만 인용할 수 있다” (내용은 싣지 않음)', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1'], investigated: ['cage.latch.form'] }));
    const line = r.usedEvidence.find((l) => l.id === 'tr.1')!;
    expect(line.role).toBe('invalid');
    expect(line.note).toBe('미래가 조사한 항목만 인용할 수 있다');
    expect(line.kind).toBe('unknown');
    expect(line.label).not.toContain('soot');
    expectRecoverable(r);
  });

  it('없는 ID → invalid “현재 지층에 없는 증거”', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1', 'tr.99'] }));
    const line = r.usedEvidence.find((l) => l.id === 'tr.99')!;
    expect(line.role).toBe('invalid');
    expect(line.note).toBe('현재 지층에 없는 증거');
    // 무효 줄은 세지 않을 뿐, 형태+흔적이 있으면 승인
    expect(r.verdict).toBe('approved');
  });

  it('되감기로 사라진 흔적(증거 목록에 없음) → 무효, 흔적 부족으로 기각', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1'], evidence: ALL.filter((e) => e.id !== 'tr.1') }));
    expect(r.usedEvidence[1]!.note).toBe('현재 지층에 없는 증거');
    expectRecoverable(r);
  });

  it('다른 유물의 증거 → 중립', () => {
    const plateTrace = trace('tr.7', 'plate', 'polish@inner', 'belfry');
    const ev = [...ALL, plateTrace];
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.7'], evidence: ev, investigated: ev.map((e) => e.id) }));
    expect(r.usedEvidence[1]!.role).toBe('neutral');
    expect(r.usedEvidence[1]!.note).toBe('다른 유물의 증거');
    expectRecoverable(r);
  });
});

describe('뜻 미확정·근거 사전 밖', () => {
  it('meaning null + 파서 금지 → 기각, 금지 사유 + 타일 확정 행동', () => {
    const parse = parseSentence('광부들은 이 새장으로 순간이동했다', { chapterId: 'mine', defaultArtifact: 'cage' });
    const r = judgePaper(mk({ meaning: null, parse, citedEvidenceIds: ['cage.latch.form', 'tr.1'] }));
    expectRecoverable(r);
    expect(r.functionId).toBeNull();
    expect(r.reasons).toContain('‘순간이동’은 작용 목록에 없다');
    expect(r.nextActions).toContain('타일로 유물·작용·대상·발동 조건을 확정하세요');
    expect(r.missing.map((m) => m.kind)).toEqual(['meaning']);
    expect(r.supportedActions).toEqual([]);
  });

  it('meaning null + 사람·출구 금지 사유', () => {
    const parse = parseSentence('사람을 집으로 돌려보냈다', { chapterId: 'mine', defaultArtifact: 'cage' });
    const r = judgePaper(mk({ meaning: null, parse }));
    expect(r.reasons).toContain('사람·출구는 대상이 될 수 없다');
    expectRecoverable(r);
  });

  it('meaning null + 후보 둘 → 후보 고르기 안내', () => {
    const parse = parseSentence('새장에 어둠과 불씨를 담아 다녔다', { chapterId: 'mine', defaultArtifact: 'cage' });
    const r = judgePaper(mk({ meaning: null, parse }));
    expectRecoverable(r);
    expect(r.nextActions).toContain('타일로 유물·작용·대상·발동 조건을 확정하세요');
    expect(r.nextActions).toContain('후보 가운데 하나를 고르세요');
  });

  it('meaning null + parse null', () => {
    const r = judgePaper(mk({ meaning: null, parse: null }));
    expectRecoverable(r);
    expect(r.nextActions).toContain('타일로 유물·작용·대상·발동 조건을 확정하세요');
  });

  it('새장/담다/바람 → “근거 사전에 없는 조합” + 대상 슬롯 지적', () => {
    const r = judgePaper(
      mk({ meaning: { artifact: 'cage', action: 'contain', target: 'wind', trigger: 'on_open' }, citedEvidenceIds: ['cage.latch.form', 'tr.1'] }),
    );
    expectRecoverable(r);
    expect(r.functionId).toBeNull();
    expect(r.reasons).toContain('근거 사전에 없는 조합');
    expect(r.reasons.some((x) => x.startsWith('대상') && x.includes('바람'))).toBe(true);
    expect(r.reasons.some((x) => x.startsWith('발동 조건'))).toBe(false);
    expect(r.nextActions.some((a) => a.startsWith('대상 타일을') && a.includes('어둠') && a.includes('불의 혼'))).toBe(true);
    // 유효한 인용은 판정 보류(중립)
    expect(r.usedEvidence.every((l) => l.role === 'neutral')).toBe(true);
  });

  it('발동 조건만 틀림 → 조건 슬롯 지적', () => {
    const r = judgePaper(mk({ meaning: { artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_strike' } }));
    expectRecoverable(r);
    expect(r.reasons).toContain('근거 사전에 없는 조합');
    expect(r.reasons.some((x) => x.startsWith('발동 조건'))).toBe(true);
    expect(r.reasons.some((x) => x.startsWith('대상'))).toBe(false);
    expect(r.nextActions.some((a) => a.includes('열면') && a.includes('밤이 되면'))).toBe(true);
  });

  it('작용이 유물에 없음 → 작용 슬롯 지적', () => {
    const r = judgePaper(mk({ meaning: { artifact: 'cage', action: 'resonate', target: 'sound', trigger: 'on_strike' } }));
    expectRecoverable(r);
    expect(r.reasons.some((x) => x.startsWith('작용'))).toBe(true);
    expect(r.nextActions.some((a) => a.startsWith('작용 타일을'))).toBe(true);
  });

  it('문장 속 유물이 심사 대상과 다름 → 기각', () => {
    const r = judgePaper(mk({ meaning: { artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' } }));
    expectRecoverable(r);
    expect(r.nextActions.some((a) => a.includes('새장'))).toBe(true);
  });
});

describe('정설', () => {
  it('갈림길 맥락 + 어둠 담기 → 정설', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.1'] }));
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(true);
    expect(r.usedEvidence[2]!.role).toBe('context');
  });

  it('불일치 맥락(화로) + 어둠 담기 → 승인이지만 정설 아님, 맥락 줄 중립', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.2'] }));
    expect(r.verdict).toBe('approved');
    expect(r.orthodox).toBe(false);
    expect(r.usedEvidence[2]!.role).toBe('neutral');
    expect(r.usedEvidence[2]!.note).toBe('이 기능과 무관한 맥락');
  });

  it('화로 맥락 + 불의 혼 → 정설', () => {
    const r = judgePaper(mk({ meaning: FIRE, citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.2'] }));
    expect(r.orthodox).toBe(true);
  });

  it('중복 인용이 있으면 맥락이 있어도 정설·승인 아님', () => {
    const r = judgePaper(mk({ citedEvidenceIds: ['cage.latch.form', 'tr.1', 'ctx.1', 'ctx.1'] }));
    expectRecoverable(r);
    expect(r.orthodox).toBe(false);
  });
});

describe('결정론', () => {
  it('같은 입력 → 같은 심사서, 입력 불변', () => {
    const input = mk({ citedEvidenceIds: ['cage.latch.form', 'tr.2', 'tr.2', 'tr.99', 'ctx.1'] });
    const before = JSON.stringify(input);
    expect(judgePaper(input)).toEqual(judgePaper(input));
    expect(JSON.stringify(input)).toBe(before);
  });

  it('모든 기각에는 사유와 다음 행동이 있다', () => {
    const metas: (Meaning | null)[] = [DARK, FIRE, null, { artifact: 'cage', action: 'burn', target: 'wind', trigger: 'on_pour' }];
    const cites = [[], ['tr.1'], ['cage.latch.form'], ['cage.latch.form', 'tr.2'], ['cage.latch.form', 'ctx.1'], ['tr.1', 'tr.1'], ['nope']];
    for (const meaning of metas) {
      for (const citedEvidenceIds of cites) {
        const r = judgePaper(mk({ meaning, citedEvidenceIds }));
        if (r.verdict === 'rejected') {
          expect(r.reasons.length).toBeGreaterThanOrEqual(1);
          expect(r.nextActions.length).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });
});
