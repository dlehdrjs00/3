/**
 * [담당: 미래·도록 UI 작업자] 도록 — 결말. 표지 → 장별 전시면 → 제의용 도구 → 마지막 면(경로) → 맺음말.
 * 인쇄(print CSS: 면마다 쪽 나눔, 흰 바탕 검정 글자, 버튼 숨김)와 로컬 저장(HTML·JSON 다운로드)을 제공한다.
 * 모든 문구는 텍스트 노드로 그린다(innerHTML 없음).
 */
import { useState } from 'preact/hooks';
import type { CatalogEntry } from '@cage/game';
import type { CatalogScreenProps } from '../ui/types.ts';
import { LiveRegion } from '../ui/common.tsx';
import { Btn } from './future/Btn.tsx';
import {
  CATALOG_MOTTO,
  KIND_TEXT,
  catalogChapterTitle,
  catalogFileName,
  catalogToHtml,
  catalogToJson,
  coverSubtitle,
  orthodoxText,
} from './catalog/serialize.ts';
import { downloadText, savedAtText } from './catalog/download.ts';

function EntryPage(props: { e: CatalogEntry; n: number }) {
  const e = props.e;
  const o = orthodoxText(e);
  return (
    <section class="cat-page cat-entry" aria-labelledby={`cat-entry-${props.n}`}>
      <p class="cat-plate">
        도판 {props.n} · {catalogChapterTitle(e.chapterId)}
      </p>
      <h2 class="cat-entry-title" id={`cat-entry-${props.n}`}>
        {e.title}
      </h2>
      <p class="cat-artifact">{e.artifactName}</p>
      <p class="cat-fn">
        <span class="cat-tag">
          <span aria-hidden="true">{e.icon}</span> {e.functionName}
        </span>
        <span class={`cat-tag${e.orthodox ? ' is-orthodox' : ''}`}>
          <span aria-hidden="true">{o.sym}</span> {o.text}
        </span>
      </p>
      <blockquote class="cat-sentence">{e.sentence}</blockquote>
      {e.anecdote ? <p class="cat-anecdote">★ 일화 — {e.anecdote}</p> : null}
      <div class="cat-cols">
        {e.evidence.length > 0 ? (
          <div>
            <h3 class="cat-h">고정된 증거</h3>
            <ul class="cat-list">
              {e.evidence.map((ev) => {
                const k = KIND_TEXT[ev.kind] ?? { sym: '·', text: String(ev.kind) };
                return (
                  <li key={ev.id}>
                    <span aria-hidden="true">{k.sym}</span> {k.text} · {ev.label}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <div>
          {e.facilities.length > 0 ? (
            <>
              <h3 class="cat-h">사용 시설</h3>
              <ul class="cat-list">
                {e.facilities.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </>
          ) : null}
          {e.events.length > 0 ? (
            <>
              <h3 class="cat-h">그날의 사건</h3>
              <ol class="cat-list">
                {e.events.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </>
          ) : null}
        </div>
      </div>
      <p class="cat-diary">
        <span class="cat-diary-k">아이의 일기</span>
        {e.diary}
      </p>
    </section>
  );
}

export function CatalogScreen(props: CatalogScreenProps) {
  const c = props.catalog;
  const [msg, setMsg] = useState('');
  const room = props.roomCode ? `방 ${props.roomCode}` : '로컬';

  const saveHtml = () => {
    const ok = downloadText(catalogFileName(props.roomCode, 'html'), 'text/html', catalogToHtml(c, { roomCode: props.roomCode, savedAt: savedAtText() }));
    setMsg(ok ? `${catalogFileName(props.roomCode, 'html')} 파일로 저장했습니다.` : '이 브라우저에서는 파일로 저장할 수 없습니다.');
  };
  const saveJson = () => {
    const ok = downloadText(
      catalogFileName(props.roomCode, 'json'),
      'application/json',
      catalogToJson(c, { roomCode: props.roomCode, savedAt: savedAtText() }),
    );
    setMsg(ok ? `${catalogFileName(props.roomCode, 'json')} 파일로 저장했습니다.` : '이 브라우저에서는 파일로 저장할 수 없습니다.');
  };

  return (
    <main class="catalog" aria-labelledby="cat-title" data-testid="catalog">
      <LiveRegion text={msg} />
      <div class="cat-toolbar no-print" role="toolbar" aria-label="도록 도구">
        {props.onBack ? (
          <Btn variant="ghost" onClick={props.onBack} data-testid="catalog-back">
            ◀ 게임 화면으로
          </Btn>
        ) : null}
        <Btn onClick={() => window.print()} data-testid="catalog-print">
          ⎙ 인쇄
        </Btn>
        <Btn variant="ghost" onClick={saveHtml} data-testid="catalog-save-html">
          ⇩ HTML로 저장
        </Btn>
        <Btn variant="ghost" onClick={saveJson} data-testid="catalog-save-json">
          ⇩ JSON으로 저장
        </Btn>
        {msg ? <p class="cat-msg">{msg}</p> : null}
      </div>

      <div class="cat-book">
        <section class="cat-page cat-cover" aria-labelledby="cat-title">
          <p class="cat-kicker">{CATALOG_MOTTO}</p>
          <h1 class="cat-title" id="cat-title" tabIndex={-1}>
            {c.title}
          </h1>
          <p class="cat-sub">{coverSubtitle(c)}</p>
          {c.practice ? <p class="cat-badge">✎ 연습 도록 — 1인 연습으로 만든 기록</p> : null}
          <p class="cat-sub">{room}</p>
          {c.entries.length > 0 ? (
            <ol class="cat-toc" aria-label="차례">
              {c.entries.map((e, i) => (
                <li key={e.gateId}>
                  <span aria-hidden="true">{e.icon}</span> {catalogChapterTitle(e.chapterId)} — {e.title}
                </li>
              ))}
            </ol>
          ) : (
            <p class="cat-sub">고착된 지층이 없습니다.</p>
          )}
        </section>

        {c.entries.map((e, i) => (
          <EntryPage key={e.gateId} e={e} n={i + 1} />
        ))}

        {c.rituals.length > 0 ? (
          <section class="cat-page cat-rituals" aria-labelledby="cat-rituals-title">
            <h2 class="cat-entry-title" id="cat-rituals-title">
              기각되어 남은 제의용 도구
            </h2>
            <p class="cat-sub">심사를 통과하지 못한 학설들 — 제의용 도구, 재검토 대기.</p>
            <ul class="cat-list cat-ritual-list">
              {c.rituals.map((r, i) => (
                <li key={i}>
                  <strong>
                    <span aria-hidden="true">✕ </span>
                    {r.title}
                  </strong>{' '}
                  <span class="cat-muted">({catalogChapterTitle(r.chapterId)})</span>
                  <br />
                  {r.text}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section class="cat-page cat-last" aria-labelledby="cat-last-title">
          <h2 class="cat-entry-title" id="cat-last-title">
            마지막 면 — 실제로 쓴 경로와 유물
          </h2>
          <ol class="cat-list cat-route">
            {c.route.map((r, i) => (
              <li key={i}>
                <strong>{catalogChapterTitle(r.chapterId)}</strong> · {r.functionName} · {r.artifactName}
                {r.facilities.length > 0 ? <span class="cat-muted"> — 시설: {r.facilities.join(' · ')}</span> : null}
              </li>
            ))}
          </ol>
          <p class="cat-closing">{c.closing}</p>
          <p class="cat-foot">
            《{CATALOG_MOTTO}》 도록 — {room}
          </p>
        </section>
      </div>
    </main>
  );
}
