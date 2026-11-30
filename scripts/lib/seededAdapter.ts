/**
 * 리플레이 전용 시드 고정 어댑터. [담당: 리플레이 작업자]
 *
 * room-core 는 방을 만들 때 시드를 무작위로 한 번 뽑는다(RoomService.createRoom → seedFromBytes).
 * "같은 시드로 두 번 재생하면 도록이 같다"를 보이려면 시드를 정해 줘야 하므로, 실제 cageAdapter 를 감싸
 * 방 생성 옵션 `replaySeed` 가 있을 때만 그 값을 시드로 쓴다. apply·view·보관 기한·옵션 검증은 원본 그대로다.
 * (정식 서버 main.ts 는 이 어댑터를 쓰지 않는다.)
 */
import { cageAdapter } from '@cage/game';
import type { GameAdapter } from '@cage/room-core';

export const REPLAY_SEED_OPTION = 'replaySeed';

export function seededCageAdapter(): GameAdapter {
  const base = cageAdapter as unknown as GameAdapter;
  return {
    ...base,
    normalizeOptions(options: Record<string, unknown>): Record<string, unknown> {
      const out = base.normalizeOptions ? base.normalizeOptions(options) : {};
      const s = options?.[REPLAY_SEED_OPTION];
      if (s !== undefined && s !== null) {
        if (typeof s !== 'number' || !Number.isSafeInteger(s) || s < 0) throw new Error(`옵션 '${REPLAY_SEED_OPTION}' 는 0 이상의 정수여야 한다.`);
        out[REPLAY_SEED_OPTION] = s;
      }
      return out;
    },
    createState({ seed, options }: { seed: number; options: Record<string, unknown> }) {
      const s = options?.[REPLAY_SEED_OPTION];
      return base.createState({ seed: typeof s === 'number' ? s : seed, options });
    },
  };
}
