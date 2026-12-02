/**
 * 8차 WebKit 제품 결함 회귀 (소스 검사). [담당: 클라이언트·UX]
 * 테스트 환경에 브라우저·DOM 이 없어 실제 동작은 Playwright WebKit(E2E S4·탐침)으로 확인한다. 여기서는 고친 구조가 그대로인지 지킨다.
 *
 * W8-S4-IPADL-FACE-TAP — iPad 가로(WebKit 26.6) 면 버튼 '출토 맥락' 한 번 탭이 면을 바꾸지 못했다.
 *   탭 직후 호환 마우스 사건(mouseout)으로 돋보기 렌즈(<g class="lens">)가 빠지거나 옮겨지면, 브라우저의 스크롤 앵커링이 무대 SVG 안의
 *   요소를 앵커로 잡고 있어 scrollY 를 693 → 497 로 옮겼고, 이어진 mousedown·click 이 유물 그림에 떨어졌다.
 *   렌즈는 배치(레이아웃)를 바꾸지 않는 장식이므로 무대(.fx-stage)와 그 자손을 앵커 후보에서 뺀다(overflow-anchor: none).
 *   문서 전체의 앵커링은 끄지 않는다 — 회전·다른 갱신 때의 스크롤 보정은 그대로 둔다.
 *
 * W8-S4-RO-LOOP — 회전·뷰포트 변경 때 'ResizeObserver loop completed with undelivered notifications.' 오류(WebKit 은 pageerror,
 *   Chromium 도 window error 사건). 과거 지도 useMeasure 가 지도 래퍼(.pm)를 관찰했는데, 잰 폭으로 다시 그린 SVG 높이가
 *   같은 프레임에 그 래퍼의 높이를 바꿔 관찰 대상이 다시 바뀌었다. 폭만 따르는 높이 0 측정 띠(.pm-measure)를 관찰해
 *   지도 크기 변화가 관찰 대상에 되먹임되지 않게 한다. 측정은 예전처럼 같은 프레임에 한다(keepFocus revealSoon 의 두 프레임 기다림과 맞물림).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../src/${rel}`, import.meta.url)), 'utf8');

/** CSS 에서 정확히 `선택자 {` 로 시작하는 블록들의 본문(여러 개면 모두) */
function blocksOf(css: string, selector: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'g');
  for (const m of css.matchAll(re)) out.push(m[2]!);
  return out;
}

/** 블록 본문의 `속성: 값` 선언들(주석은 뺀다) */
function decls(body: string): Record<string, string> {
  const d: Record<string, string> = {};
  for (const part of body.replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    d[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return d;
}

describe('W8-S4-IPADL-FACE-TAP — 무대(돋보기 렌즈)는 스크롤 앵커 후보가 아니다', () => {
  it('future.css 의 .fx-stage 블록에 overflow-anchor: none', () => {
    const blocks = blocksOf(read('styles/future.css'), '.fx-stage');
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.some((b) => decls(b)['overflow-anchor'] === 'none')).toBe(true);
  });

  it('문서 전체의 스크롤 앵커링은 끄지 않는다(html·body·* 에 overflow-anchor 없음)', () => {
    for (const f of ['base.css', 'future.css', 'past.css', 'lobby.css', 'catalog.css', 'tutorial.css']) {
      const css = read(`styles/${f}`);
      for (const sel of ['html', 'body', '*', ':root']) {
        for (const b of blocksOf(css, sel)) expect(decls(b)['overflow-anchor'], `${f} ${sel}`).toBeUndefined();
      }
    }
  });

  it('렌즈를 그리는 ArtifactStage 는 .fx-stage 안에 있다(앵커 제외 범위 안)', () => {
    const src = read('screens/future/ArtifactViewer.tsx');
    const open = src.indexOf('class="fx-stage"');
    const stage = src.indexOf('<ArtifactStage', open);
    const close = src.indexOf('</div>', open);
    expect(open).toBeGreaterThan(0);
    expect(stage).toBeGreaterThan(open);
    expect(stage).toBeLessThan(close);
    // 렌즈는 ArtifactStage 의 SVG 안에서만 그린다
    expect(read('screens/future/ArtifactArt.tsx')).toMatch(/<g class="lens" pointer-events="none">/);
  });
});

describe('W8-S4-RO-LOOP — 지도 폭 측정이 지도 크기 변화에 되먹임되지 않는다', () => {
  const src = read('screens/past/PastMap.tsx');

  it('ResizeObserver 가 관찰하는 것은 높이 0 측정 띠(.pm-measure)이고, SVG 를 담은 .pm 래퍼가 아니다', () => {
    // 측정 ref 는 자식이 없는 측정 띠에만 붙는다
    expect(src).toMatch(/<div class="pm-measure" ref=\{measureRef\} aria-hidden="true" \/>/);
    expect(src).toMatch(/<div class="pm">/);
    expect(src).not.toMatch(/<div class="pm" ref=/);
    expect(src).toMatch(/useMeasure<HTMLDivElement>\(\)/);
    // 관찰은 한 곳, 측정 ref 의 요소
    expect(src.match(/new ResizeObserver\(/g)?.length).toBe(1);
    expect(src).toMatch(/ro\.observe\(el\)/);
  });

  it('측정 띠가 지도 SVG 보다 먼저 있다(같은 .pm 안, 폭이 같다)', () => {
    const pm = src.indexOf('<div class="pm">');
    const measure = src.indexOf('<div class="pm-measure"');
    const svg = src.indexOf('<svg', pm);
    expect(pm).toBeGreaterThan(0);
    expect(measure).toBeGreaterThan(pm);
    expect(measure).toBeLessThan(svg);
  });

  it('past.css 의 .pm-measure 는 높이 0(지도·범례 크기와 무관하게 폭만 따른다)', () => {
    const blocks = blocksOf(read('styles/past.css'), '.pm-measure');
    expect(blocks.length).toBe(1);
    const d = decls(blocks[0]!);
    expect(d.height).toBe('0');
    expect(d.display ?? 'block').toBe('block');
  });

  it('측정은 같은 프레임에 한다(requestAnimationFrame 로 미루지 않음 — keepFocus 두 프레임 뒤 판단과 맞물림)', () => {
    const fn = src.slice(src.indexOf('function useMeasure'), src.indexOf('function nodeClass'));
    expect(fn).not.toMatch(/requestAnimationFrame/);
    expect(fn).toMatch(/new ResizeObserver\(measure\)/);
  });
});
