/**
 * 도록 직렬화 — 순수 함수(DOM·시계 없음). [담당: 미래·도록 UI 작업자]
 *  - catalogToHtml : 스타일까지 들어 있는 자체 완결 HTML. 모든 문구는 이스케이프한 텍스트.
 *  - catalogToJson : 도록 원자료 JSON.
 *  - catalogFileName: cage-catalog-{roomCode}.html / .json
 * 저장 시각(savedAt)은 호출하는 쪽이 문자열로 넘긴다(테스트 가능하도록).
 */
import { CHAPTERS, type CatalogEntry, type CatalogView, type EvidenceKind } from '@cage/game';

export const CATALOG_FORMAT = 'cage-scholars.catalog';
export const CATALOG_SCHEMA = 1;
export const CATALOG_MOTTO = '학계에서는 이것을 새장으로 본다';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

/** HTML 텍스트·속성 이스케이프 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"'`]/g, (c) => ESC[c] ?? c);
}

export interface CatalogExportMeta {
  roomCode: string | null;
  /** 사람이 읽는 저장 시각(없으면 표시하지 않음) */
  savedAt?: string;
}

/** 파일 이름에 쓸 수 있는 방 코드 */
export function safeRoomCode(roomCode: string | null | undefined): string {
  const s = String(roomCode ?? '')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 24);
  return s || 'local';
}

export function catalogFileName(roomCode: string | null | undefined, ext: 'html' | 'json'): string {
  return `cage-catalog-${safeRoomCode(roomCode)}.${ext}`;
}

export const KIND_TEXT: Record<EvidenceKind, { sym: string; text: string }> = {
  form: { sym: '▣', text: '형태' },
  material: { sym: '▤', text: '재질' },
  trace: { sym: '≋', text: '흔적' },
  context: { sym: '⌖', text: '맥락' },
};

export function catalogChapterTitle(id: string): string {
  return (CHAPTERS as Record<string, { title: string } | undefined>)[id]?.title ?? id;
}

export function orthodoxText(e: Pick<CatalogEntry, 'orthodox'>): { sym: string; text: string } {
  return e.orthodox ? { sym: '★', text: '정설' } : { sym: '■', text: '확정 학설' };
}

export function coverSubtitle(c: Pick<CatalogView, 'practice' | 'entries'>): string {
  return c.practice ? `연습 지층 — 고착된 학설 ${c.entries.length}편` : `고착된 학설 ${c.entries.length}편`;
}

/** JSON 저장본 */
export function catalogToJson(catalog: CatalogView, meta: CatalogExportMeta): string {
  const doc: Record<string, unknown> = {
    format: CATALOG_FORMAT,
    schema: CATALOG_SCHEMA,
    roomCode: meta.roomCode ?? null,
    catalog,
  };
  if (meta.savedAt) doc.savedAt = meta.savedAt;
  return JSON.stringify(doc, null, 2);
}

/** 내보내기 HTML 에 넣는 스타일(외부 글꼴·스크립트 없음) */
export const EXPORT_CSS = `
:root{--ink:#1d1a16;--muted:#5d564c;--paper:#f7f3ea;--line:#cfc6b6;--accent:#2c5d8f;
--serif:'Noto Serif KR','Nanum Myeongjo','AppleMyungjo',serif;
--sans:'Pretendard','Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',system-ui,sans-serif;
--hand:'Nanum Pen Script','Nanum Brush Script','Gaegu','Gamja Flower','Single Day','Segoe Print','Comic Sans MS',cursive;}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:#e9e4da;color:var(--ink);font-family:var(--sans);line-height:1.6;overflow-wrap:anywhere;word-break:keep-all}
.cat-book{max-width:820px;margin:0 auto;padding:16px}
.cat-page{background:var(--paper);border:1px solid var(--line);border-radius:6px;padding:28px 24px;margin:0 0 18px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
.cat-cover{text-align:center;padding:48px 24px}
.cat-kicker{margin:0;color:var(--muted);font-size:.9rem;letter-spacing:.08em}
.cat-title{font-family:var(--serif);font-size:1.9rem;margin:.3em 0}
.cat-sub{margin:.2em 0;color:var(--muted)}
.cat-motto{font-family:var(--serif);font-style:italic;margin-top:1.4em}
.cat-plate{margin:0;color:var(--muted);font-size:.85rem;letter-spacing:.06em}
.cat-entry-title{font-family:var(--serif);font-size:1.5rem;margin:.2em 0 .1em}
.cat-artifact{margin:0;color:var(--muted)}
.cat-fn{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.cat-tag{display:inline-flex;gap:4px;align-items:center;border:1px solid currentColor;border-radius:999px;padding:1px 10px;font-size:.88rem;font-weight:600}
.cat-tag.is-orthodox{color:#1d6b3e}
.cat-sentence{font-family:var(--serif);font-size:1.15rem;border-left:4px solid var(--accent);margin:12px 0;padding:6px 14px;background:rgba(44,93,143,.06)}
.cat-anecdote{border:1px dashed var(--line);padding:8px 12px;border-radius:6px}
.cat-h{font-size:.95rem;margin:16px 0 4px}
.cat-list{margin:0;padding-left:1.3em}
.cat-list li{margin:2px 0}
.cat-diary{font-family:var(--hand);font-size:1.45rem;line-height:1.3;margin:18px 0 0;padding:10px 14px 12px;background:#fffdf6;border:1px solid var(--line);border-left:4px dotted #b89a6a;border-radius:4px}
.cat-diary-k{display:block;font-family:var(--sans);font-size:.8rem;color:var(--muted)}
.cat-route li{margin:6px 0}
.cat-closing{font-family:var(--serif);font-size:1.2rem;text-align:center;margin:24px 0}
.cat-foot{color:var(--muted);font-size:.82rem;text-align:center}
@media print{body{background:#fff;color:#000}.cat-book{max-width:none;padding:0}
.cat-page{border:0;box-shadow:none;border-radius:0;background:#fff;color:#000;break-after:page;page-break-after:always;margin:0}
.cat-page:last-child{break-after:auto;page-break-after:auto}
.cat-sentence{background:none}.cat-diary{background:none;border-bottom:1px solid #999}}
`;

function li(items: string[]): string {
  return items.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
}

function entryHtml(e: CatalogEntry, n: number): string {
  const o = orthodoxText(e);
  const parts: string[] = [];
  parts.push(`<section class="cat-page cat-entry" aria-label="${escapeHtml(`도판 ${n}`)}">`);
  parts.push(`<p class="cat-plate">${escapeHtml(`도판 ${n} · ${catalogChapterTitle(e.chapterId)}`)}</p>`);
  parts.push(`<h2 class="cat-entry-title">${escapeHtml(e.title)}</h2>`);
  parts.push(`<p class="cat-artifact">${escapeHtml(e.artifactName)}</p>`);
  parts.push(
    `<p class="cat-fn"><span class="cat-tag"><span aria-hidden="true">${escapeHtml(e.icon)}</span> ${escapeHtml(e.functionName)}</span>` +
      `<span class="cat-tag${e.orthodox ? ' is-orthodox' : ''}"><span aria-hidden="true">${escapeHtml(o.sym)}</span> ${escapeHtml(o.text)}</span></p>`,
  );
  parts.push(`<blockquote class="cat-sentence">${escapeHtml(e.sentence)}</blockquote>`);
  if (e.anecdote) parts.push(`<p class="cat-anecdote">${escapeHtml(`★ 일화 — ${e.anecdote}`)}</p>`);
  if (e.evidence.length > 0) {
    parts.push(`<h3 class="cat-h">고정된 증거</h3><ul class="cat-list">`);
    for (const ev of e.evidence) {
      const k = KIND_TEXT[ev.kind] ?? { sym: '·', text: String(ev.kind) };
      parts.push(`<li><span aria-hidden="true">${escapeHtml(k.sym)}</span> ${escapeHtml(`${k.text} · ${ev.label}`)}</li>`);
    }
    parts.push(`</ul>`);
  }
  if (e.facilities.length > 0) parts.push(`<h3 class="cat-h">사용 시설</h3><ul class="cat-list">${li(e.facilities)}</ul>`);
  if (e.events.length > 0) parts.push(`<h3 class="cat-h">그날의 사건</h3><ol class="cat-list">${li(e.events)}</ol>`);
  parts.push(`<p class="cat-diary"><span class="cat-diary-k">아이의 일기</span>${escapeHtml(e.diary)}</p>`);
  parts.push(`</section>`);
  return parts.join('');
}

/** 자체 완결 HTML 문서 */
export function catalogToHtml(catalog: CatalogView, meta: CatalogExportMeta): string {
  const room = meta.roomCode ? `방 ${meta.roomCode}` : '로컬 저장';
  const body: string[] = [];
  body.push(`<section class="cat-page cat-cover">`);
  body.push(`<p class="cat-kicker">${escapeHtml(CATALOG_MOTTO)}</p>`);
  body.push(`<h1 class="cat-title">${escapeHtml(catalog.title)}</h1>`);
  body.push(`<p class="cat-sub">${escapeHtml(coverSubtitle(catalog))}</p>`);
  body.push(`<p class="cat-sub">${escapeHtml(room)}${meta.savedAt ? escapeHtml(` · 저장 ${meta.savedAt}`) : ''}</p>`);
  body.push(`</section>`);
  catalog.entries.forEach((e, i) => body.push(entryHtml(e, i + 1)));
  if (catalog.rituals.length > 0) {
    body.push(`<section class="cat-page cat-rituals"><h2 class="cat-entry-title">기각되어 남은 제의용 도구</h2>`);
    body.push(`<p class="cat-sub">심사를 통과하지 못한 학설들 — 제의용 도구, 재검토 대기.</p><ul class="cat-list">`);
    for (const r of catalog.rituals) {
      body.push(`<li><strong>${escapeHtml(r.title)}</strong> <span>${escapeHtml(`(${catalogChapterTitle(r.chapterId)})`)}</span><br>${escapeHtml(r.text)}</li>`);
    }
    body.push(`</ul></section>`);
  }
  body.push(`<section class="cat-page cat-last"><h2 class="cat-entry-title">마지막 면 — 실제로 쓴 경로와 유물</h2><ol class="cat-list cat-route">`);
  for (const r of catalog.route) {
    const fac = r.facilities.length > 0 ? ` — 시설: ${r.facilities.join(' · ')}` : '';
    body.push(`<li>${escapeHtml(`${catalogChapterTitle(r.chapterId)} · ${r.functionName} · ${r.artifactName}${fac}`)}</li>`);
  }
  body.push(`</ol><p class="cat-closing">${escapeHtml(catalog.closing)}</p>`);
  body.push(`<p class="cat-foot">${escapeHtml(`《${CATALOG_MOTTO}》 도록 — ${room}`)}</p></section>`);

  return [
    '<!doctype html>',
    '<html lang="ko">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(`${catalog.title} — ${room}`)}</title>`,
    `<style>${EXPORT_CSS}</style>`,
    '</head>',
    '<body>',
    `<main class="cat-book">${body.join('\n')}</main>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
