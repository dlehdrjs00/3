/**
 * 미래 화면 상태 문구 (순수 함수 — test/future-status.test.ts). [담당: 클라이언트·UX]
 *  - 논문 작성: 실시간 해석 결과의 종류(금지/부정문/읽은 칸 부족/사전에 없음/후보)와 한 줄 안내·보존 안내·
 *    보이는 사전 메모·낭독 요약. 한 화면에 함께 나오는 안내끼리 모순되지 않게 여기 한 곳에서 정한다.
 *  - 심사서: missing 을 '부족한 근거(필수)'와 '정설까지 더 필요한 근거(선택)'로 가른다.
 */
import { NEGATION_NOTE, SPARSE_NOTE_TAIL, type ParseResult, type ReviewReport } from '@cage/game';
import type { SafeParse } from './draft.ts';

export type ParseKind = 'forbidden' | 'negation' | 'sparse' | 'unknown' | 'candidates' | 'empty';

/**
 * 해석 결과의 종류.
 *  - 부정문: 파서가 후보 없이 unknown + NEGATION_NOTE 로 알린다.
 *  - 읽은 칸 부족(sparse): 최소 근거 규칙에 못 미쳐 unknown 이고, 메모 하나가 SPARSE_NOTE_TAIL 로 끝난다
 *    ('문장에서 읽은 것은 ‘울렸다’(작용)뿐입니다 — …'). 무언가를 읽었으므로 '사전에 없는 표현'이 아니다.
 *  - 그 밖의 unknown: 작용·대상·발동 조건을 하나도 읽지 못했다(사전에 없는 표현).
 */
export function parseKind(r: ParseResult): ParseKind {
  if (r.forbidden.length > 0) return 'forbidden';
  if (r.candidates.length > 0) return 'candidates';
  if (r.unknown) {
    if (r.notes.includes(NEGATION_NOTE)) return 'negation';
    if (r.notes.some((n) => typeof n === 'string' && n.endsWith(SPARSE_NOTE_TAIL))) return 'sparse';
    return 'unknown';
  }
  return 'empty';
}

/** 해석 결과 아래 한 줄 안내(기호 + 글자). 금지 표현·후보는 따로 그리므로 null */
export function parseStatusLine(r: ParseResult): { sym: string; text: string } | null {
  const k = parseKind(r);
  if (k === 'negation') return { sym: '≠', text: '부정문 — 유물이 한 일을 주장하지 않아 후보를 내지 않습니다. 타일로 뜻을 확정하세요.' };
  if (k === 'sparse') return { sym: '△', text: '읽은 뜻이 모자람 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.' };
  if (k === 'unknown') return { sym: '?', text: '사전에 없는 표현 — 전시 제목으로 보존합니다. 타일로 뜻을 확정하세요.' };
  return null;
}

/** '전시 제목으로 보존' 안내(PreserveNote)의 이유 문장 — 종류마다 따로 */
export function preserveReason(kind: ParseKind): string {
  switch (kind) {
    case 'forbidden':
      return '이 표현은 어떤 기능도 만들지 않습니다(게임 상태를 바꾸지 않음). ';
    case 'negation':
      return '부정문은 유물이 한 일을 주장하지 않으므로 뜻을 뒤집어 읽지 않습니다. ';
    case 'sparse':
      return '문장에서 읽은 칸이 모자라 해석 후보를 내지 않습니다. ';
    default:
      return '사전이 이 문장의 뜻을 모릅니다. ';
  }
}

/**
 * 화면에 보일 사전 메모. 위 상태 줄·보존 안내와 같은 말을 되풀이하는 메모는 숨긴다.
 *  - 보존(금지·후보 없음)일 때 '전시 제목으로 보존'·'해석 후보를 내지' 메모(상태 줄과 같은 말).
 *  - 후보가 둘 이상일 때 '둘 이상·하나를 고르' 메모(후보 수 줄과 같은 말).
 * 읽은 칸 부족의 상세 메모('문장에서 읽은 것은 …뿐입니다 — …')는 무엇을 읽었는지 알려 주므로 남긴다.
 */
export function visibleNotes(r: ParseResult): string[] {
  const preserved = r.forbidden.length > 0 || (r.unknown && r.candidates.length === 0);
  return r.notes.filter(
    (n) => !(preserved && /전시 제목으로(만)? 보존|해석 후보를 내지/.test(n)) && !(r.candidates.length >= 2 && /둘 이상|하나를 고르/.test(n)),
  );
}

/** 화면 낭독기용 한 줄 요약(입력마다 전체를 읽지 않도록) */
export function parseSummary(p: SafeParse | null): string {
  if (!p) return '';
  if (!p.ok) return '사전 준비 중';
  const r = p.result;
  switch (parseKind(r)) {
    case 'forbidden':
      return `금지된 표현 ${r.forbidden.length}개 — 해석 후보 없음`;
    case 'candidates':
      return `해석 후보 ${r.candidates.length}개`;
    case 'negation':
      return '부정문 — 후보 없음';
    case 'sparse':
      return '읽은 칸 부족 — 후보 없음';
    case 'unknown':
      return '사전에 없는 표현';
    default:
      return '';
  }
}

type Missing = ReviewReport['missing'][number];

/**
 * 심사서 missing 가르기.
 *  - 기각: 모두 '부족한 근거'(필수 — 이것이 없어서 기각됐다).
 *  - 승인: 승인 요건은 이미 채웠다. 남은 줄(예: 관련 출토 맥락 — 정설 요건)은 모두 '정설까지 더 필요한 근거(선택)'.
 */
export function missingGroups(r: Pick<ReviewReport, 'verdict' | 'missing'>): { required: Missing[]; optional: Missing[] } {
  const list = Array.isArray(r.missing) ? r.missing : [];
  return r.verdict === 'approved' ? { required: [], optional: [...list] } : { required: [...list], optional: [] };
}
