/**
 * 번들 누출 검사: 빌드 결과(dist/**\/*.js)에 서버 전용 문자열(사실표 문장·변형 키·변형 id)이 없어야 한다.
 * dist가 없으면 건너뛴다 (먼저 npm run build -w @de/client).
 *
 * 고정 목록 외에, 서버 콘텐츠 모듈을 (이 테스트 안에서만) 읽어 모든 사실 문장·변형 id·검토 메모를 추가로 확인한다.
 * 이 테스트는 Node에서만 돌고 번들에 들어가지 않는다.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const contentIndex = path.resolve(here, '..', '..', '..', 'packages', 'devils-edit', 'src', 'content', 'index.ts');

function jsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...jsFiles(p));
    else if (p.endsWith('.js') || p.endsWith('.mjs')) out.push(p);
  }
  return out;
}

const FIXED = ['trueText', 'falseText', 'variants', 'wd-v1', '민지는 정산할 마트 영수증을 직접 버렸다', 'answersSeq를 제외'];

interface ContentLike {
  CASES?: { facts?: { trueText?: string; falseText?: string }[]; variants?: { id?: string; note?: string }[] }[];
}

async function contentStrings(): Promise<string[]> {
  if (!existsSync(contentIndex)) return [];
  try {
    const mod = (await import(/* @vite-ignore */ pathToFileURL(contentIndex).href)) as ContentLike;
    const out: string[] = [];
    for (const c of mod.CASES ?? []) {
      for (const f of c.facts ?? []) {
        if (f.trueText) out.push(f.trueText.replace(/\.$/, ''));
        if (f.falseText) out.push(f.falseText.replace(/\.$/, ''));
      }
      for (const v of c.variants ?? []) {
        if (v.id) out.push(`"${v.id}"`, `'${v.id}'`);
        if (v.note && v.note.length >= 8) out.push(v.note);
      }
    }
    return out;
  } catch (e) {
    console.warn('[bundle-leak] 서버 콘텐츠를 읽지 못해 고정 목록만 검사합니다:', e instanceof Error ? e.message : e);
    return [];
  }
}

const hasDist = existsSync(dist) && jsFiles(dist).length > 0;

describe.skipIf(!hasDist)('클라이언트 번들 누출', () => {
  const files = hasDist ? jsFiles(dist) : [];
  const bodies = files.map((f) => ({ f: path.relative(dist, f), body: readFileSync(f, 'utf8') }));

  it('dist에 JS 묶음이 있다', () => {
    expect(bodies.length).toBeGreaterThan(0);
  });

  it('서버 전용 고정 문자열(사실표 문장·변형 키)이 없다', () => {
    const hits: string[] = [];
    for (const { f, body } of bodies) for (const s of FIXED) if (body.includes(s)) hits.push(`${f}: ${s}`);
    expect(hits).toEqual([]);
  });

  it('서버 콘텐츠의 모든 사실 문장·변형 id·검토 메모가 없다', async () => {
    const strings = await contentStrings();
    console.info(`[bundle-leak] 서버 콘텐츠 문자열 ${strings.length}개 × JS 묶음 ${bodies.length}개 검사`);
    const hits: string[] = [];
    for (const { f, body } of bodies) for (const s of strings) if (s && body.includes(s)) hits.push(`${f}: ${s}`);
    expect(hits).toEqual([]);
  });
});
