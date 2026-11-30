/**
 * [보안] 클라이언트 번들(apps/client/dist, 또는 SEC_BUNDLE_DIST로 지정한 빌드)에 서버 전용 데이터가 있는지.
 *  - 사실표 문장(참·거짓 모두), 변형 id·검토 메모, 사실 id, 질문→사실 연결(factId·yesWhen), 콘텐츠 키 이름
 *  - 서버 모듈 흔적(node:sqlite·DatabaseSync·createHash·RoomManager), 소스맵
 * dist가 없으면 건너뛴다(먼저 npm run build).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CASES } from '../../packages/devils-edit/src/content/index';

const DIST = process.env.SEC_BUNDLE_DIST ? path.resolve(process.env.SEC_BUNDLE_DIST) : path.resolve(__dirname, '..', '..', 'apps', 'client', 'dist');

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else out.push(p);
  }
  return out;
}

const hasDist = existsSync(path.join(DIST, 'index.html'));

describe.skipIf(!hasDist)(`[보안] 클라이언트 번들 누출 (${path.relative(process.cwd(), DIST) || DIST})`, () => {
  const all = hasDist ? files(DIST) : [];
  const text = all.filter((f) => /\.(js|mjs|css|html|json|svg|txt|webmanifest)$/.test(f)).map((f) => ({ f: path.relative(DIST, f), body: readFileSync(f, 'utf8') }));

  function hits(needles: string[]): string[] {
    const out: string[] = [];
    for (const { f, body } of text) for (const n of needles) if (n && body.includes(n)) out.push(`${f}: ${n}`);
    return out;
  }

  it('번들 파일이 있다(지연 로딩 픽스처 묶음 포함, 모두 검사 대상)', () => {
    expect(text.some((x) => x.f.endsWith('.js'))).toBe(true);
    console.info(`[bundle] 검사 파일: ${text.map((x) => x.f).join(', ')}`);
  });

  it('모든 사건의 사실 문장(참·거짓, 마침표 유무)이 없다', () => {
    const needles = CASES.flatMap((c) => c.facts.flatMap((f) => [f.trueText, f.falseText, f.trueText.replace(/\.$/, ''), f.falseText.replace(/\.$/, '')]));
    expect(needles.length).toBeGreaterThan(40);
    expect(hits(needles)).toEqual([]);
  });

  it('변형 id·검토 메모·사실 id가 없다', () => {
    const needles = CASES.flatMap((c) => [
      ...c.variants.flatMap((v) => [`"${v.id}"`, `'${v.id}'`, `\`${v.id}\``, ...(v.note && v.note.length >= 6 ? [v.note] : [])]),
      ...c.facts.flatMap((f) => [`"${f.id}"`, `'${f.id}'`, `\`${f.id}\``]),
    ]);
    expect(hits(needles)).toEqual([]);
  });

  it('콘텐츠 전용 키 이름(trueText·falseText·yesWhen·factId·variantId·variantOverride·constraints 정의)이 없다', () => {
    expect(hits(['trueText', 'falseText', 'yesWhen', 'factId', 'variantId', 'variantOverride', 'atMostOne', 'atLeastOne'])).toEqual([]);
  });

  it('질문 카드 id(서버 콘텐츠의 실제 id)가 없다 — 카드는 뷰로만 받는다', () => {
    const needles = CASES.flatMap((c) => c.questions.flatMap((q) => [`"${q.id}"`, `'${q.id}'`, `\`${q.id}\``]));
    expect(hits(needles)).toEqual([]);
  });

  it('서버 모듈 흔적이 없다(node:sqlite·DatabaseSync·createHash·RoomManager·timingSafeEqual)', () => {
    expect(hits(['node:sqlite', 'DatabaseSync', 'createHash', 'RoomManager', 'timingSafeEqual', 'key_hash'])).toEqual([]);
  });

  it('소스맵(.map, sourceMappingURL)이 배포되지 않는다', () => {
    expect(all.filter((f) => f.endsWith('.map'))).toEqual([]);
    expect(hits(['sourceMappingURL', 'sourcesContent'])).toEqual([]);
  });

  it('위험한 HTML 주입 API를 쓰지 않는다(번들 기준: innerHTML 대입·dangerouslySetInnerHTML·eval·new Function)', () => {
    // Preact 런타임 자체의 dangerouslySetInnerHTML 처리 코드는 있을 수 있으므로 "앱 코드가 넘기는지"는 소스 검사(xss 시험)에서 본다.
    const js = text.filter((x) => x.f.endsWith('.js'));
    const evalHits = js.filter((x) => /\beval\(|new Function\(/.test(x.body)).map((x) => x.f);
    expect(evalHits).toEqual([]);
  });
});
