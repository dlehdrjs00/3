/**
 * 미래 화면 표시 문구·기호. [담당: 미래·도록 UI 작업자]
 * 상태는 색만으로 구별하지 않는다 — 항상 기호(형상) + 글자.
 */
import {
  ACTION_LABELS,
  ARTIFACT_TILE_LABELS,
  CHAPTERS,
  TARGET_LABELS,
  TRIGGER_LABELS,
  type ChapterId,
  type EvidenceKind,
  type FeedEntry,
  type Meaning,
  type PaperStatus,
  type ReviewEvidenceLine,
  type ReviewReport,
  type TraceLocation,
} from '@cage/game';
import type { Tone } from '../../ui/common.tsx';

export interface SymText {
  sym: string;
  text: string;
  tone: Tone;
}

/** 증거 종류 배지 */
export const KIND_META: Record<EvidenceKind, SymText> = {
  form: { sym: '▣', text: '형태', tone: 'info' },
  material: { sym: '▤', text: '재질', tone: 'muted' },
  trace: { sym: '≋', text: '흔적', tone: 'warn' },
  context: { sym: '⌖', text: '맥락', tone: 'good' },
};

/** 흔적 위치 */
export const LOCATION_LABELS: Record<TraceLocation, string> = {
  inner: '안',
  outer: '밖',
  rim: '테두리',
  top: '윗면',
  face: '판면',
  side: '옆면',
};

/** 심사서: 증거가 맡은 역할 */
export const ROLE_META: Record<ReviewEvidenceLine['role'], SymText> = {
  form: { sym: '▣', text: '형태 근거', tone: 'good' },
  trace: { sym: '≋', text: '흔적 근거', tone: 'good' },
  context: { sym: '⌖', text: '맥락 근거', tone: 'good' },
  neutral: { sym: '○', text: '근거 아님', tone: 'muted' },
  invalid: { sym: '✕', text: '무효', tone: 'bad' },
};

/** 심사서: 부족한 근거 종류 */
export const MISSING_META: Record<ReviewReport['missing'][number]['kind'], { sym: string; text: string }> = {
  form: { sym: '▣', text: '형태' },
  trace: { sym: '≋', text: '동적 흔적' },
  context: { sym: '⌖', text: '출토 맥락' },
  meaning: { sym: '?', text: '뜻' },
};

/** 논문 상태 배지(짧은 꼴) — 자세한 문장은 PaperView.statusLabel */
export const STATUS_META: Record<PaperStatus, SymText> = {
  draft: { sym: '✎', text: '초안', tone: 'info' },
  reviewed: { sym: '◆', text: '심사 완료', tone: 'good' },
  stale: { sym: '⟳', text: '낡음', tone: 'warn' },
  ritual: { sym: '✕', text: '제의용 도구', tone: 'bad' },
  approved: { sym: '✓', text: '승인', tone: 'good' },
  revising: { sym: '↺', text: '수정 중', tone: 'warn' },
  fixed: { sym: '■', text: '고착', tone: 'muted' },
};

export const FEED_SYM: Record<FeedEntry['tone'], string> = {
  info: '◆',
  good: '✓',
  warn: '△',
  bad: '✕',
};

export const SLOT_LABELS: Record<keyof Meaning, string> = {
  artifact: '유물',
  action: '작용',
  target: '대상',
  trigger: '발동 조건',
};

export const SLOT_ORDER: (keyof Meaning)[] = ['artifact', 'action', 'target', 'trigger'];

/** 슬롯 값 → 타일 글자 */
export function slotValueLabel(slot: keyof Meaning, value: string): string {
  switch (slot) {
    case 'artifact':
      return (ARTIFACT_TILE_LABELS as Record<string, string>)[value] ?? value;
    case 'action':
      return (ACTION_LABELS as Record<string, string>)[value] ?? value;
    case 'target':
      return (TARGET_LABELS as Record<string, string>)[value] ?? value;
    case 'trigger':
      return (TRIGGER_LABELS as Record<string, string>)[value] ?? value;
  }
}

export function chapterTitle(id: ChapterId | string): string {
  return (CHAPTERS as Record<string, { title: string } | undefined>)[id]?.title ?? String(id);
}

/** 단계 진행 표시(ended 는 gate 다음) */
export const PHASE_STEPS: { id: string; label: string }[] = [
  { id: 'explore', label: '탐색' },
  { id: 'excavate', label: '발굴' },
  { id: 'review', label: '심사' },
  { id: 'trial', label: '시험' },
  { id: 'gate', label: '관문' },
];
