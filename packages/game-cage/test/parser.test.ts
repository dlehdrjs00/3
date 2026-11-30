import { describe, expect, it } from 'vitest';
import type { ActionSlot, ArtifactId, Meaning, ParseContext, TargetSlot, TriggerSlot } from '../src/contract.ts';
import { FUNCTION_LIST } from '../src/content/functions.ts';
import { ACTION_LABELS, TARGET_LABELS, TRIGGER_LABELS } from '../src/content/labels.ts';
import { josa, parseSentence, renderMeaning } from '../src/parser.ts';

const MINE: ParseContext = { chapterId: 'mine', defaultArtifact: 'cage' };
const BELFRY: ParseContext = { chapterId: 'belfry', defaultArtifact: 'plate' };
const GARDEN: ParseContext = { chapterId: 'garden', defaultArtifact: 'bowl' };
const UNKNOWN_NOTE = '전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.';

function only(text: string, ctx: ParseContext) {
  const r = parseSentence(text, ctx);
  expect(r.forbidden).toEqual([]);
  expect(r.unknown).toBe(false);
  expect(r.candidates).toHaveLength(1);
  return r.candidates[0]!;
}

describe('기준 문장 (DESIGN §11) — 엔진 자동 채택을 위해 후보가 정확히 1개', () => {
  it('“광부들은 이 새장에 어둠을 잡아두었다” → 어둠 담기(조건 추정)', () => {
    const c = only('광부들은 이 새장에 어둠을 잡아두었다', MINE);
    expect(c.meaning).toEqual({ artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' });
    expect(c.functionId).toBe('dark_contain');
    expect(c.inferred).toEqual(['trigger']);
    expect(c.gloss).toBe('광부들은 새장을 열면 어둠을 담아 두었다.');
    expect(c.matched.map((x) => x.slot)).toEqual(['artifact', 'action', 'target']);
  });

  it('“광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다” → 불의 혼 나르기', () => {
    const c = only('광부들은 불이 죽으면 그 혼을 새에 담아 데리고 다녔다', MINE);
    expect(c.meaning).toEqual({ artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' });
    expect(c.functionId).toBe('fire_spirit');
    expect(c.inferred).toEqual([]);
    // '새에 담아'의 새는 그릇(새장), '혼'은 불 문맥으로 불의 혼
    expect(c.matched).toContainEqual({ slot: 'artifact', text: '새' });
    expect(c.matched).toContainEqual({ slot: 'target', text: '혼' });
    expect(c.matched).toContainEqual({ slot: 'trigger', text: '불이 죽으면' });
  });

  it('띄어쓰기 변형 “잡아 두었다” 도 어둠 담기', () => {
    const c = only('광부들은 이 새장에 어둠을 잡아 두었다', MINE);
    expect(c.functionId).toBe('dark_contain');
    expect(c.meaning.action).toBe('contain');
  });

  it('“새 장” 띄어쓰기·문장부호를 흡수한다', () => {
    expect(only('광부들은, 이 새 장에… 어둠을 잡아두었다!!', MINE).functionId).toBe('dark_contain');
    expect(only('  광부들은   이 새장에 "어둠"을 잡아두었다. ', MINE).functionId).toBe('dark_contain');
  });
});

describe('어미·조사 변형 흡수', () => {
  const darkVariants = [
    '광부들은 이 새장에 어둠을 가두었다',
    '광부들은 이 새장에 어둠을 가뒀다',
    '광부들은 새장에 어둠을 가둔다',
    '광부들이 어둠을 가두던 새장',
    '광부들은 새장에 어둠을 넣어 두었다',
    '광부들은 새장에 어둠을 모아두었다',
    '광부들은 새장에 어둠을 붙잡아 두었다',
    '광부들은 새장에 어둠을 담았다',
    '광부가 새장에 어둠을 담았다',
    '광부들은 이 쇠살 물건에 어둠을 담아 두었다',
  ];
  for (const s of darkVariants) {
    it(`“${s}” → dark_contain`, () => {
      expect(only(s, MINE).functionId).toBe('dark_contain');
    });
  }

  it('-했다 / -게 했다 / -였다 계열', () => {
    expect(only('광부들은 청동판으로 빛을 반사했다', BELFRY).functionId).toBe('reflect');
    expect(only('광부들은 종판을 울리게 했다', BELFRY).functionId).toBe('resonate');
    expect(only('광부들은 수로 그릇으로 흙물을 여과했다', GARDEN).functionId).toBe('water_filter');
  });

  it('불씨·불새 → 불의 혼', () => {
    expect(only('광부들은 새장으로 불씨를 옮겼다', MINE).functionId).toBe('fire_spirit');
    expect(only('광부들은 불새를 새장에 데리고 다녔다', MINE).functionId).toBe('fire_spirit');
  });
});

describe('두 해석', () => {
  it('“새장에 어둠과 불씨를 담아 다녔다” → 후보 ≥2 (어둠 담기·불의 혼 둘 다)', () => {
    const r = parseSentence('새장에 어둠과 불씨를 담아 다녔다', MINE);
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
    const ids = r.candidates.map((c) => c.functionId);
    expect(ids).toContain('dark_contain');
    expect(ids).toContain('fire_spirit');
    expect(r.notes.join(' ')).toContain('둘 이상');
  });

  it('불 문맥 없는 ‘혼’은 대상으로 읽지 않고 안내만 남긴다', () => {
    const r = parseSentence('광부들은 그 혼을 새에 담아 데리고 다녔다', MINE);
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
    expect(r.notes.some((n) => n.includes('‘혼’'))).toBe(true);
  });
});

describe('2장·3장 문장', () => {
  it('“광부들은 이 청동판을 매달아 치면 울리게 했다” → 공명', () => {
    const c = only('광부들은 이 청동판을 매달아 치면 울리게 했다', BELFRY);
    expect(c.functionId).toBe('resonate');
    expect(c.meaning).toEqual({ artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' });
    expect(c.inferred).toEqual(['target']);
  });

  it('“광부들은 청동판으로 햇빛을 비추었다” → 반사', () => {
    const c = only('광부들은 청동판으로 햇빛을 비추었다', BELFRY);
    expect(c.functionId).toBe('reflect');
    expect(c.meaning).toEqual({ artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' });
  });

  it('“광부들은 이 그릇으로 물을 날랐다” → 물 옮기기', () => {
    const c = only('광부들은 이 그릇으로 물을 날랐다', GARDEN);
    expect(c.functionId).toBe('water_carry');
    expect(c.meaning).toEqual({ artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' });
  });

  it('“광부들은 이 그릇으로 흙탕물을 걸렀다” → 물 거르기 (흙탕물 ≠ 물)', () => {
    const c = only('광부들은 이 그릇으로 흙탕물을 걸렀다', GARDEN);
    expect(c.functionId).toBe('water_filter');
    expect(c.meaning.target).toBe('muddy_water');
  });

  it('조건까지 쓴 변형', () => {
    expect(only('광부들은 이 판을 두드려 소리를 냈다', BELFRY).functionId).toBe('resonate');
    expect(only('광부들은 청동판에 햇빛을 받아 관측 틈을 비췄다', BELFRY).functionId).toBe('reflect');
    const f = only('광부들은 흙탕물을 그릇에 부어 걸러냈다', GARDEN);
    expect(f.functionId).toBe('water_filter');
    expect(f.inferred).toEqual([]);
  });

  it('‘물건’·‘우물’의 물, 관형사 ‘새’ 는 대상이 아니다', () => {
    const a = only('광부들은 이 물건으로 물을 날랐다', GARDEN);
    expect(a.functionId).toBe('water_carry');
    expect(a.inferred).toEqual(['artifact', 'trigger']);
    expect(only('광부들은 새 그릇으로 물을 날랐다', GARDEN).meaning.target).toBe('water');
  });
});

describe('금지 범주 — 후보 없이 사유만', () => {
  const cases: [string, string[]][] = [
    ['광부들은 이 새장으로 순간이동했다', ['teleport']],
    ['광부들은 이 새장으로 사람을 집으로 돌려보냈다', ['person', 'exit']],
    ['이 새장은 만능 열쇠였다', ['infinite', 'key']],
    ['광부들은 이 새장으로 탈출했다', ['victory']],
    ['광부들은 이 새장 덕분에 승리했다', ['victory']],
    ['광부들은 새장에 어둠을 무한히 담았다', ['infinite']],
    ['광부들은 이 새장으로 모든 문을 열었다', ['infinite']],
    ['아이를 새장에 넣었다', ['person']],
    ['광부들은 밖으로 나가는 길을 찾았다', ['exit']],
  ];
  for (const [text, cats] of cases) {
    it(`“${text}” → ${cats.join('+')}`, () => {
      const r = parseSentence(text, MINE);
      expect(r.candidates).toEqual([]);
      const got = r.forbidden.map((f) => f.category);
      for (const c of cats) expect(got).toContain(c);
      for (const f of r.forbidden) expect(f.reason.length).toBeGreaterThan(0);
    });
  }

  it('사유 문장 (DESIGN §10 예시 그대로)', () => {
    expect(parseSentence('광부들은 이 새장으로 순간이동했다', MINE).forbidden[0]!.reason).toBe('‘순간이동’은 작용 목록에 없다');
    expect(parseSentence('사람을 집으로 돌려보냈다', MINE).forbidden[0]!.reason).toBe('사람·출구는 대상이 될 수 없다');
    expect(parseSentence('이 새장은 만능 열쇠였다', MINE).forbidden[0]!.reason).toBe(
      '‘만능’은 유한한 기능이 아니다 — 전시 제목으로만 보존',
    );
  });

  it('주어 ‘광부들은/광부가’ 는 사람 금지가 아니다', () => {
    expect(parseSentence('광부들은 이 새장에 어둠을 잡아두었다', MINE).forbidden).toEqual([]);
    expect(parseSentence('광부가 새장에 어둠을 담았다', MINE).forbidden).toEqual([]);
    expect(parseSentence('광부들이 새장에 어둠을 담았다', MINE).forbidden).toEqual([]);
    expect(parseSentence('광부를 새장에 넣었다', MINE).forbidden.map((f) => f.category)).toEqual(['person']);
  });
});

describe('모르는 문구', () => {
  for (const t of ['광부들은 이것을 좋아했다', '', '새장', '!!!']) {
    it(`“${t}” → unknown`, () => {
      const r = parseSentence(t, MINE);
      expect(r.candidates).toEqual([]);
      expect(r.forbidden).toEqual([]);
      expect(r.unknown).toBe(true);
      expect(r.notes).toEqual([UNKNOWN_NOTE]);
    });
  }
});

describe('근거 사전에 없는 조합도 후보로 낸다(심사에서 기각)', () => {
  it('새장/담다/바람 → functionId null 후보 1개', () => {
    const c = only('새장에 바람을 담았다', MINE);
    expect(c.functionId).toBeNull();
    expect(c.meaning).toEqual({ artifact: 'cage', action: 'contain', target: 'wind', trigger: 'on_open' });
  });

  it('새장에 새를 담았다 → 생물 새(bird)', () => {
    const c = only('광부들은 새장에 새를 담았다', MINE);
    expect(c.meaning.target).toBe('bird');
    expect(c.functionId).toBeNull();
  });
});

describe('후보 형식', () => {
  it('점수 내림차순·최대 4개·동일 의미 없음·gloss = renderMeaning', () => {
    const texts = [
      '새장에 어둠과 불씨와 바람과 소리와 빛을 담아 데리고 다니며 숨기고 울렸다',
      '청동판과 새장과 그릇으로 물과 어둠을 담아 날랐다',
    ];
    for (const t of texts) {
      const r = parseSentence(t, MINE);
      expect(r.candidates.length).toBeLessThanOrEqual(4);
      const keys = r.candidates.map((c) => JSON.stringify(c.meaning));
      expect(new Set(keys).size).toBe(keys.length);
      for (let i = 1; i < r.candidates.length; i++) {
        expect(r.candidates[i - 1]!.score).toBeGreaterThanOrEqual(r.candidates[i]!.score);
      }
      for (const c of r.candidates) expect(c.gloss).toBe(renderMeaning(c.meaning));
    }
  });

  it('결정론 — 같은 입력이면 같은 결과', () => {
    const t = '새장에 어둠과 불씨를 담아 다녔다';
    expect(parseSentence(t, MINE)).toEqual(parseSentence(t, MINE));
  });

  it('유물 미명시 → ctx.defaultArtifact 로 추정', () => {
    const c = only('광부들은 어둠을 잡아두었다', MINE);
    expect(c.meaning.artifact).toBe('cage');
    expect(c.inferred).toEqual(['artifact', 'trigger']);
  });
});

describe('renderMeaning', () => {
  it('기본형 "광부들은 {유물}을 {조건} {대상}을 {작용}."', () => {
    expect(renderMeaning({ artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' })).toBe(
      '광부들은 새장을 열면 어둠을 담아 두었다.',
    );
    expect(renderMeaning({ artifact: 'plate', action: 'resonate', target: 'sound', trigger: 'on_strike' })).toBe(
      '광부들은 청동판을 치면 소리를 울렸다.',
    );
    expect(renderMeaning({ artifact: 'bowl', action: 'carry', target: 'water', trigger: 'on_lift' })).toBe(
      '광부들은 수로 그릇을 들어 올리면 물을 날랐다.',
    );
  });

  it('유물을 목적어로 받지 않는 조건은 어순을 바꾼다', () => {
    expect(renderMeaning({ artifact: 'cage', action: 'carry', target: 'fire_spirit', trigger: 'on_fire_dies' })).toBe(
      '광부들은 불이 죽으면 새장에 불의 혼을 담아 데리고 다녔다.',
    );
    expect(renderMeaning({ artifact: 'plate', action: 'reflect', target: 'light', trigger: 'on_sunlight' })).toBe(
      '광부들은 해가 비치면 청동판으로 빛을 비추었다.',
    );
    expect(renderMeaning({ artifact: 'bowl', action: 'filter', target: 'muddy_water', trigger: 'on_pour' })).toBe(
      '광부들은 수로 그릇에 부으면 흙탕물을 걸렀다.',
    );
  });

  it('근거 사전의 모든 조합: renderMeaning → parseSentence 1순위가 같은 의미·기능', () => {
    for (const f of FUNCTION_LIST) {
      for (const action of f.actions) {
        for (const target of f.targets) {
          for (const trigger of f.triggers) {
            const m: Meaning = { artifact: f.artifact, action, target, trigger };
            const r = parseSentence(renderMeaning(m), { chapterId: 'mine', defaultArtifact: f.artifact });
            expect(r.candidates[0]?.meaning, renderMeaning(m)).toEqual(m);
            expect(r.candidates[0]?.functionId).toBe(f.id);
          }
        }
      }
    }
  });

  it('모든 슬롯 조합 문장은 금지·미해석 없이 후보를 낸다', () => {
    const arts: ArtifactId[] = ['cage', 'plate', 'bowl', 'brick'];
    for (const artifact of arts)
      for (const action of Object.keys(ACTION_LABELS) as ActionSlot[])
        for (const target of Object.keys(TARGET_LABELS) as TargetSlot[])
          for (const trigger of Object.keys(TRIGGER_LABELS) as TriggerSlot[]) {
            const m: Meaning = { artifact, action, target, trigger };
            const s = renderMeaning(m);
            const r = parseSentence(s, { chapterId: 'mine', defaultArtifact: artifact });
            expect(r.forbidden, s).toEqual([]);
            expect(r.unknown, s).toBe(false);
            expect(r.candidates.length, s).toBeGreaterThan(0);
            const found = r.candidates.some((c) => JSON.stringify(c.meaning) === JSON.stringify(m));
            // 담아 + 나르다 문장은 정당한 '담다' 해석이 먼저 잡힐 수 있다
            expect(found || r.candidates[0]!.functionId !== null, s).toBe(true);
          }
  });
});

describe('josa', () => {
  it('받침 유무·ㄹ 받침', () => {
    expect(josa('새장', '을/를')).toBe('새장을');
    expect(josa('그릇', '을/를')).toBe('그릇을');
    expect(josa('어둠', '을/를')).toBe('어둠을');
    expect(josa('바다', '을/를')).toBe('바다를');
    expect(josa('청동판', '으로/로')).toBe('청동판으로');
    expect(josa('물', '으로/로')).toBe('물로');
    expect(josa('새', '으로/로')).toBe('새로');
    expect(josa('불의 혼', '은/는')).toBe('불의 혼은');
    expect(josa('새', '이/가')).toBe('새가');
    expect(josa('빛', '이/가')).toBe('빛이');
    expect(josa('어둠', '과/와')).toBe('어둠과');
    expect(josa('바다', '과/와')).toBe('바다와');
  });

  it('따옴표·괄호·숫자', () => {
    expect(josa('‘순간이동’', '은/는')).toBe('‘순간이동’은');
    expect(josa('‘만능’', '은/는')).toBe('‘만능’은');
    expect(josa('울리다(공명)', '을/를')).toBe('울리다(공명)을');
    expect(josa('3', '이/가')).toBe('3이');
    expect(josa('2', '이/가')).toBe('2가');
    expect(josa('7', '으로/로')).toBe('7로');
  });
});
