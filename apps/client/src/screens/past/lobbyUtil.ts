/**
 * 로비 도우미 (순수 함수 — 단위 테스트 대상). [담당: 과거·로비 UI 작업자]
 */
import type { Role } from '@cage/game';

export const ROOM_CODE_LEN = 5;

/** 방 코드 입력 정리: 대문자, 영문·숫자만, 5자 */
export function sanitizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, ROOM_CODE_LEN);
}

/** URL ?room=CODE(&role=past|future) 초대 읽기 */
export function readInvite(search: string): { code: string; role: Role | null } {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return { code: '', role: null };
  }
  const code = sanitizeCode(params.get('room') ?? params.get('code') ?? '');
  const r = params.get('role');
  return { code, role: r === 'past' || r === 'future' ? r : null };
}
