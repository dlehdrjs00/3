/**
 * 도록 직렬화(serialize.ts) 단위 테스트. [담당: 미래·도록 UI 작업자]
 * HTML 이스케이프 철저함, 필수 항목 포함, 자체 완결성(스크립트·외부 자원 없음), JSON 왕복, 파일 이름.
 * 그리고 미래 작성 도우미(draft.ts)의 payload 규칙과 실제 엔진 도록 한 벌로 끝까지 직렬화되는지.
 */
import { describe, expect, it } from 'vitest';
import type { CatalogView, FutureEvidenceView, PaperView } from '@cage/game';
import {
  CATALOG_FORMAT,
  CATALOG_SCHEMA,
  catalogFileName,
  catalogToHtml,
  catalogToJson,
  escapeHtml,
  safeRoomCode,
} from '../src/screens/catalog/serialize.ts';
import {
  buildDraftPayload,
  charCount,
  citablePrune,
  clip,
  draftFromPaper,
  emptyDraft,
  paperArtifacts,
  resolveMeaning,
  safeParse,
} from '../src/screens/future/draft.ts';
import { buildScenarios, futureViewOf } from '../src/dev/future/scenario.ts';

const EVIL = '<script>alert("x")</script>';

function sample(overrides: Partial<CatalogView> = {}): CatalogView {
  return {
    title: '도록 — 세 지층의 기록',
    practice: false,
    entries: [
      {
        chapterId: 'mine',
        gateId: 'gate.mine',
        artifactId: 'cage',
        artifactName: '빗장 있는 속 빈 새장',
        title: `어둠 <b>새장</b> & "따옴표" '홑' ${EVIL}`,
        sentence: `광부들은 이 새장에 어둠을 잡아두었다 <img src=x onerror=alert(1)>`,
        functionName: '어둠 담기',
        icon: '◐',
        orthodox: true,
        anecdote: '갈림길 바닥층에서 새장 세 점이 더 나왔다 <i>정말</i>',
        evidence: [
          { id: 'cage.latch.form', kind: 'form', key: 'cage.form.latched_hollow', label: '형태: 빗장 있는 속 빈 새장', artifactId: 'cage' },
          { id: 'tr.1', kind: 'trace', key: 'soot@inner', label: '안쪽 그을음 <u>결</u>', artifactId: 'cage' },
          { id: 'ctx.1', kind: 'context', key: 'ctx.mine.crossroads', label: '출토 맥락: 갈림길', artifactId: 'cage' },
        ],
        facilities: ['갈림길 바닥 표식', '발판 <관문>'],
        diary: '정오에 잠깐 밤이 왔다. `백틱`',
        events: ['새장을 열어 어둠을 담았다', '표식이 드러났다 (● 동그라미)'],
      },
      {
        chapterId: 'belfry',
        gateId: 'gate.belfry',
        artifactId: 'plate',
        artifactName: '고리 달린 청동판',
        title: '무명 유물 2',
        sentence: '광부들은 해가 비치면 청동판으로 빛을 비추었다.',
        functionName: '반사',
        icon: '◇',
        orthodox: false,
        anecdote: null,
        evidence: [],
        facilities: [],
        diary: '청동판이 해를 한 조각 잘라 틈에 넣었다.',
        events: [],
      },
    ],
    route: [
      { chapterId: 'mine', functionName: '어둠 담기', artifactName: '빗장 있는 속 빈 새장', facilities: ['갈림길 바닥 표식'] },
      { chapterId: 'belfry', functionName: '반사', artifactName: '고리 달린 청동판', facilities: ['창턱 햇빛', '관측 틈'] },
    ],
    rituals: [{ title: `만능 <열쇠> ${EVIL}`, text: '광부들은 모든 문을 열었다 & 끝', chapterId: 'belfry' }],
    closing: '저녁 무렵 청동판 빛이 먼 망루에 닿았다. 학계에서는 이것을 새장으로 본다.',
    ...overrides,
  };
}

describe('escapeHtml', () => {
  it('HTML 특수 문자를 모두 엔티티로 바꾼다', () => {
    expect(escapeHtml(`<a href="x" title='y'>&\`</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&#96;&lt;/a&gt;');
  });
  it('null·undefined·숫자도 문자열로', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(3)).toBe('3');
  });
  it('이미 이스케이프된 문자열도 다시 이스케이프(이중 해석 방지)', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });
});

describe('catalogToHtml', () => {
  const html = catalogToHtml(sample(), { roomCode: 'AB12C', savedAt: '2026-11-30 09:00' });

  it('자체 완결 문서: doctype·한국어·문자셋·인라인 스타일, 스크립트·외부 자원 없음', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="ko">');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toMatch(/<style>[\s\S]+<\/style>/);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link\b/i);
    expect(html).not.toMatch(/<[^>]*\ssrc=/i);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).toContain('@media print');
  });

  it('사용자 문구의 태그는 모두 이스케이프되어 텍스트로만 남는다', () => {
    expect(html).not.toContain('<b>새장</b>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<i>정말</i>');
    expect(html).not.toContain('<u>결</u>');
    expect(html).not.toContain('<관문>');
    expect(html).not.toContain('<열쇠>');
    expect(html).toContain('어둠 &lt;b&gt;새장&lt;/b&gt; &amp; &quot;따옴표&quot; &#39;홑&#39; &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&#96;백틱&#96;');
    // 문서 안의 태그는 우리가 만든 것뿐이다
    const tags = new Set([...html.matchAll(/<\/?([a-zA-Z0-9]+)/g)].map((m) => m[1]!.toLowerCase()));
    for (const t of tags) {
      expect(['html', 'head', 'meta', 'title', 'style', 'body', 'main', 'section', 'p', 'h1', 'h2', 'h3', 'span', 'blockquote', 'ul', 'ol', 'li', 'strong', 'br']).toContain(t);
    }
  });

  it('제목 태그(<title>)도 이스케이프한다', () => {
    const h = catalogToHtml(sample({ title: `</title>${EVIL}` }), { roomCode: null });
    expect(h).not.toContain(`</title>${EVIL}`);
    expect(h).toMatch(/<title>&lt;\/title&gt;&lt;script&gt;/);
  });

  it('표지·장별 전시면·제의용 도구·마지막 면·맺음말의 필수 항목을 모두 담는다', () => {
    expect(html).toContain('도록 — 세 지층의 기록');
    expect(html).toContain('학계에서는 이것을 새장으로 본다');
    expect(html).toContain('방 AB12C');
    expect(html).toContain('저장 2026-11-30 09:00');
    // 1번 면
    expect(html).toContain('도판 1 · 1장 · 갱도');
    expect(html).toContain('빗장 있는 속 빈 새장');
    expect(html).toContain('어둠 담기');
    expect(html).toContain('◐');
    expect(html).toContain('정설');
    expect(html).toContain('광부들은 이 새장에 어둠을 잡아두었다');
    expect(html).toContain('갈림길 바닥층에서 새장 세 점이 더 나왔다');
    expect(html).toContain('형태 · 형태: 빗장 있는 속 빈 새장');
    expect(html).toContain('흔적 · 안쪽 그을음');
    expect(html).toContain('맥락 · 출토 맥락: 갈림길');
    expect(html).toContain('갈림길 바닥 표식');
    expect(html).toContain('정오에 잠깐 밤이 왔다.');
    expect(html).toContain('아이의 일기');
    expect(html).toContain('표식이 드러났다 (● 동그라미)');
    // 2번 면: 정설 아님
    expect(html).toContain('도판 2 · 2장 · 종루');
    expect(html).toContain('확정 학설');
    expect(html).toContain('무명 유물 2');
    // 제의용 도구
    expect(html).toContain('기각되어 남은 제의용 도구');
    expect(html).toContain('만능 &lt;열쇠&gt;');
    expect(html).toContain('광부들은 모든 문을 열었다 &amp; 끝');
    // 마지막 면
    expect(html).toContain('마지막 면 — 실제로 쓴 경로와 유물');
    expect(html).toContain('2장 · 종루 · 반사 · 고리 달린 청동판 — 시설: 창턱 햇빛 · 관측 틈');
    expect(html).toContain('저녁 무렵 청동판 빛이 먼 망루에 닿았다. 학계에서는 이것을 새장으로 본다.');
    // 면마다 쪽 나눔
    expect((html.match(/class="cat-page/g) ?? []).length).toBe(1 + 2 + 1 + 1);
  });

  it('연습 도록 표시, 제의용 도구가 없으면 그 면을 만들지 않는다', () => {
    const h = catalogToHtml(sample({ practice: true, rituals: [] }), { roomCode: 'ZZ' });
    expect(h).toContain('연습 지층');
    expect(h).not.toContain('기각되어 남은 제의용 도구');
    expect(h).not.toContain('저장 ');
  });
});

describe('catalogToJson', () => {
  it('형식·스키마·방 코드·도록 원자료를 왕복한다', () => {
    const c = sample();
    const doc = JSON.parse(catalogToJson(c, { roomCode: 'AB12C', savedAt: '2026-11-30 09:00' }));
    expect(doc.format).toBe(CATALOG_FORMAT);
    expect(doc.schema).toBe(CATALOG_SCHEMA);
    expect(doc.roomCode).toBe('AB12C');
    expect(doc.savedAt).toBe('2026-11-30 09:00');
    expect(doc.catalog).toEqual(c);
  });
  it('방 코드가 없으면 null, 저장 시각이 없으면 키 없음', () => {
    const doc = JSON.parse(catalogToJson(sample(), { roomCode: null }));
    expect(doc.roomCode).toBeNull();
    expect('savedAt' in doc).toBe(false);
  });
});

describe('파일 이름', () => {
  it('cage-catalog-{roomCode}.html/.json', () => {
    expect(catalogFileName('AB12C', 'html')).toBe('cage-catalog-AB12C.html');
    expect(catalogFileName('AB12C', 'json')).toBe('cage-catalog-AB12C.json');
  });
  it('위험한 글자는 걸러 내고, 없으면 local', () => {
    expect(safeRoomCode('../a b/"c"')).toBe('abc');
    expect(catalogFileName(null, 'json')).toBe('cage-catalog-local.json');
    expect(catalogFileName('<>', 'html')).toBe('cage-catalog-local.html');
  });
});

describe('미래 작성 도우미(draft.ts)', () => {
  it('글자 수는 코드 포인트 기준, 자르기도 같은 기준', () => {
    expect(charCount('새장🕊')).toBe(3);
    expect(clip('가나다라', 2)).toBe('가나');
  });

  it('기준 문장은 후보 1개 → 저장 시 자동 채택(meaning null)', () => {
    const p = safeParse('광부들은 이 새장에 어둠을 잡아두었다', 'mine', 'cage');
    expect(p.ok).toBe(true);
    const d = { ...emptyDraft('cage'), rawText: '광부들은 이 새장에 어둠을 잡아두었다' };
    const r = resolveMeaning(d, p);
    expect(r.meaning).toBeNull();
    expect(r.preview).toBeTruthy();
  });

  it('타일 네 칸을 다 채워야 뜻이 확정된다', () => {
    const d = { ...emptyDraft('cage'), choice: { kind: 'tiles' as const }, tiles: { artifact: 'cage' as const, action: 'contain' as const } };
    expect(resolveMeaning(d, { ok: false }).meaning).toBeNull();
    const full = { ...d, tiles: { artifact: 'cage' as const, action: 'contain' as const, target: 'darkness' as const, trigger: 'on_open' as const } };
    const r = resolveMeaning(full, { ok: false });
    expect(r.source).toBe('tiles');
    expect(r.meaning).toEqual({ artifact: 'cage', action: 'contain', target: 'darkness', trigger: 'on_open' });
  });

  it('인용은 현재 있는 증거만, 중복 없이', () => {
    const ev = [
      { id: 'a', present: true },
      { id: 'b', present: false },
    ] as FutureEvidenceView[];
    expect(citablePrune(['a', 'b', 'a', 'zz'], ev)).toEqual(['a']);
  });

  it('실제 엔진 장면: 쓸 수 있는 유물은 이 장의 새 유물뿐, 시험 중인 논문은 paperId 없이(새 논문) 저장', () => {
    const sc = buildScenarios();
    const belfry = futureViewOf(sc.belfry!.state);
    expect(paperArtifacts(belfry.museum).map((a) => a.id)).toEqual(['plate']);
    const trial = futureViewOf(sc.trial!.state);
    const approved = trial.papers.find((p) => p.status === 'approved') as PaperView;
    const d = draftFromPaper(approved);
    expect(d.paperId).toBe(approved.id);
    const payload = buildDraftPayload(d, { ok: false }, trial.evidence, trial.papers)!;
    expect(payload.paperId).toBeUndefined();
    expect(payload.artifactId).toBe('cage');
  });
});

describe('실제 엔진 도록', () => {
  it('세 지층 끝까지 진행한 도록을 HTML·JSON 으로 직렬화한다', () => {
    const sc = buildScenarios();
    const cat = futureViewOf(sc.catalog!.state).catalog!;
    expect(cat.entries.length).toBe(3);
    const html = catalogToHtml(cat, { roomCode: 'FUT7K' });
    for (const e of cat.entries) {
      expect(html).toContain(escapeHtml(e.title));
      expect(html).toContain(escapeHtml(e.sentence));
      expect(html).toContain(escapeHtml(e.diary));
    }
    expect(html).toContain(escapeHtml(cat.closing));
    expect(html).not.toContain('<b>두 번</b>');
    expect(JSON.parse(catalogToJson(cat, { roomCode: 'FUT7K' })).catalog).toEqual(cat);
  });
});
