/**
 * 화면 표기 — 미래 화면도 과거 화면과 같이 논리 시계를 '시각 N' 으로 쓴다(영문 'tick' 금지, E2E-4). [담당: 클라이언트·UX]
 * 화면 글자를 만드는 소스(.tsx)에서 JSX 글자·템플릿 문자열에 'tick' 낱말이 보이면 실패한다.
 * (속성 이름 e.tick·createdTick 같은 식별자는 상관없다)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === 'dev') continue; // 개발 하네스는 화면이 아니다
      walk(p, out);
    } else if (p.endsWith('.tsx') || p.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe("화면 글자에 영문 'tick' 이 없다", () => {
  it('JSX 글자(>…tick…<)와 템플릿 문자열(`…tick …`) 검사', () => {
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      const lines = src.split('\n');
      lines.forEach((line, i) => {
        // 템플릿 문자열·따옴표 문자열 속 낱말 'tick ' 또는 JSX 글자 '>tick' / ' tick {'
        if (/`[^`]*\btick\s[^`]*`/.test(line) || /['"][^'"]*\btick\s[^'"]*['"]/.test(line) || />\s*[^<{]*\btick\b[^<]*</.test(line) || /\btick \{/.test(line)) {
          offenders.push(`${relative(SRC, f)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
