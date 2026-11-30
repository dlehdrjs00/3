/**
 * 결정론적 심사 — 근거 사전(content/functions.ts)에 명시한 조합만 승인. [담당: 문장사전·심사 작업자]
 *
 * DESIGN §10 순서
 *  1. 뜻 미확정(meaning null) → 기각. 파서 금지 사유가 있으면 그 사유.
 *  2. 인용 검사(중복 → 기각, 없는 증거·미조사 → 무효 줄).
 *  3. 기능 찾기(유물·작용·대상·조건이 모두 맞는 근거 사전 항목). 없으면 기각 + 틀린 슬롯 지적.
 *  4. 근거 판정(형태·흔적·맥락·중립).
 *  5. 형태 ≥1 AND 흔적 ≥1 (중복 없음) → 승인. 아니면 부족 근거·사유.
 *  6. 정설 = 승인 && 관련 맥락 ≥1. supportedActions = 기능 ops. nextActions = 정당한 조합·근거로 복구하는 구체 행동.
 *     승인됐지만 정설에 못 미치면 missing 에 {kind:'context', label: MISSING_CONTEXT_OPTIONAL} 한 줄(선택 항목 —
 *     승인·제출 가능 여부에는 영향 없음). 기각 심사서에는 필수 부족 근거만 싣는다.
 *
 * 순수 함수. Date/Math.random 없음. 같은 입력 → 같은 심사서.
 * 미래가 조사하지 않은 증거의 내용(라벨·종류)은 심사서에 싣지 않는다(정보 분리).
 */
import type {
  ActionSlot,
  ArtifactId,
  EvidenceItem,
  FunctionDef,
  HintId,
  JudgeInput,
  Meaning,
  ReviewEvidenceLine,
  ReviewReport,
  TargetSlot,
  TriggerSlot,
} from './contract.ts';
import { ARTIFACTS } from './content/artifacts.ts';
import { FUNCTION_LIST } from './content/functions.ts';
import { ACTION_LABELS, ARTIFACT_TILE_LABELS, HINTS, TARGET_LABELS, TRIGGER_LABELS } from './content/labels.ts';
import { NEGATION_NOTE, SPARSE_NOTE_TAIL, josa } from './parser.ts';

// ─────────────────────────────────────────────────────────────
// 문구
// ─────────────────────────────────────────────────────────────

const NOTE_DUP = '같은 증거를 두 번 셀 수 없다';
const NOTE_GONE = '현재 지층에 없는 증거';
const NOTE_UNSEEN = '미래가 조사한 항목만 인용할 수 있다';
const NOTE_OTHER_ARTIFACT = '다른 유물의 증거';
const NOTE_UNRELATED_CONTEXT = '이 기능과 무관한 맥락';
const NOTE_NO_FUNCTION = '뜻이 근거 사전 기능과 맞지 않아 역할을 판정하지 않았다';

const REASON_NOT_IN_DICT = '근거 사전에 없는 조합';
const REASON_PLACE_ONLY = '장소만으로 동적 흔적을 대신할 수 없다';
const REASON_DUP = '증거 ID 중복';
const ACTION_TILES = '타일로 유물·작용·대상·발동 조건을 확정하세요';
/** 승인 + 정설 미달일 때 '부족한 근거'에 싣는 선택 항목 */
export const MISSING_CONTEXT_OPTIONAL = '관련 출토 맥락(정설 요건 — 선택)';

/** 흔적 위치 이름 */
const LOC_LABELS: Record<string, string> = {
  inner: '안쪽',
  outer: '바깥',
  rim: '테두리',
  top: '윗면',
  face: '판면',
  side: '옆면',
};

/** 흔적 키 짧은 이름(부족 근거 표시용 — 무엇이 필요한지만, 실제 흔적 내용은 아님) */
const TRACE_SHORT: Record<string, string> = {
  'soot@inner': '안쪽 그을음',
  'soot@outer': '바깥 그을음',
  'dark_residue@inner': '안쪽 무광 얼룩',
  'ember_scorch@inner': '안쪽 불씨 그을림',
  'rim_strike@rim': '테두리 타격흔',
  'polish@inner': '안쪽 면 광택',
  'vibration@rim': '테두리 진동 흔적',
  'light_mark@inner': '안쪽 면 빛 자국',
  'scale@inner': '안쪽 물때',
  'silt@inner': '안쪽 흙 거름 흔적',
  'burn_arrow@top': '윗면 탄 자국',
};

/** 흔적을 남기게 할 과거용 동작 힌트 */
const TRACE_HINT: Record<string, HintId> = {
  'soot@inner': 'rub',
  'soot@outer': 'rub',
  'dark_residue@inner': 'open',
  'ember_scorch@inner': 'carry',
  'rim_strike@rim': 'strike',
  'polish@inner': 'polish',
  'vibration@rim': 'strike',
  'light_mark@inner': 'look',
  'scale@inner': 'scoop',
  'silt@inner': 'pour',
};

// ─────────────────────────────────────────────────────────────
// 도우미
// ─────────────────────────────────────────────────────────────

function q(s: string): string {
  return `‘${s}’`;
}

/** ‘가’ 또는 ‘나’ — 마지막 항목 뒤에 조사를 붙일 수 있게 문자열로 */
function orList(items: string[]): string {
  return items.map(q).join(' 또는 ');
}

function uniq<T>(xs: T[]): T[] {
  const out: T[] = [];
  for (const x of xs) if (!out.includes(x)) out.push(x);
  return out;
}

function traceParts(key: string): { kind: string; loc: string } {
  const at = key.indexOf('@');
  return at < 0 ? { kind: key, loc: '' } : { kind: key.slice(0, at), loc: key.slice(at + 1) };
}

function locLabel(loc: string): string {
  return LOC_LABELS[loc] ?? loc;
}

function partName(artifactId: ArtifactId, partId: string): string {
  return ARTIFACTS[artifactId]?.parts.find((p) => p.id === partId)?.name ?? partId;
}

function findFunction(m: Meaning): FunctionDef | undefined {
  return FUNCTION_LIST.find(
    (f) =>
      f.artifact === m.artifact &&
      f.actions.includes(m.action) &&
      f.targets.includes(m.target) &&
      f.triggers.includes(m.trigger),
  );
}

interface Diagnosis {
  reasons: string[];
  nextActions: string[];
  missing: ReviewReport['missing'];
}

/** 근거 사전에 없는 조합 — 어느 슬롯이 틀렸는지 짚고, 정당한 조합으로 바꾸는 행동을 낸다 */
function diagnose(m: Meaning): Diagnosis {
  const d: Diagnosis = { reasons: [REASON_NOT_IN_DICT], nextActions: [], missing: [] };
  const art = ARTIFACT_TILE_LABELS[m.artifact] ?? m.artifact;
  const fa = FUNCTION_LIST.filter((f) => f.artifact === m.artifact);
  if (fa.length === 0) {
    d.reasons.push(`${q(art)}에는 근거 사전에 오른 기능이 없다`);
    d.nextActions.push('이 장의 새 유물로 다시 쓰세요');
    d.missing.push({ kind: 'meaning', label: '근거 사전에 오른 유물' });
    return d;
  }
  const faa = fa.filter((f) => f.actions.includes(m.action));
  if (faa.length === 0) {
    const allowed = uniq(fa.flatMap((f) => f.actions)).map((a) => ACTION_LABELS[a as ActionSlot]);
    d.reasons.push(`작용 ${josa(q(ACTION_LABELS[m.action]), '은/는')} ${q(art)}의 근거 사전 작용이 아니다`);
    d.missing.push({ kind: 'meaning', label: `작용: ${allowed.join(' 또는 ')}` });
    d.nextActions.push(`작용 타일을 ${josa(orList(allowed), '으로/로')} 바꾸세요`);
    return d;
  }
  const tgtOk = faa.filter((f) => f.targets.includes(m.target));
  if (tgtOk.length === 0) {
    const allowed = uniq(faa.flatMap((f) => f.targets)).map((t) => TARGET_LABELS[t as TargetSlot]);
    d.reasons.push(
      `대상 ${josa(q(TARGET_LABELS[m.target]), '은/는')} ${q(art)}·${q(ACTION_LABELS[m.action])} 조합의 근거 사전 대상이 아니다`,
    );
    d.missing.push({ kind: 'meaning', label: `대상: ${allowed.join(' 또는 ')}` });
    d.nextActions.push(`대상 타일을 ${josa(orList(allowed), '으로/로')} 바꾸세요`);
  }
  const pool = tgtOk.length ? tgtOk : faa;
  const trgOk = pool.filter((f) => f.triggers.includes(m.trigger));
  if (trgOk.length === 0) {
    const allowed = uniq(pool.flatMap((f) => f.triggers)).map((t) => TRIGGER_LABELS[t as TriggerSlot]);
    d.reasons.push(`발동 조건 ${josa(q(TRIGGER_LABELS[m.trigger]), '은/는')} 이 조합의 근거 사전 조건이 아니다`);
    d.missing.push({ kind: 'meaning', label: `발동 조건: ${allowed.join(' 또는 ')}` });
    d.nextActions.push(`발동 조건 타일을 ${josa(orList(allowed), '으로/로')} 바꾸세요`);
  }
  return d;
}

// ─────────────────────────────────────────────────────────────
// 심사
// ─────────────────────────────────────────────────────────────

export function judgePaper(input: JudgeInput): ReviewReport {
  const report: ReviewReport = {
    verdict: 'rejected',
    functionId: null,
    orthodox: false,
    usedEvidence: [],
    supportedActions: [],
    missing: [],
    reasons: [],
    nextActions: [],
    artifactStamp: input.artifactStamp,
    artifactVersion: input.artifactVersion,
    chapterId: input.chapterId,
    artifactId: input.artifactId,
    tick: input.tick,
  };
  const reasons: string[] = [];
  const nextActions: string[] = [];
  const missing: ReviewReport['missing'] = [];

  const byId = new Map<string, EvidenceItem>();
  for (const e of input.evidence) if (!byId.has(e.id)) byId.set(e.id, e);
  const investigated = new Set(input.investigated);

  // ── 2. 인용 검사 (각 줄을 인용 순서대로 기록) ──
  const lines: ReviewEvidenceLine[] = [];
  const valid: { line: ReviewEvidenceLine; ev: EvidenceItem }[] = [];
  const seen = new Set<string>();
  let dup = false;
  let gone = false;
  let unseen = false;
  for (const id of input.citedEvidenceIds) {
    const ev = byId.get(id);
    const visible = ev !== undefined && investigated.has(id);
    if (seen.has(id)) {
      dup = true;
      lines.push({
        id,
        label: visible ? ev.label : id,
        kind: visible ? ev.kind : 'unknown',
        role: 'invalid',
        note: NOTE_DUP,
      });
      continue;
    }
    seen.add(id);
    if (!ev) {
      gone = true;
      lines.push({ id, label: id, kind: 'unknown', role: 'invalid', note: NOTE_GONE });
      continue;
    }
    if (!investigated.has(id)) {
      unseen = true;
      // 조사하지 않은 증거의 내용은 싣지 않는다
      lines.push({ id, label: id, kind: 'unknown', role: 'invalid', note: NOTE_UNSEEN });
      continue;
    }
    const line: ReviewEvidenceLine = { id, label: ev.label, kind: ev.kind, role: 'neutral', note: NOTE_NO_FUNCTION };
    lines.push(line);
    valid.push({ line, ev });
  }
  report.usedEvidence = lines;
  if (dup) {
    reasons.push(REASON_DUP);
    nextActions.push('인용 목록에서 중복을 지워라');
  }
  if (gone) nextActions.push('현재 지층에 없는 증거는 인용 목록에서 지워라');
  if (unseen) nextActions.push('조사하지 않은 항목은 먼저 조사하거나 인용 목록에서 빼라');

  // ── 1. 뜻 미확정 ──
  const m = input.meaning;
  let fn: FunctionDef | undefined;
  if (!m) {
    missing.push({ kind: 'meaning', label: '확정된 뜻(유물·작용·대상·발동 조건)' });
    const forbidden = input.parse?.forbidden ?? [];
    if (forbidden.length) {
      reasons.push(...forbidden.map((f) => f.reason));
    } else if (input.parse && input.parse.candidates.length >= 2) {
      reasons.push('해석 후보가 둘 이상이라 뜻이 확정되지 않았다');
      nextActions.push('후보 가운데 하나를 고르세요');
    } else if (input.parse?.unknown && input.parse.notes.includes(NEGATION_NOTE)) {
      reasons.push('부정문은 유물이 한 일을 주장하지 않는다 — 뜻이 확정되지 않았다');
    } else if (input.parse?.unknown && input.parse.notes.some((n) => n.endsWith(SPARSE_NOTE_TAIL))) {
      reasons.push('문장에서 읽은 칸이 모자라 나머지를 추정으로 채우지 않았다 — 뜻이 확정되지 않았다');
    } else if (input.parse?.unknown) {
      reasons.push('문장에서 뜻을 읽어 내지 못했다');
    } else {
      reasons.push('뜻(유물·작용·대상·발동 조건)이 확정되지 않았다');
    }
    nextActions.push(ACTION_TILES);
  } else if (m.artifact !== input.artifactId) {
    // 문장 속 유물이 심사 대상 유물과 다르다
    const want = ARTIFACT_TILE_LABELS[input.artifactId] ?? input.artifactId;
    const got = ARTIFACT_TILE_LABELS[m.artifact] ?? m.artifact;
    reasons.push(`문장 속 유물 ${josa(q(got), '이/가')} 심사 대상 유물 ${josa(q(want), '과/와')} 다르다`);
    missing.push({ kind: 'meaning', label: `유물: ${want}` });
    nextActions.push(`유물 타일을 ${josa(q(want), '으로/로')} 바꾸세요`);
  } else {
    fn = findFunction(m);
    if (!fn) {
      const d = diagnose(m);
      reasons.push(...d.reasons);
      nextActions.push(...d.nextActions);
      missing.push(...d.missing);
    }
  }

  // ── 3·4. 기능이 정해졌으면 근거 판정 ──
  if (fn) {
    const f = fn;
    report.functionId = f.id;
    report.supportedActions = f.ops.map((o) => ({ op: o.op, label: o.label }));
    let forms = 0;
    let traces = 0;
    let contexts = 0;
    const misplaced: { wrong: string; want: string }[] = [];
    for (const { line, ev } of valid) {
      if (ev.artifactId !== input.artifactId) {
        line.role = 'neutral';
        line.note = NOTE_OTHER_ARTIFACT;
        continue;
      }
      switch (ev.kind) {
        case 'form':
          if (f.requiredForm.includes(ev.key)) {
            line.role = 'form';
            line.note = '호환 형태';
            forms++;
          } else {
            line.role = 'neutral';
            line.note = '이 기능의 형태 근거가 아니다';
          }
          break;
        case 'material':
          line.role = 'neutral';
          line.note = '재질은 기능의 직접 근거가 아니다';
          break;
        case 'trace': {
          if ((f.requiredTrace as string[]).includes(ev.key)) {
            line.role = 'trace';
            line.note = '동적 흔적';
            traces++;
            break;
          }
          const got = traceParts(ev.key);
          const sameKind = f.requiredTrace.find((r) => traceParts(r).kind === got.kind);
          line.role = 'neutral';
          if (sameKind) {
            const want = traceParts(sameKind).loc;
            line.note = `${locLabel(got.loc)} 흔적은 ${locLabel(want)} 잔여물 근거가 될 수 없다`;
            misplaced.push({ wrong: got.loc, want });
          } else {
            line.note = '이 기능과 무관한 흔적';
          }
          break;
        }
        case 'context':
          if (f.orthodoxContext.includes(ev.key)) {
            line.role = 'context';
            line.note = '관련 출토 맥락';
            contexts++;
          } else {
            line.role = 'neutral';
            line.note = NOTE_UNRELATED_CONTEXT;
          }
          break;
      }
    }

    // ── 5. 판정 ──
    const citedValid = new Set(valid.map((v) => v.ev.id));
    if (forms === 0) {
      const formDefs = ARTIFACTS[f.artifact].staticEvidence.filter((s) => f.requiredForm.includes(s.key));
      const where = uniq(formDefs.map((s) => partName(f.artifact, s.partId)));
      missing.push({ kind: 'form', label: `호환 형태 증거(${where.join('·') || '형태'})` });
      reasons.push('호환 형태 증거가 없다');
      for (const s of formDefs) {
        const pn = partName(f.artifact, s.partId);
        if (investigated.has(s.id) && !citedValid.has(s.id)) {
          nextActions.push(`조사한 ${q(pn)}의 형태 증거를 인용 목록에 넣어라`);
        } else {
          nextActions.push(`${q(pn)} 부위를 조사하고 그 형태 증거를 인용하라`);
        }
      }
    }
    if (traces === 0) {
      const want = f.requiredTrace.map((k) => TRACE_SHORT[k] ?? k);
      missing.push({ kind: 'trace', label: `동적 흔적(${want.join(' 또는 ')})` });
      if (contexts > 0) reasons.push(REASON_PLACE_ONLY);
      const mp = misplaced[0];
      if (mp) {
        reasons.push(`동적 흔적 근거가 없다 — ${locLabel(mp.wrong)} 흔적은 ${locLabel(mp.want)} 잔여물 근거가 될 수 없다`);
        nextActions.push(`${locLabel(mp.wrong)} 흔적 대신 ${locLabel(mp.want)} 흔적을 인용하라`);
      } else if (contexts === 0) {
        reasons.push('동적 흔적 근거가 없다');
      }
      // 이미 조사했지만 인용하지 않은 호환 흔적이 있으면 그것을 넣으라고 한다(미래가 이미 본 내용만 언급)
      const seenTrace = input.evidence.find(
        (e) =>
          e.artifactId === f.artifact &&
          e.kind === 'trace' &&
          (f.requiredTrace as string[]).includes(e.key) &&
          investigated.has(e.id) &&
          !citedValid.has(e.id),
      );
      if (seenTrace) {
        nextActions.push(`조사한 ${q(partName(f.artifact, seenTrace.partId))}의 흔적을 인용 목록에 넣어라`);
      }
      const primary = f.requiredTrace[0] as string;
      const loc = traceParts(primary).loc;
      const pn = partName(f.artifact, loc);
      nextActions.push(`${q(pn)} 부위를 (다시) 조사하라`);
      const hint = TRACE_HINT[primary];
      if (hint) nextActions.push(`과거에게 ${q(HINTS[hint].label)} 힌트를 보내 ${q(pn)}에 흔적을 남기게 하라`);
    }

    const approved = !dup && forms > 0 && traces > 0;
    report.verdict = approved ? 'approved' : 'rejected';
    report.orthodox = approved && contexts > 0;
    if (approved) {
      nextActions.unshift(`승인된 학설을 제출하면 과거에게 ${q(f.name)} 기능이 부여된다`);
      if (!report.orthodox) {
        nextActions.push('관련 출토 맥락까지 조사해 인용하면 정설 표식과 전시 일화가 붙는다');
        missing.push({ kind: 'context', label: MISSING_CONTEXT_OPTIONAL });
      }
    }
  } else {
    // 기능이 정해지지 않았다 — 유효한 줄은 중립으로 둔다
    for (const { line } of valid) {
      line.role = 'neutral';
      line.note = NOTE_NO_FUNCTION;
    }
  }

  if (report.verdict === 'rejected') {
    if (reasons.length === 0) reasons.push('근거가 부족하다');
    if (nextActions.length === 0) nextActions.push(ACTION_TILES);
  }
  report.reasons = uniq(reasons);
  report.nextActions = uniq(nextActions);
  report.missing = missing.filter(
    (x, i) => missing.findIndex((y) => y.kind === x.kind && y.label === x.label) === i,
  );
  return report;
}
