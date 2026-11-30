/** 로컬 저장 (SaveData, localStorage). 저장이 막혀 있어도 게임은 메모리 상태로 계속 동작한다. */
import type { Plan, SaveData, SaveSlot } from '../core/types';

export const SAVE_KEY = 'dragon-last-bus.save.v1';

export function defaultSave(): SaveData {
  return {
    version: 1,
    lastLevelId: null,
    levels: {},
    settings: { speed: 1, showGuides: false, reduceMotion: false },
    tutorialDone: {},
  };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 손상된 저장을 견디는 정규화 */
export function normalizeSave(raw: unknown): SaveData {
  const d = defaultSave();
  if (!isObj(raw) || raw.version !== 1) return d;
  if (typeof raw.lastLevelId === 'string') d.lastLevelId = raw.lastLevelId;
  if (isObj(raw.levels)) {
    for (const [id, slot] of Object.entries(raw.levels)) {
      if (!isObj(slot) || !isObj(slot.plan) || !Array.isArray((slot.plan as Record<string, unknown>).entries)) continue;
      d.levels[id] = {
        plan: slot.plan as unknown as Plan,
        cursorBeat: typeof slot.cursorBeat === 'number' ? Math.max(0, Math.floor(slot.cursorBeat)) : 0,
        cleared: slot.cleared === true,
        updatedAt: typeof slot.updatedAt === 'number' ? slot.updatedAt : 0,
      };
    }
  }
  if (isObj(raw.settings)) {
    const s = raw.settings;
    if (s.speed === 1 || s.speed === 2 || s.speed === 4) d.settings.speed = s.speed;
    if (typeof s.showGuides === 'boolean') d.settings.showGuides = s.showGuides;
    if (typeof s.reduceMotion === 'boolean') d.settings.reduceMotion = s.reduceMotion;
  }
  if (isObj(raw.tutorialDone)) {
    for (const [k, v] of Object.entries(raw.tutorialDone)) if (v === true) d.tutorialDone[k] = true;
  }
  return d;
}

/** 확장 설정(소리)은 SaveData 계약 밖이므로 별도 키에 둔다. */
const EXTRA_KEY = 'dragon-last-bus.ui.v1';
export interface UiExtras {
  sound: boolean;
}

export class SaveStore {
  data: SaveData;
  extras: UiExtras = { sound: false };
  available = true;
  private timer: number | undefined;

  constructor() {
    this.data = defaultSave();
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (raw) this.data = normalizeSave(JSON.parse(raw));
      const ex = window.localStorage.getItem(EXTRA_KEY);
      if (ex) {
        const e = JSON.parse(ex) as Partial<UiExtras>;
        if (typeof e.sound === 'boolean') this.extras.sound = e.sound;
      }
    } catch {
      this.available = false;
    }
  }

  slot(levelId: string): SaveSlot | undefined {
    return this.data.levels[levelId];
  }

  /** 계획·커서 저장 (자동 저장, 짧게 묶어서 쓴다) */
  saveSlot(levelId: string, plan: Plan, cursorBeat: number): void {
    const prev = this.data.levels[levelId];
    this.data.levels[levelId] = {
      plan,
      cursorBeat,
      cleared: prev?.cleared ?? false,
      updatedAt: Date.now(), // 저장 메타데이터(시뮬레이션과 무관)
    };
    this.data.lastLevelId = levelId;
    this.schedule();
  }

  markCleared(levelId: string): void {
    const s = this.data.levels[levelId];
    if (s) s.cleared = true;
    this.schedule();
  }

  setTutorialDone(levelId: string): void {
    this.data.tutorialDone[levelId] = true;
    this.schedule();
  }

  setSettings(p: Partial<SaveData['settings']>): void {
    Object.assign(this.data.settings, p);
    this.schedule();
  }

  setExtras(p: Partial<UiExtras>): void {
    Object.assign(this.extras, p);
    this.flush();
  }

  private schedule(): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 250);
  }

  flush(): boolean {
    if (this.timer !== undefined) {
      window.clearTimeout(this.timer);
      this.timer = undefined;
    }
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
      window.localStorage.setItem(EXTRA_KEY, JSON.stringify(this.extras));
      this.available = true;
      return true;
    } catch {
      this.available = false;
      return false;
    }
  }
}
