/**
 * 정보 분리 감사 — 각 좌석 소켓이 **받은 원문**에 상대의 비공개 정보가 들어 있지 않은지 문자열로 확인한다.
 * [담당: 리플레이 작업자]
 *
 * 도록(ended) 단계는 전시 공개라 양쪽에 같은 도록이 내려가므로, 검사는 ended 이전 메시지만 한다.
 *
 * 과거 좌석 원문에 없어야 하는 것 (DESIGN §12)
 *  - 미래가 쓴 논문 원문·제목(대본 문자열 그대로), 논문·심사서·조사 목록 필드, 미래 피드 문장
 * 미래 좌석 원문에 없어야 하는 것
 *  - 비밀·과거 상태 필드(secrets, revealed, position, resources, vessel, hand, map, feedPast)
 *  - 비밀 값 기호(표식 ▲●■, 걸쇠 Ⅰ Ⅱ Ⅲ, 문양 ★◆✚)와 걸쇠 이름 — 어느 장에서도
 *  - 1장 메시지의 표식 이름(세모·동그라미·네모). 2장 빛새 경로의 벽돌 맥락 문장은 설계상 표식 이름을 담는다(§6)
 *  - 과거 전용 문구(과거 지도 시설 설명·과거 피드)
 *  - 인물(SA-R51): 과거 지도 전용 태그 person:*, 기호 ☺, 인물 라벨, '사람은 기능의 대상이 아니다'
 */
import { PERSON_LABELS, PERSON_RULE_NOTE } from '@cage/game';
import type { RawEntry } from './wsSeat.ts';

export interface AuditIssue {
  seat: string;
  needle: string;
  why: string;
  seq: number;
  t: string;
  chapterId: string | null;
  excerpt: string;
}

export interface AuditResult {
  seat: string;
  /** 검사한 메시지 수(ended 이전) */
  scanned: number;
  /** 검사한 바이트 수 */
  bytes: number;
  issues: AuditIssue[];
}

interface Needle {
  text: string;
  why: string;
  /** 이 장 메시지에만 적용 */
  chapter?: string;
}

function excerpt(raw: string, at: number): string {
  const s = Math.max(0, at - 40);
  return raw.slice(s, at + 60).replace(/\s+/g, ' ');
}

function scan(seat: string, raw: RawEntry[], needles: Needle[]): AuditResult {
  const issues: AuditIssue[] = [];
  let scanned = 0;
  let bytes = 0;
  for (const m of raw) {
    if (m.ended) continue;
    scanned += 1;
    bytes += Buffer.byteLength(m.raw);
    for (const n of needles) {
      if (!n.text) continue;
      if (n.chapter && m.chapterId !== n.chapter) continue;
      const at = m.raw.indexOf(n.text);
      if (at >= 0) {
        issues.push({ seat, needle: n.text, why: n.why, seq: m.seq, t: m.t, chapterId: m.chapterId, excerpt: excerpt(m.raw, at) });
      }
    }
  }
  return { seat, scanned, bytes, issues };
}

/** 과거 좌석이 받은 원문 검사. futureTexts = 미래가 쓴 논문 원문·제목(대본) */
export function auditPastRaw(raw: RawEntry[], futureTexts: string[]): AuditResult {
  const needles: Needle[] = [];
  for (const t of futureTexts) {
    // JSON 안에서는 문자열이 그대로 실린다(한글은 이스케이프되지 않음)
    if (t.trim()) needles.push({ text: t.trim(), why: '미래가 쓴 논문 원문·제목' });
  }
  for (const key of ['papers', 'citedEvidenceIds', 'usedEvidence', 'partSeenStamp', 'reviewStale', 'museum', 'evidence', 'hintsSent', 'investigated']) {
    needles.push({ text: `"${key}":`, why: '미래 전용 필드(논문·심사서·조사 목록)' });
  }
  for (const phrase of ['논문 초안을 저장했다', '조사 — 증거', '특이 사항 없음']) {
    needles.push({ text: phrase, why: '미래 피드 문장' });
  }
  return scan('past', raw, needles);
}

/** 미래 좌석이 받은 원문 검사 */
export function auditFutureRaw(raw: RawEntry[]): AuditResult {
  const needles: Needle[] = [];
  for (const key of ['secrets', 'revealed', 'position', 'resources', 'vessel', 'hand', 'map', 'feedPast', 'world']) {
    needles.push({ text: `"${key}":`, why: '과거 전용·비밀 상태 필드' });
  }
  for (const sym of ['▲', '●', '■', 'Ⅰ', 'Ⅱ', 'Ⅲ', '★', '◆', '✚']) {
    needles.push({ text: sym, why: '비밀 값 기호(표식·걸쇠·문양)' });
  }
  for (const label of ['첫째 걸쇠', '둘째 걸쇠', '셋째 걸쇠']) {
    needles.push({ text: label, why: '걸쇠 번호(비밀)' });
  }
  for (const label of ['세모', '동그라미', '네모']) {
    needles.push({ text: label, why: '1장 표식 이름(비밀)', chapter: 'mine' });
  }
  for (const phrase of ['화로 — 남은 불씨', '우물 — 남은 물', '바닥 표식:', '풀릴 걸쇠', '깃발 문양', '수차 문양', '표식이 드러났다:', '옮겼다.']) {
    needles.push({ text: phrase, why: '과거 화면·피드 문구' });
  }
  // 인물은 과거 지도에만 보인다(SA-R51) — 미래에게는 태그·기호·라벨 어느 것도 내려가지 않는다
  needles.push({ text: 'person:', why: '인물 태그(과거 지도 전용)' });
  needles.push({ text: '☺', why: '인물 기호(과거 지도 전용)' });
  needles.push({ text: PERSON_RULE_NOTE, why: '인물 라벨(과거 지도 전용)' });
  for (const byChapter of Object.values(PERSON_LABELS)) {
    for (const label of Object.values(byChapter)) needles.push({ text: label, why: '인물 라벨(과거 지도 전용)' });
  }
  return scan('future', raw, needles);
}
