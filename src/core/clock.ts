/**
 * 극중 시계 (R-1.1): n박 끝 시각 = startSec + n × beatSec.
 */
import type { LevelData } from './types';

export function clockSec(level: LevelData, beat: number): number {
  return level.clock.startSec + beat * level.clock.beatSec;
}

/** 'HH:MM:SS' (24시간 순환) */
export function formatClock(sec: number): string {
  const t = Math.floor(sec);
  const s = ((t % 86400) + 86400) % 86400;
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function clockLabel(level: LevelData, beat: number): string {
  return formatClock(clockSec(level, beat));
}

/** 'HH:MM:SS' → 초 (잘못된 형식이면 NaN) */
export function parseClock(text: string): number {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return NaN;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
