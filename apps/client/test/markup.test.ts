/**
 * 화면 표기·표식 소스 검사 (4차). [담당: 클라이언트·UX]
 *  1) FAV-1: index.html·dev-*.html <head> 에 data: SVG 아이콘 링크 — /favicon.ico 를 요청하지 않게(외부 파일 없음).
 *  2) 로비 게임 소개: '쓰임을 모르는 물건'(SA-R10 — 과거는 물건의 실명을 알고 쓰임만 모른다).
 *  3) E2E 요청 testid(동작 변화 없음): 미래 작성·심사·제출·다음 장, 면 바로 가기, 도록에서 돌아가기.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const file = (rel: string) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8');
const src = (rel: string) => file(`src/${rel}`);

describe('FAV-1 — 아이콘 링크', () => {
  it.each(['index.html', 'dev-past.html', 'dev-future.html'])('%s: <head> 안에 data:image/svg+xml 아이콘', (name) => {
    const html = file(name);
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    const m = head.match(/<link rel="icon" type="image\/svg\+xml" href="(data:image\/svg\+xml,[^"]+)"\s*\/>/);
    expect(m).not.toBeNull();
    const href = m![1]!;
    // '#'은 %23 으로(데이터 URL 조각으로 잘리지 않게), 꺾쇠도 이스케이프. 외부 주소 없음(SVG 이름공간 URI 는 가져오지 않는다)
    expect(href).not.toMatch(/[#<>"]/);
    expect(href.replace("xmlns='http://www.w3.org/2000/svg'", '')).not.toMatch(/https?:|javascript:|\/\//i);
    const svg = decodeURIComponent(href.slice('data:image/svg+xml,'.length));
    expect(svg.startsWith("<svg xmlns='http://www.w3.org/2000/svg'")).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).not.toMatch(/<script|href=|xlink/i);
  });
});

describe('로비 게임 소개 (SA-R10)', () => {
  it("'이름 모를 물건'이 아니라 '쓰임을 모르는 물건'", () => {
    const lobby = src('screens/Lobby.tsx');
    expect(lobby).toContain('<b>과거의 광부</b>는 갱도에서 쓰임을 모르는 물건에 흔적을 남기고');
    expect(lobby).not.toContain('이름 모를 물건에 흔적을 남기고');
  });
});

describe('E2E 요청 testid (동작 변화 없음)', () => {
  const composer = src('screens/future/PaperComposer.tsx');
  const list = src('screens/future/PaperList.tsx');
  const review = src('screens/future/ReviewPanel.tsx');
  const records = src('screens/future/RecordPanels.tsx');
  const viewer = src('screens/future/ArtifactViewer.tsx');
  const catalog = src('screens/CatalogScreen.tsx');

  it('원문 입력 future-raw · 전시 제목 입력 future-title', () => {
    expect(composer).toMatch(/id="fx-raw"[\s\S]{0,40}data-testid="future-raw"/);
    expect(composer).toMatch(/id="fx-title"[\s\S]{0,40}data-testid="future-title"/);
  });
  it("'저장하고 심사 받기' future-save-review", () => {
    expect(composer).toMatch(/data-testid="future-save-review"[\s\S]{0,200}저장하고 심사 받기/);
  });
  it("'제출 — 과거에게 기능 부여' future-submit (+ data-paper-id)", () => {
    expect(list).toMatch(/data-testid="future-submit"[\s\S]{0,120}data-paper-id=\{p\.id\}[\s\S]{0,200}제출 — 과거에게 기능 부여/);
  });
  it("관문 단계 '다음 장으로 ▶' future-advance", () => {
    expect(records).toMatch(/data-testid="future-advance"[\s\S]{0,200}다음 장으로 ▶/);
  });
  it('심사 결과 머리 future-verdict (data-verdict 로 승인·기각)', () => {
    expect(review).toMatch(/class=\{`fx-verdict \$\{approved \? 'v-ok' : 'v-no'\}`\} data-testid="future-verdict" data-verdict=\{r\.verdict\}/);
  });
  it('면 바로 가기 future-face-<면 id>', () => {
    expect(viewer).toMatch(/data-testid=\{`future-face-\$\{f\.id\}`\}/);
  });
  it("도록 '◀ 게임 화면으로' catalog-back", () => {
    expect(catalog).toMatch(/data-testid="catalog-back"[\s\S]{0,40}◀ 게임 화면으로/);
  });
});
