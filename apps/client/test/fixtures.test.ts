import { describe, expect, it } from 'vitest';
import { CUT_SIZE, validStarts } from '@de/devils-edit/client-safe';
import { FIXTURE_NAMES, buildFixture } from '../src/fixtures/index';

const NOW = 1_800_000_000_000;

describe('개발용 픽스처', () => {
  it('17개 이름이 모두 있다', () => {
    expect(FIXTURE_NAMES).toHaveLength(17);
  });

  for (const name of FIXTURE_NAMES) {
    it(`${name}: 뷰 구조가 단계와 맞다`, () => {
      const { view } = buildFixture(name, NOW);
      if (name === 'home') {
        expect(view).toBeNull();
        return;
      }
      expect(view).not.toBeNull();
      const v = view!;
      expect(v.gameId).toBe('devils-edit');
      expect(v.serverNow).toBe(NOW);
      expect(v.players.some((p) => p.seatId === v.you.seatId)).toBe(true);
      if (v.phase !== 'round') return;
      const r = v.round!;
      const isRole = r.myRole !== 'juror';
      // 배심원에게는 사실표·질문 카드가 없다
      if (!isRole) expect(r.secret).toBeNull();
      const sub = { briefing: r.briefing, debate: r.debate, cut: r.cut, jury: r.jury, reveal: r.reveal }[r.stage];
      expect(sub).toBeTruthy();
      if (r.debate && r.stage === 'debate') expect(r.debate.kind).toBe(isRole ? 'role' : 'juror');
      if (r.cut) {
        expect(r.cut.kind).toBe(isRole ? 'role' : 'juror');
        if (r.cut.kind === 'role') expect(r.cut.validStarts).toEqual(validStarts(r.cut.lines));
      }
      if (r.jury?.kind === 'juror') {
        for (const c of r.jury.cards) expect(c.lines).toHaveLength(CUT_SIZE);
        // 배심원 카드 줄에는 허용 필드만
        for (const c of r.jury.cards) for (const l of c.lines) expect(Object.keys(l).sort()).toEqual(['kind', 'seq', 'speaker', 'sworn', 'text']);
      }
    });
  }

  it('사실표 문장은 모두 가짜 예시', () => {
    const { view } = buildFixture('reveal', NOW);
    for (const f of view!.round!.reveal!.facts) expect(f.text.startsWith('(예시)')).toBe(true);
  });

  it('시각은 로드 시각 기준 (타이머가 움직이도록)', () => {
    const a = buildFixture('debate-role-myturn', NOW).view!.round!.debate!;
    const b = buildFixture('debate-role-myturn', NOW + 5000).view!.round!.debate!;
    expect(a.kind === 'role' && b.kind === 'role' && b.turnDeadline - a.turnDeadline).toBe(5000);
  });
});
