import type { ArtifactDef, ArtifactId } from '../contract.ts';

/**
 * 유물 정의 — 형태·재질(정적 증거)과 부위(파트).
 * 모든 유물은 'site'(출토 맥락) 파트를 가진다. 흔적(동적 증거)은 과거의 행동으로 생긴다.
 * 미래 화면에서는 기능이 확정되기 전까지 unknownName 으로 먼저 등장한다.
 */
export const ARTIFACTS: Record<ArtifactId, ArtifactDef> = {
  cage: {
    id: 'cage',
    name: '빗장 있는 속 빈 새장',
    unknownName: '이름 모를 쇠살 물건',
    faces: [
      { id: 'front', name: '앞면', parts: ['latch', 'outer'] },
      { id: 'inside', name: '안쪽 들여다보기', parts: ['inner'] },
      { id: 'top', name: '윗면', parts: ['ring'] },
      { id: 'bottom', name: '밑면', parts: ['base'] },
      { id: 'site', name: '출토 맥락', parts: ['site'] },
    ],
    parts: [
      { id: 'latch', name: '빗장' },
      { id: 'outer', name: '바깥 살' },
      { id: 'inner', name: '안쪽 바닥' },
      { id: 'ring', name: '손고리' },
      { id: 'base', name: '밑판' },
      { id: 'site', name: '출토 맥락' },
    ],
    staticEvidence: [
      {
        id: 'cage.latch.form',
        partId: 'latch',
        kind: 'form',
        key: 'cage.form.latched_hollow',
        label: '형태: 빗장 있는 속 빈 새장 — 빗장은 바깥에서 걸고, 속은 비어 있다',
      },
      {
        id: 'cage.ring.form',
        partId: 'ring',
        kind: 'form',
        key: 'cage.form.ring',
        label: '형태: 위에 달린 손고리 — 들고 다니기 좋다',
      },
      {
        id: 'cage.base.material',
        partId: 'base',
        kind: 'material',
        key: 'cage.material.iron_oak',
        label: '재질: 그을린 쇠살과 참나무 밑판',
      },
    ],
  },

  plate: {
    id: 'plate',
    name: '고리 달린 청동판',
    unknownName: '이름 모를 청동 판',
    faces: [
      { id: 'front', name: '앞면', parts: ['face', 'rim'] },
      { id: 'back', name: '안쪽 면', parts: ['inner'] },
      { id: 'top', name: '윗면', parts: ['loop'] },
      { id: 'site', name: '출토 맥락', parts: ['site'] },
    ],
    parts: [
      { id: 'face', name: '판면' },
      { id: 'rim', name: '테두리' },
      { id: 'inner', name: '안쪽 면' },
      { id: 'loop', name: '고리' },
      { id: 'site', name: '출토 맥락' },
    ],
    staticEvidence: [
      {
        id: 'plate.loop.form',
        partId: 'loop',
        kind: 'form',
        key: 'plate.form.loop',
        label: '형태: 매단 청동판 — 위쪽 고리 안쪽이 닳아 있다',
      },
      {
        id: 'plate.face.form',
        partId: 'face',
        kind: 'form',
        key: 'plate.form.flat',
        label: '형태: 평평한 청동판 — 판면이 고르게 펴져 있다',
      },
      {
        id: 'plate.face.material',
        partId: 'face',
        kind: 'material',
        key: 'plate.material.bronze',
        label: '재질: 주석이 많이 섞인 청동',
      },
    ],
  },

  bowl: {
    id: 'bowl',
    name: '손잡이와 구멍 난 면이 있는 수로 그릇',
    unknownName: '이름 모를 옹기 그릇',
    faces: [
      { id: 'front', name: '앞면', parts: ['handle', 'side'] },
      { id: 'inside', name: '안쪽 들여다보기', parts: ['inner'] },
      { id: 'bottom', name: '밑면', parts: ['base'] },
      { id: 'site', name: '출토 맥락', parts: ['site'] },
    ],
    parts: [
      { id: 'handle', name: '손잡이' },
      { id: 'side', name: '구멍 난 면' },
      { id: 'inner', name: '안쪽' },
      { id: 'base', name: '밑굽' },
      { id: 'site', name: '출토 맥락' },
    ],
    staticEvidence: [
      {
        id: 'bowl.handle.form',
        partId: 'handle',
        kind: 'form',
        key: 'bowl.form.handle',
        label: '형태: 손잡이 있는 수로 그릇 — 손잡이 안쪽이 반들반들하다',
      },
      {
        id: 'bowl.side.form',
        partId: 'side',
        kind: 'form',
        key: 'bowl.form.perforated',
        label: '형태: 구멍 난 면 — 한쪽 면에 같은 크기 구멍이 촘촘하다',
      },
      {
        id: 'bowl.base.material',
        partId: 'base',
        kind: 'material',
        key: 'bowl.material.onggi',
        label: '재질: 유약 바른 옹기',
      },
    ],
  },

  brick: {
    id: 'brick',
    name: '탄 자국 벽돌',
    unknownName: '그을린 벽돌',
    faces: [
      { id: 'top', name: '윗면', parts: ['top'] },
      { id: 'east', name: '동쪽 면', parts: ['east'] },
      { id: 'north', name: '북쪽 면', parts: ['north'] },
      { id: 'west', name: '서쪽 면', parts: ['west'] },
      { id: 'site', name: '출토 맥락', parts: ['site'] },
    ],
    parts: [
      { id: 'top', name: '윗면' },
      { id: 'east', name: '동쪽 면' },
      { id: 'north', name: '북쪽 면' },
      { id: 'west', name: '서쪽 면' },
      { id: 'site', name: '출토 맥락' },
    ],
    staticEvidence: [
      {
        id: 'brick.top.material',
        partId: 'top',
        kind: 'material',
        key: 'brick.material.clay',
        label: '재질: 구운 흙벽돌',
      },
    ],
  },
};

/** 1장 표식 → 2장 탄 자국 화살이 가리키는 벽돌 면 */
export const BURN_ARROW_FACE: Record<'tri' | 'cir' | 'sq', 'east' | 'north' | 'west'> = {
  tri: 'east',
  cir: 'north',
  sq: 'west',
};

/** 흔적 키별 기본 설명(과거 행동/시험이 만든 흔적) */
export const TRACE_LABELS: Record<string, string> = {
  'soot@inner': '안쪽 살과 바닥에 번진 검은 그을음 — 심지로 문지른 결',
  'soot@outer': '바깥 살에 묻은 그을음 줄 — 안쪽은 깨끗하다',
  'dark_residue@inner': '안쪽 바닥의 차가운 무광 얼룩 — 빛을 받아도 반사하지 않는다',
  'ember_scorch@inner': '안쪽 바닥의 작은 불씨 그을림 — 깃털 모양으로 번졌다',
  'rim_strike@rim': '테두리를 따라 난 둥근 타격흔 — 같은 자리를 여러 번 친 결',
  'polish@inner': '안쪽 면의 고른 광택 — 천으로 오래 문지른 결',
  'vibration@rim': '테두리의 미세한 진동 흔적 — 녹 가루가 물결 모양으로 흩어졌다',
  'light_mark@inner': '안쪽 면 가운데 빛이 닿아 바랜 둥근 표시',
  'scale@inner': '안쪽에 고리 모양 물때 — 물을 담아 둔 높이에서 멈춘 선',
  'silt@inner': '안쪽 구멍 둘레의 고운 흙 거름 흔적',
  'burn_arrow@top': '화살 모양 탄 자국',
};
