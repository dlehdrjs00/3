/**
 * payload 검증 — 타입·길이·알 수 없는 ID 는 invalid_payload.
 * null 은 선택 필드에서 '없음'으로 본다. 알 수 없는 여분 키는 무시한다.
 */
import type {
  ActionSlot,
  ArtifactId,
  ChapterId,
  Meaning,
  TargetSlot,
  TriggerSlot,
} from '../contract.ts';
import { ACTION_LABELS, TARGET_LABELS, TRIGGER_LABELS } from '../content/labels.ts';
import { CHAPTERS } from '../content/chapters.ts';
import { charLen, fail, isArtifactId, isPlainObject } from './util.ts';

export const LIMITS = {
  id: 64,
  rawText: 200,
  title: 60,
  cited: 24,
  papers: 12,
} as const;

export function asPayload(p: unknown): Record<string, unknown> {
  if (p === undefined || p === null) return {};
  if (!isPlainObject(p)) fail('invalid_payload', '명령 내용(payload)은 객체여야 한다.');
  return p;
}

export function reqString(p: Record<string, unknown>, key: string, max: number = LIMITS.id): string {
  const v = p[key];
  if (typeof v !== 'string') fail('invalid_payload', `'${key}' 는 문자열이어야 한다.`);
  if (v.length === 0) fail('invalid_payload', `'${key}' 가 비어 있다.`);
  if (charLen(v) > max) fail('invalid_payload', `'${key}' 가 너무 길다(최대 ${max}자).`);
  return v;
}

export function optString(p: Record<string, unknown>, key: string, max: number = LIMITS.id): string | undefined {
  const v = p[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') fail('invalid_payload', `'${key}' 는 문자열이어야 한다.`);
  if (charLen(v) > max) fail('invalid_payload', `'${key}' 가 너무 길다(최대 ${max}자).`);
  return v;
}

/** 자유 문장 필드: 빈 문자열 허용, 길이 제한 */
export function textField(p: Record<string, unknown>, key: string, max: number): string {
  const v = p[key];
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') fail('invalid_payload', `'${key}' 는 문자열이어야 한다.`);
  // 제어 문자는 공백으로
  const cleaned = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (charLen(cleaned) > max) fail('invalid_payload', `'${key}' 가 너무 길다(최대 ${max}자).`);
  return cleaned;
}

export function reqArtifactId(p: Record<string, unknown>, key: string): ArtifactId {
  const v = p[key];
  if (!isArtifactId(v)) fail('invalid_payload', '알 수 없는 유물이다.');
  return v;
}

/** 금지 범주(사람·출구·승리·무한·순간이동·열쇠) 를 슬롯 값으로 보낸 경우 */
const FORBIDDEN_SLOT_VALUES = new Set([
  'person',
  'people',
  'human',
  'child',
  'family',
  'miner',
  'exit',
  'door',
  'home',
  'outside',
  'victory',
  'win',
  'escape',
  'end',
  'infinite',
  'anything',
  'everything',
  'all',
  'forever',
  'teleport',
  'warp',
  'key',
]);

function slot<T extends string>(m: Record<string, unknown>, key: string, allowed: readonly T[]): T {
  const v = m[key];
  if (typeof v !== 'string') fail('invalid_payload', `뜻 타일 '${key}' 가 비어 있다.`);
  if ((allowed as readonly string[]).includes(v)) return v as T;
  if (FORBIDDEN_SLOT_VALUES.has(v.toLowerCase())) {
    fail('forbidden_slot', '사람·출구·승리·무한·순간이동·열쇠는 어떤 타일에도 없다.', { slot: key });
  }
  fail('invalid_payload', `뜻 타일 '${key}' 에 없는 값이다.`, { slot: key });
}

/** meaning: null 또는 열거형 슬롯 4개. 유물 타일은 이 장 타일 목록 안에서만. */
export function parseMeaning(v: unknown, chapterId: ChapterId): Meaning | null {
  if (v === undefined || v === null) return null;
  if (!isPlainObject(v)) fail('invalid_payload', '뜻(meaning)은 객체 또는 null 이어야 한다.');
  const tiles = CHAPTERS[chapterId].tiles;
  const artifact = slot<ArtifactId>(v, 'artifact', tiles.artifacts.map((t) => t.value));
  const action = slot<ActionSlot>(v, 'action', Object.keys(ACTION_LABELS) as ActionSlot[]);
  const target = slot<TargetSlot>(v, 'target', Object.keys(TARGET_LABELS) as TargetSlot[]);
  const trigger = slot<TriggerSlot>(v, 'trigger', Object.keys(TRIGGER_LABELS) as TriggerSlot[]);
  return { artifact, action, target, trigger };
}

export function parseEvidenceIds(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) fail('invalid_payload', '인용 목록은 배열이어야 한다.');
  if (v.length > LIMITS.cited) fail('invalid_payload', `인용은 ${LIMITS.cited}개까지다.`);
  return v.map((x) => {
    if (typeof x !== 'string' || x.length === 0 || x.length > LIMITS.id) fail('invalid_payload', '증거 ID 형식이 잘못되었다.');
    return x;
  });
}
