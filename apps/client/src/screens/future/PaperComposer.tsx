/**
 * 논문 작성 — 과거형 자유 문장 + 전시 제목 + 실시간 해석 후보 + 뜻 타일 조립 + 인용.
 * 자유 문장·제목은 상태를 바꾸지 않는다(전시용). 심사에는 뜻(타일/후보)과 인용 증거만 쓰인다.
 * [담당: 미래·도록 UI 작업자]
 */
import { useMemo } from 'preact/hooks';
import {
  FUNCTIONS,
  type ActionView,
  type ArtifactId,
  type ChapterId,
  type FutureArtifactView,
  type FutureEvidenceView,
  type Meaning,
  type PaperView,
  type ParseCandidate,
  type TileSet,
} from '@cage/game';
import { Badge, Panel } from '../../ui/common.tsx';
import { Btn } from './Btn.tsx';
import {
  RAW_MAX,
  TITLE_MAX,
  buildDraftPayload,
  charCount,
  chosenCandidate,
  clip,
  emptyDraft,
  isEditable,
  meaningEquals,
  resolveMeaning,
  safeParse,
  type DraftState,
  type SafeParse,
} from './draft.ts';
import { KIND_META, SLOT_LABELS, SLOT_ORDER, slotValueLabel } from './labels.ts';

export interface PaperComposerProps {
  chapterId: ChapterId;
  artifacts: FutureArtifactView[];
  evidence: FutureEvidenceView[];
  papers: PaperView[];
  tiles: TileSet;
  draftAction: ActionView | undefined;
  draft: DraftState;
  setDraft: (d: DraftState) => void;
  busy: string | null;
  onSave: (alsoReview: boolean) => void;
}

const PAPER_LIMIT = 12;

/** 장별 입력 예시(과거형) */
const PLACEHOLDER: Record<ChapterId, { raw: string; title: string }> = {
  mine: { raw: '예: 광부들은 이 새장에 어둠을 잡아두었다', title: '예: 어둠을 가두던 새장' },
  belfry: { raw: '예: 광부들은 이 판을 ○○할 때 썼다', title: '예: 종루의 청동판' },
  garden: { raw: '예: 광부들은 이 그릇으로 ○○했다', title: '예: 정원의 옹기 그릇' },
};

function CandidateBody(props: { c: ParseCandidate }) {
  const c = props.c;
  const f = c.functionId ? FUNCTIONS[c.functionId] : null;
  return (
    <span class="fx-cand-body">
      <span class="fx-cand-gloss">{c.gloss}</span>
      <span class="fx-cand-meta">
        {f ? (
          <Badge tone="good" symbol="✓">
            근거 사전 일치 · {f.icon} {f.name}
          </Badge>
        ) : (
          <Badge tone="warn" symbol="△">
            근거 사전에 없는 조합
          </Badge>
        )}
      </span>
      <span class="fx-cand-slots">
        {SLOT_ORDER.map((slot) => {
          const inferred = c.inferred.includes(slot);
          const hit = c.matched.find((m) => m.slot === slot);
          return (
            <span key={slot} class={`fx-slot${inferred ? ' is-inferred' : ''}`}>
              <span class="fx-slot-k">{SLOT_LABELS[slot]}</span> {slotValueLabel(slot, c.meaning[slot])}
              {inferred ? <span class="fx-slot-tag"> (추정)</span> : hit ? <span class="fx-slot-tag"> ‘{hit.text}’</span> : null}
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** 모르는 문구·금지 표현이 전시 제목으로 보존되는 흐름: 보존될 제목을 보여 주고 타일 확정으로 이끈다 */
function PreserveNote(props: { rawText: string; title: string; tilesOn: boolean; onUseTiles: () => void; forbidden: boolean }) {
  const kept = props.title.trim() || props.rawText.trim();
  return (
    <div class="fx-preserve" data-testid="future-preserve">
      <p>
        <b aria-hidden="true">▤ </b>전시 제목으로 보존: 「{kept.length > TITLE_MAX ? `${Array.from(kept).slice(0, TITLE_MAX).join('')}…` : kept}」
        {props.title.trim() ? null : <span class="fx-muted"> — 제목 칸이 비어 있어 이 문장이 그대로 제목이 됩니다.</span>}
      </p>
      <p class="fx-help">
        {props.forbidden ? '이 표현은 어떤 기능도 만들지 않습니다(게임 상태를 바꾸지 않음). ' : '사전이 이 문장의 뜻을 모릅니다. '}
        뜻은 타일(유물·작용·대상·발동 조건)로 확정해야 심사를 받을 수 있습니다.
      </p>
      {props.tilesOn ? (
        <p class="fx-help">
          <b aria-hidden="true">↓ </b>아래 ‘뜻 확정’의 타일 네 칸을 고르세요.
        </p>
      ) : (
        <Btn small onClick={props.onUseTiles} data-testid="future-use-tiles">
          타일로 뜻 확정하기 <span aria-hidden="true">↓</span>
        </Btn>
      )}
    </div>
  );
}

function ParsePanel(props: { parse: SafeParse | null; rawText: string; title: string; tilesOn: boolean; onUseTiles: () => void }) {
  const p = props.parse;
  if (!p) return <p class="fx-muted">문장을 쓰면 여기서 바로 해석 후보를 보여 줍니다.</p>;
  if (!p.ok) {
    return (
      <p class="fx-parse-note">
        <b aria-hidden="true">…</b> 사전 준비 중 — 지금은 타일로 뜻을 확정하세요. 문장은 전시용으로 보존됩니다.
      </p>
    );
  }
  const r = p.result;
  const preserved = r.forbidden.length > 0 || (r.unknown && r.candidates.length === 0);
  // 위 안내와 같은 말을 되풀이하는 사전 메모는 숨긴다
  const notes = r.notes.filter((n) => !(preserved && /전시 제목으로(만)? 보존|해석 후보를 내지/.test(n)) && !(r.candidates.length >= 2 && /둘 이상|하나를 고르/.test(n)));
  return (
    <div class="fx-parse-result">
      {r.forbidden.length > 0 ? (
        <div class="fx-forbidden" role="note">
          <p class="fx-forbidden-title">
            <b aria-hidden="true">✕</b> 금지된 표현 — 해석 후보를 내지 않습니다
          </p>
          <ul>
            {r.forbidden.map((f, i) => (
              <li key={i}>
                ‘{f.text}’ — {f.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.unknown && r.forbidden.length === 0 ? (
        <p class="fx-parse-note">
          <b aria-hidden="true">?</b> 사전에 없는 표현 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.
        </p>
      ) : null}
      {preserved ? (
        <PreserveNote rawText={props.rawText} title={props.title} tilesOn={props.tilesOn} onUseTiles={props.onUseTiles} forbidden={r.forbidden.length > 0} />
      ) : null}
      {r.candidates.length > 0 ? (
        <p class="fx-parse-count">
          <b aria-hidden="true">◇</b> 해석 후보 {r.candidates.length}개
          {r.candidates.length >= 2 ? ' — 두 가지로 읽힙니다. 아래 ‘뜻 확정’에서 작성자가 하나를 고르세요' : ''}
        </p>
      ) : null}
      {notes.length > 0 ? (
        <ul class="fx-parse-notes">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** 화면 낭독기용 한 줄 요약(입력마다 전체를 읽지 않도록) */
function parseSummary(p: SafeParse | null): string {
  if (!p) return '';
  if (!p.ok) return '사전 준비 중';
  const r = p.result;
  if (r.forbidden.length > 0) return `금지된 표현 ${r.forbidden.length}개 — 해석 후보 없음`;
  if (r.candidates.length > 0) return `해석 후보 ${r.candidates.length}개`;
  if (r.unknown) return '사전에 없는 표현';
  return '';
}

export function PaperComposer(props: PaperComposerProps) {
  const d = props.draft;
  const artifactId: ArtifactId | null =
    d.artifactId && props.artifacts.some((a) => a.id === d.artifactId) ? d.artifactId : (props.artifacts[0]?.id ?? null);
  const effective: DraftState = artifactId === d.artifactId ? d : { ...d, artifactId };
  const set = (patch: Partial<DraftState>) => props.setDraft({ ...effective, ...patch });

  const text = effective.rawText;
  const parse = useMemo<SafeParse | null>(
    () => (text.trim() && artifactId ? safeParse(text, props.chapterId, artifactId) : null),
    [text, props.chapterId, artifactId],
  );
  const candidates = parse && parse.ok ? parse.result.candidates : [];
  const resolved = resolveMeaning(effective, parse ?? { ok: false });

  const editing = effective.paperId ? props.papers.find((p) => p.id === effective.paperId) : undefined;
  const editable = isEditable(editing);
  const willCreate = !editing || !editable;

  const phaseOk = !!props.draftAction?.enabled;
  let blocked: string | null = null;
  if (!phaseOk) blocked = props.draftAction?.reason ?? '지금은 논문을 쓸 수 없습니다.';
  else if (!artifactId) blocked = '논문을 쓸 새 유물이 아직 출토되지 않았습니다.';
  else if (willCreate && props.papers.length >= PAPER_LIMIT) blocked = `논문은 한 지층에 ${PAPER_LIMIT}편까지입니다 — 기존 논문을 고쳐 쓰세요.`;
  else if (!text.trim() && !resolved.meaning) blocked = '과거형 문장을 쓰거나 타일로 뜻을 정하세요.';

  const payload = artifactId ? buildDraftPayload(effective, parse ?? { ok: false }, props.evidence, props.papers) : null;
  const citedShown = props.evidence.filter((e) => payload?.citedEvidenceIds.includes(e.id));

  const pickTile = (slot: keyof Meaning, value: string) => {
    set({ choice: { kind: 'tiles' }, tiles: { ...effective.tiles, [slot]: value } });
  };

  const autoChecked = effective.choice.kind === 'auto' || (effective.choice.kind === 'candidate' && !chosenCandidate(effective.choice, candidates));
  const candChecked = (c: ParseCandidate, i: number) =>
    (effective.choice.kind === 'candidate' && meaningEquals(effective.choice.meaning, c.meaning)) ||
    (autoChecked && candidates.length === 1 && i === 0 && !(parse?.ok && parse.result.forbidden.length));

  const rawLen = charCount(text);
  const titleLen = charCount(effective.title);

  if (props.artifacts.length === 0) {
    return (
      <Panel title="✎ 논문 작성" class="fx-composer" id="fx-composer">
        <p class="fx-empty-line">발굴 대기 — 이 지층의 새 유물이 받침대에 오르면 논문을 쓸 수 있습니다.</p>
        {props.papers.length > 0 ? <p class="fx-help">이미 쓴 논문은 아래 목록에 있습니다.</p> : null}
      </Panel>
    );
  }

  return (
    <Panel title="✎ 논문 작성" class="fx-composer" id="fx-composer">
      {editing ? (
        <div class={`fx-editing${editable ? '' : ' is-locked'}`}>
          <p>
            {editable ? (
              <>
                <b aria-hidden="true">✎</b> 고쳐 쓰는 중: 「{editing.title || '제목 없음'}」 <span class="fx-mono">{editing.id}</span> — 저장하면 심사서가 지워지고
                초안으로 돌아갑니다.
              </>
            ) : (
              <>
                <b aria-hidden="true">■</b> 「{editing.title || '제목 없음'}」은(는) 지금 고칠 수 없습니다 — 저장하면 새 논문이 됩니다.
              </>
            )}
          </p>
          <Btn small variant="ghost" onClick={() => props.setDraft({ ...emptyDraft(artifactId), cited: effective.cited })}>
            새 논문으로 시작
          </Btn>
        </div>
      ) : null}

      <fieldset class="fx-field">
        <legend>유물 (이 지층의 새 유물만)</legend>
        {props.artifacts.length === 0 ? (
          <p class="fx-muted">발굴 대기 — 새 유물이 받침대에 오르면 쓸 수 있습니다.</p>
        ) : (
          <div class="fx-choice-row">
            {props.artifacts.map((a) => (
              <label key={a.id} class={`fx-radio-pill${a.id === artifactId ? ' is-on' : ''}`}>
                <input type="radio" name="fx-paper-artifact" checked={a.id === artifactId} onChange={() => set({ artifactId: a.id })} />
                <span>{a.displayName}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div class="fx-field">
        <label class="fx-label" for="fx-raw">
          과거형 문장 <span class={`fx-count${rawLen >= RAW_MAX ? ' is-full' : ''}`}>{rawLen}/{RAW_MAX}</span>
        </label>
        <textarea
          id="fx-raw"
          class="fx-input fx-textarea"
          rows={3}
          maxLength={RAW_MAX}
          value={text}
          placeholder={PLACEHOLDER[props.chapterId]?.raw ?? '예: 광부들은 이것을 ○○했다'}
          onInput={(e) => set({ rawText: clip((e.currentTarget as HTMLTextAreaElement).value, RAW_MAX) })}
          aria-describedby="fx-raw-help"
        />
        <p id="fx-raw-help" class="fx-help">
          자유 문장과 제목은 전시용입니다. 심사에는 확정한 뜻과 인용 증거만 쓰입니다.
        </p>
      </div>

      <div class="fx-field">
        <label class="fx-label" for="fx-title">
          전시 제목 <span class={`fx-count${titleLen >= TITLE_MAX ? ' is-full' : ''}`}>{titleLen}/{TITLE_MAX}</span>
        </label>
        <input
          id="fx-title"
          class="fx-input"
          type="text"
          maxLength={TITLE_MAX}
          value={effective.title}
          placeholder={PLACEHOLDER[props.chapterId]?.title ?? '예: 전시 제목'}
          onInput={(e) => set({ title: clip((e.currentTarget as HTMLInputElement).value, TITLE_MAX) })}
        />
      </div>

      <section class="fx-parse" aria-label="실시간 해석">
        <h3 class="fx-sub">실시간 해석</h3>
        <ParsePanel
          parse={parse}
          rawText={text}
          title={effective.title}
          tilesOn={effective.choice.kind === 'tiles'}
          onUseTiles={() => set({ choice: { kind: 'tiles' } })}
        />
        <p class="sr-only" aria-live="polite">
          {parseSummary(parse)}
        </p>
      </section>

      <fieldset class="fx-field fx-meaning">
        <legend>뜻 확정</legend>
        {candidates.length >= 2 && !chosenCandidate(effective.choice, candidates) && effective.choice.kind !== 'tiles' ? (
          <p class="fx-choose" role="note" data-testid="future-choose">
            <b aria-hidden="true">△ </b>
            <span>
              <b>두 해석이 모두 가능합니다 — 작성자가 고릅니다.</b> 고르지 않고 저장하면 뜻 미확정으로 남아 심사에서 기각됩니다.
            </span>
          </p>
        ) : null}
        <div class="fx-cands">
          {candidates.map((c, i) => (
            <label key={i} class={`fx-cand${candChecked(c, i) ? ' is-on' : ''}`}>
              <input
                type="radio"
                name="fx-meaning"
                checked={candChecked(c, i)}
                onChange={() => set({ choice: { kind: 'candidate', meaning: { ...c.meaning } } })}
              />
              <span class="fx-cand-no">후보 {i + 1}</span>
              <CandidateBody c={c} />
            </label>
          ))}
          {candidates.length !== 1 ? (
            <label class={`fx-cand fx-cand-plain${autoChecked ? ' is-on' : ''}`}>
              <input type="radio" name="fx-meaning" checked={autoChecked} onChange={() => set({ choice: { kind: 'auto' } })} />
              <span class="fx-cand-body">{candidates.length >= 2 ? '아직 고르지 않음' : '뜻 미확정으로 두기(나중에 확정)'}</span>
            </label>
          ) : null}
          <label class={`fx-cand fx-cand-plain${effective.choice.kind === 'tiles' ? ' is-on' : ''}`}>
            <input type="radio" name="fx-meaning" checked={effective.choice.kind === 'tiles'} onChange={() => set({ choice: { kind: 'tiles' } })} />
            <span class="fx-cand-body">타일로 직접 조립 — 유물·작용·대상·발동 조건</span>
          </label>
        </div>
        {effective.choice.kind === 'candidate' && chosenCandidate(effective.choice, candidates) ? (
          <Btn
            small
            variant="ghost"
            onClick={() => set({ choice: { kind: 'tiles' }, tiles: { ...(chosenCandidate(effective.choice, candidates)!.meaning) } })}
          >
            이 해석을 타일로 옮겨 고치기
          </Btn>
        ) : null}

        {effective.choice.kind === 'tiles' ? (
          <div class="fx-tiles">
            {SLOT_ORDER.map((slot) => {
              const opts = props.tiles[slot === 'artifact' ? 'artifacts' : slot === 'action' ? 'actions' : slot === 'target' ? 'targets' : 'triggers'] as {
                value: string;
                label: string;
              }[];
              return (
                <div key={slot} class="fx-tile-group" role="group" aria-label={SLOT_LABELS[slot]}>
                  <p class="fx-tile-k">{SLOT_LABELS[slot]}</p>
                  <div class="fx-tile-row">
                    {opts.map((o) => {
                      const on = effective.tiles[slot] === o.value;
                      return (
                        <button key={o.value} type="button" class={`fx-tile${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => pickTile(slot, o.value)}>
                          {on ? (
                            <span class="fx-tile-mark" aria-hidden="true">
                              ●
                            </span>
                          ) : null}
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </fieldset>

      <div class="fx-preview" aria-live="polite">
        <p class="fx-sub">미리보기</p>
        {resolved.preview ? <p class="fx-preview-text">{resolved.preview}</p> : <p class="fx-preview-text is-empty">(뜻 미확정)</p>}
        <p class="fx-help">{resolved.note}</p>
      </div>

      <div class="fx-field">
        <p class="fx-sub">
          인용할 증거 {citedShown.length}개 <span class="fx-muted">— 증거 보드에서 고릅니다</span>
        </p>
        {citedShown.length > 0 ? (
          <ul class="fx-cite-chips">
            {citedShown.map((e) => (
              <li key={e.id} class={`fx-cite-chip kind-${e.kind}`}>
                <span aria-hidden="true">{KIND_META[e.kind].sym}</span> {KIND_META[e.kind].text} · {e.label}
              </li>
            ))}
          </ul>
        ) : (
          <p class="fx-muted">인용 없음 — 형태 1개 이상과 동적 흔적 1개 이상이 있어야 승인됩니다.</p>
        )}
      </div>

      <div class="fx-actions">
        <Btn disabled={!!blocked} aria-disabled={props.busy ? true : undefined} onClick={() => !props.busy && props.onSave(false)}>
          {props.busy === 'draft' ? '저장 중…' : willCreate ? '초안 저장(새 논문)' : '고쳐 저장'}
        </Btn>
        <Btn variant="ghost" disabled={!!blocked} aria-disabled={props.busy ? true : undefined} onClick={() => !props.busy && props.onSave(true)}>
          {props.busy === 'draft+review' ? '저장·심사 중…' : '저장하고 심사 받기'}
        </Btn>
      </div>
      {blocked ? (
        <p class="fx-help fx-blocked">
          <b aria-hidden="true">△</b> {blocked}
        </p>
      ) : null}
    </Panel>
  );
}
