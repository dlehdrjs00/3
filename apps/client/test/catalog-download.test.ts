/**
 * 도록 저장 안내 문구 (8차). [담당: 미래·도록 UI 작업자]
 * downloadText(apps/client/src/screens/catalog/download.ts)는 숨은 앵커를 클릭해 다운로드를 '요청'만 하고,
 * 파일이 실제로 생겼는지는 확인하지 않는다. 그래서 성공 쪽 안내는 '저장했습니다'가 아니라
 * '다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.' 여야 한다(파일 이름 없음).
 *  1) 순수 함수 downloadResultText: 성공·실패 문구가 지시 그대로인지.
 *  2) downloadText 의 true 는 '파일 생성'이 아니라 '예외 없음'뿐이라는 것(가짜 document 로 확인).
 *  3) 소스 검사: 도록 화면이 downloadResultText 로만 안내하고, downloadText 를 쓰는 파일에 '저장했습니다'류 완료 문구가 없는지.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DOWNLOAD_FAILED_TEXT,
  DOWNLOAD_REQUESTED_TEXT,
  downloadResultText,
  downloadText,
} from '../src/screens/catalog/download.ts';

const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));
const src = (rel: string) => readFileSync(join(SRC_DIR, rel), 'utf8');

/** apps/client/src 아래 .ts/.tsx 전부 (상대 경로 → 내용) */
function allSources(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(name)) out.set(p.slice(SRC_DIR.length), readFileSync(p, 'utf8'));
    }
  };
  walk(SRC_DIR);
  return out;
}

/** 파일 저장 '완료'를 말하는 표현 — 다운로드 요청만 한 곳에서는 쓰지 않는다 */
const SAVED_CLAIM = /저장했|저장하였|저장되었|저장됐|저장 완료|저장을 완료/;

describe('도록 저장 안내 — downloadResultText', () => {
  it('성공(예외 없음) → 지시 문구 그대로', () => {
    expect(DOWNLOAD_REQUESTED_TEXT).toBe('다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.');
    expect(downloadResultText(true)).toBe('다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.');
  });

  it('성공 문구에 저장 완료 표현·파일 이름이 없다', () => {
    const t = downloadResultText(true);
    expect(t).not.toMatch(SAVED_CLAIM);
    expect(t).not.toMatch(/\.html|\.json|cage-catalog|도록-/i);
  });

  it('실패(예외) → 기존 실패 문구 그대로', () => {
    expect(DOWNLOAD_FAILED_TEXT).toBe('이 브라우저에서는 파일로 저장할 수 없습니다.');
    expect(downloadResultText(false)).toBe('이 브라우저에서는 파일로 저장할 수 없습니다.');
  });
});

describe('downloadText 의 true 는 파일 생성 확인이 아니다', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('document 가 없으면(예외) false → 실패 문구', () => {
    // vitest 환경은 node — document 없음
    expect(typeof (globalThis as { document?: unknown }).document).toBe('undefined');
    const ok = downloadText('x.html', 'text/html', '<html></html>');
    expect(ok).toBe(false);
    expect(downloadResultText(ok)).toBe(DOWNLOAD_FAILED_TEXT);
  });

  it('앵커 클릭이 아무 파일도 만들지 않아도 true → 안내는 "요청"까지만', () => {
    const clicks: { href: string; download: string }[] = [];
    const anchor = {
      href: '',
      download: '',
      rel: '',
      style: { display: '' },
      click() {
        clicks.push({ href: this.href, download: this.download }); // 파일을 만들지 않는 클릭
      },
      remove() {},
    };
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        expect(tag).toBe('a');
        return anchor;
      },
      body: { appendChild: () => {} },
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const ok = downloadText('cage-catalog.json', 'application/json', '{}');
      expect(ok).toBe(true);
      expect(clicks).toEqual([{ href: 'blob:fake', download: 'cage-catalog.json' }]);
      expect(downloadResultText(ok)).toBe('다운로드를 요청했습니다. 브라우저의 다운로드 목록을 확인하세요.');
    } finally {
      vi.runAllTimers();
      vi.useRealTimers();
    }
  });
});

describe('소스 검사 — 다운로드 요청만 하는 곳에 저장 완료 문구 없음', () => {
  it('CatalogScreen: HTML·JSON 저장 모두 setMsg(downloadResultText(ok)) 로만 안내', () => {
    const s = src('screens/CatalogScreen.tsx');
    const setMsgs = s.match(/setMsg\([^;]*\);/g) ?? [];
    expect(setMsgs).toEqual(['setMsg(downloadResultText(ok));', 'setMsg(downloadResultText(ok));']);
    expect(s).toMatch(/const saveHtml = \(\) => \{[\s\S]*?downloadText\([\s\S]*?setMsg\(downloadResultText\(ok\)\);\s*\};/);
    expect(s).toMatch(/const saveJson = \(\) => \{[\s\S]*?downloadText\([\s\S]*?setMsg\(downloadResultText\(ok\)\);\s*\};/);
    // 화면에 보이는 안내 줄(.cat-msg)과 낭독 영역이 같은 msg 를 쓴다
    expect(s).toContain('<LiveRegion text={msg} />');
    expect(s).toContain('{msg ? <p class="cat-msg">{msg}</p> : null}');
  });

  it("downloadText 를 쓰거나 정의하는 파일에는 '저장했습니다'류 완료 문구가 없다", () => {
    const users = [...allSources()].filter(([, text]) => /\bdownloadText\b/.test(text));
    expect(users.map(([rel]) => rel.replace(/\\/g, '/')).sort()).toEqual(['screens/CatalogScreen.tsx', 'screens/catalog/download.ts']);
    for (const [rel, text] of users) {
      const hit = text.split('\n').filter((line) => SAVED_CLAIM.test(line) && !/^\s*(\*|\/\/|\/\*)/.test(line));
      expect(hit, rel).toEqual([]);
    }
  });

  it("클라이언트 소스 어디에도 옛 성공 문구 '파일로 저장했습니다' 가 없다", () => {
    for (const [rel, text] of allSources()) expect(text.includes('파일로 저장했'), rel).toBe(false);
  });

  it('E2E S2 의 기대 문구(SAVE_REQUESTED_MSG)가 앱 상수와 같다 — [F6-SAVE-HTML]·[F6-SAVE-JSON] 화면 안내 점검', () => {
    const s2 = readFileSync(fileURLToPath(new URL('../../../e2e/scenarios/s2-practice-catalog.mjs', import.meta.url)), 'utf8');
    expect(s2).toContain(`const SAVE_REQUESTED_MSG = '${DOWNLOAD_REQUESTED_TEXT}';`);
    expect(s2).toContain('.cat-msg');
    expect(s2).toMatch(/sc\.check\(`\[F6-SAVE-\$\{kind\}\] 화면 안내/);
  });
});
