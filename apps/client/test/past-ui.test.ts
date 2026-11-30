/**
 * 과거 화면·로비의 순수 로직 단위 테스트. [담당: 과거·로비 UI 작업자]
 * 지도 배치(이름표 겹침·경계), 행동 묶기, 방 코드 정리, 그리고 실제 엔진 시나리오에서 행동이 하나도 빠지지 않고 그려지는지.
 */
import { describe, expect, it } from 'vitest';
import { CHAPTERS, type ActionView, type ChapterId, type PastNodeView } from '@cage/game';
import {
  graphDistances,
  layoutMap,
  mapHeight,
  nodeGlyph,
  nodeStatus,
  overlapArea,
  textWidth,
  type Box,
} from '../src/screens/past/mapLayout.ts';
import { commonReason, groupActions, splitByOp } from '../src/screens/past/actionGroups.ts';
import { darknessGlyph, withRo } from '../src/screens/past/labels.ts';
import { readInvite, sanitizeCode } from '../src/screens/past/lobbyUtil.ts';
import { actionKey } from '../src/screens/past/useSender.ts';
import { buildScenarios, pastViewOf } from '../src/dev/past/scenario.ts';

function chapterNodes(id: ChapterId, position: string): { nodes: PastNodeView[]; edges: [string, string][] } {
  const def = CHAPTERS[id];
  const here = def.nodes.find((n) => n.id === position)!;
  const nodes: PastNodeView[] = def.nodes.map((n) => ({
    id: n.id,
    name: n.name,
    x: n.x,
    y: n.y,
    neighbors: [...n.neighbors],
    lighting: n.lighting,
    darkness: n.darkness ?? 0,
    here: n.id === position,
    adjacent: here.neighbors.includes(n.id),
    stand: n.stand ? { id: n.stand.id, name: n.stand.name } : null,
    features: n.features.map((tag) => ({ tag, label: tag, symbol: tag.startsWith('platform:') ? '▲' : undefined })),
    description: n.description,
  }));
  const seen = new Set<string>();
  const edges: [string, string][] = [];
  for (const n of def.nodes)
    for (const m of n.neighbors) {
      const k = [n.id, m].sort().join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      edges.push([n.id, m].sort() as [string, string]);
    }
  return { nodes, edges };
}

describe('지도 배치', () => {
  it('그래프 거리: 갱도 입구에서 발판까지 4칸', () => {
    const { nodes, edges } = chapterNodes('mine', 'entrance');
    const d = graphDistances(nodes, edges, 'entrance');
    expect(d.entrance).toBe(0);
    expect(d.tunnel).toBe(1);
    expect(d.crossroads).toBe(2);
    expect(d.plat_cir).toBe(3);
    expect(d.furnace).toBe(1);
  });

  it('글자 폭 추정: 한글은 글자 크기, 영숫자는 더 좁다', () => {
    expect(textWidth('갈림길', 10)).toBe(30);
    expect(textWidth('ab', 10)).toBeCloseTo(12);
  });

  const widths = [300, 488, 708];
  for (const id of Object.keys(CHAPTERS) as ChapterId[]) {
    for (const pos of CHAPTERS[id].nodes.map((n) => n.id)) {
      for (const w of widths) {
        it(`${id} @${pos} 폭 ${w}: 이름표가 지도 안에 있고 서로 겹치지 않는다`, () => {
          const { nodes, edges } = chapterNodes(id, pos);
          const h = mapHeight(w, w < 480 ? 740 : w > 700 ? 360 : 768);
          const L = layoutMap(nodes, edges, pos, w, h);
          const boxes: Box[] = L.nodes.map((l) => ({ x: l.label.cx - l.label.w / 2, y: l.label.top, w: l.label.w, h: l.label.h }));
          for (const b of boxes) {
            expect(b.x).toBeGreaterThanOrEqual(0);
            expect(b.y).toBeGreaterThanOrEqual(0);
            expect(b.x + b.w).toBeLessThanOrEqual(L.width + 0.01);
            expect(b.y + b.h).toBeLessThanOrEqual(L.height + 0.01);
          }
          for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++) {
              // 글자 폭은 넉넉히 추정하므로 아주 작은 겹침(모서리 몇 px)만 허용
              expect(overlapArea(boxes[i]!, boxes[j]!)).toBeLessThan(60);
            }
          // 칸 원도 화면 안
          for (const l of L.nodes) {
            expect(l.px - l.r).toBeGreaterThanOrEqual(0);
            expect(l.px + l.r).toBeLessThanOrEqual(L.width);
            expect(l.py - l.r).toBeGreaterThanOrEqual(0);
          }
        });
      }
    }
  }

  it('지도 높이: 휴대폰 세로는 크게, 가로 휴대폰은 화면 높이에 맞춰 낮게', () => {
    expect(mapHeight(328, 740)).toBeGreaterThan(280);
    expect(mapHeight(708, 360)).toBeLessThanOrEqual(240);
    expect(mapHeight(480, 768)).toBeLessThanOrEqual(420);
  });

  it('칸 상태는 글자+형상: 여기 ⌂, 어둠 ◼, 받침대 ⊓, 시설 기호', () => {
    const base: PastNodeView = {
      id: 'x',
      name: '칸',
      x: 0,
      y: 0,
      neighbors: [],
      lighting: 'dark',
      darkness: 2,
      here: true,
      adjacent: false,
      stand: { id: 's', name: '받침대' },
      features: [{ tag: 'mark', label: '표식', symbol: '●' }],
      description: '',
    };
    expect(nodeStatus(base)).toBe('⌂ 여기 · ◼◼ · ⊓ · ●');
    expect(nodeGlyph(base)).toBe('⌂');
    expect(nodeGlyph({ ...base, here: false })).toBe('●');
    expect(nodeGlyph({ ...base, here: false, features: [] })).toBe('◼');
    expect(darknessGlyph(5)).toBe('◼×5');
  });
});

function act(type: ActionView['type'], group: string, payload: Record<string, unknown>, label: string, enabled = true, reason?: string): ActionView {
  return { type, group, payload, label, enabled, ...(reason ? { reason } : {}) };
}

describe('행동 묶기', () => {
  const actions: ActionView[] = [
    act('move', 'move', { to: 'a' }, 'a로 이동'),
    act('makeTrace', 'trace', { actionId: 't' }, '문지르기'),
    act('pressGate', 'gate', {}, '발판을 밟아 관문 열기', false, '시험 중이 아니다'),
    act('useFunction', 'function', { op: 'capture', target: 'here' }, '◐ 새장을 열어 어둠 담기 → 지금 칸', false, '없다'),
    act('useFunction', 'function', { op: 'capture', target: 'b' }, '◐ 새장을 열어 어둠 담기 → 좁은 통로'),
    act('resetTrial', 'trial', {}, '시험 되감기'),
    act('advance', 'advance', {}, '다음 지층으로'),
  ];

  it('이동은 지도가 맡고, 나머지는 정해진 순서로 묶인다', () => {
    const g = groupActions(actions, 'trial');
    expect(g.map((x) => x.group)).toEqual(['advance', 'function', 'trace', 'gate', 'trial']);
    expect(g.find((x) => x.group === 'gate')!.title).toBe('관문 통과');
  });

  it('관문 단계의 advance 는 배너가 맡는다', () => {
    expect(groupActions(actions, 'gate').some((x) => x.group === 'advance')).toBe(false);
  });

  it('기능은 동작별로 나누고 버튼 글자를 대상만 남긴다(힌트 첨부)', () => {
    const fn = groupActions(actions, 'trial').find((x) => x.group === 'function')!;
    const secs = splitByOp(fn.items, {
      functionId: 'dark_contain',
      name: '어둠 담기',
      icon: '◐',
      artifactId: 'cage',
      chargeKind: 'vessel',
      hintIds: ['open', 'release'],
      rangeLabel: '',
      chargesLeft: 1,
      charges: 1,
      chargesLabel: '',
      targetsLabel: '',
      ops: [{ op: 'capture', label: '새장을 열어 어둠 담기', hint: '열면 빨려 든다' }],
    });
    expect(secs).toHaveLength(1);
    expect(secs[0]!.hint).toBe('열면 빨려 든다');
    expect(secs[0]!.items.map((i) => i.short)).toEqual(['→ 지금 칸', '→ 좁은 통로']);
    expect(secs[0]!.targeted).toBe(true);
  });

  it('대상 없는 동작은 "지금 칸(이름)에서"', () => {
    const secs = splitByOp([{ action: act('useFunction', 'function', { op: 'releaseBird' }, '✦ 빛새 놓아주기'), index: 0 }], null, '화로 방');
    expect(secs[0]!.items[0]!.short).toBe('지금 칸(화로 방)에서');
    expect(secs[0]!.targeted).toBe(false);
  });

  it('공통 비활성 이유는 하나로 줄인다', () => {
    const same = [
      { action: act('pressGate', 'gate', { choice: '1' }, '1', false, '기능 없음') },
      { action: act('pressGate', 'gate', { choice: '2' }, '2', false, '기능 없음') },
    ];
    expect(commonReason(same)).toBe('기능 없음');
    expect(commonReason([same[0]!, { action: act('pressGate', 'gate', {}, '3') }])).toBeNull();
  });

  it('전송 키: 이동은 목적지, 그 밖은 형식+내용', () => {
    expect(actionKey({ type: 'move', payload: { to: 'x' } })).toBe('move:x');
    expect(actionKey({ type: 'useFunction', payload: { op: 'capture', target: 'y' } })).toBe('useFunction:{"op":"capture","target":"y"}');
  });
});

describe('로비 도우미', () => {
  it('방 코드는 대문자 영숫자 5자로 정리', () => {
    expect(sanitizeCode('ab-c d1234')).toBe('ABCD1');
    expect(sanitizeCode('k7m')).toBe('K7M');
  });
  it('?room=CODE&role= 초대 읽기', () => {
    expect(readInvite('?room=k7m3q')).toEqual({ code: 'K7M3Q', role: null });
    expect(readInvite('?room=K7M3Q&role=future')).toEqual({ code: 'K7M3Q', role: 'future' });
    expect(readInvite('?role=king')).toEqual({ code: '', role: null });
  });
  it('조사 으로/로', () => {
    expect(withRo('통로')).toBe('통로로');
    expect(withRo('갈림길')).toBe('갈림길로');
    expect(withRo('발판')).toBe('발판으로');
  });
});

describe('실제 엔진 시나리오 → 과거 화면 행동 빠짐 없음', () => {
  const scenarios = buildScenarios();
  for (const [key, { state }] of Object.entries(scenarios)) {
    it(`${key}: 모든 행동이 지도/행동 패널/관문 배너 중 한 곳에 그려진다`, () => {
      const v = pastViewOf(state);
      const phase = v.common.chapter.phase;
      const grouped = groupActions(v.actions, phase).flatMap((g) => g.items.map((i) => i.action));
      const moves = v.actions.filter((a) => a.type === 'move');
      const banner = phase === 'gate' ? v.actions.filter((a) => a.type === 'advance') : [];
      expect(grouped.length + moves.length + banner.length).toBe(v.actions.length);
      // 이동 행동은 모두 지도 위 인접 칸을 가리킨다
      for (const m of moves) expect(v.map.nodes.find((n) => n.id === m.payload.to)?.adjacent).toBe(true);
      // 과거 뷰에 미래 전용 정보가 없다(심사서·논문 원문)
      expect(JSON.stringify(v)).not.toContain('citedEvidence');
      expect(JSON.stringify(v)).not.toContain('순간이동'); // 기각된 논문 원문이 새지 않는다
    });
  }
});
