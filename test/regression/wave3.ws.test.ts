/**
 * 3차 수정 회귀 — 실제 방 서버(startServer, port 0, ':memory:' SQLite) + 실제 WebSocket 두 좌석.
 * [담당: 하네스·회귀 작업자]
 *
 * 엔진 단위 테스트(packages/game-cage/test/wave3.*.test.ts)가 잡는 결함을 서버·소켓을 거친 경로로 한 번 더 본다.
 *  - RR-14  claimAll 은 1인 연습에서만: 본편 create 는 bad_request(연습 안내), 연습 claimAll 은 두 좌석 표
 *  - SA-R51 인물: 과거 지도에만 ☺ + 글자('사람은 기능의 대상이 아니다'), 행동 payload·미래 원문에는 없음
 *  - 최소 근거(§11): 작용 한 칸만 맞은 문장은 자동 채택 없이 원문을 전시 제목으로 보존 → 기각(추정 거부)
 *  - Q-1   기각된 논문 제목(금지 문장 포함)은 고착 전 유물 표시 이름이 되지 않는다
 *  - SA-R31 정설 미달 승인 심사서의 missing = [관련 출토 맥락(선택)] 한 줄, 제출 가능. 기각 심사서에는 선택 줄이 없다
 *  - §13   원문이 확정 뜻을 말하지 않으면 확정 전시 문장은 타일 조립 문장, 원문은 전시 제목으로 남는다
 * 판단은 각 좌석이 받은 뷰로만 한다(서버 상태를 들여다보지 않는다).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MISSING_CONTEXT_OPTIONAL, PERSON_LABELS, PERSON_RULE_NOTE, renderMeaning, type FutureView, type PastView } from '@cage/game';
import type { RunningServer } from '../../apps/server/src/server.ts';
import { bootServer, Duo } from '../helpers/wsDuo.ts';
import { MINE_MEANING } from '../helpers/wsRoutes.ts';
import { GAME_ID, ServerError, WsSeat } from '../helpers/wsSeat.ts';

let server: RunningServer;
beforeAll(async () => {
  server = await bootServer();
});
afterAll(async () => {
  await server?.close();
});

/** 미래 원문에 있으면 안 되는 인물 문자열(과거 지도 전용) */
const PERSON_NEEDLES = [
  'person:',
  '☺',
  PERSON_RULE_NOTE,
  ...Object.values(PERSON_LABELS).flatMap((m) => Object.values(m)),
];

function rawHits(raw: string[], needles: string[]): string[] {
  const out: string[] = [];
  for (const text of raw) for (const n of needles) if (text.includes(n)) out.push(`${n} @ ${text.slice(Math.max(0, text.indexOf(n) - 60), text.indexOf(n) + 40)}`);
  return out;
}

describe('3차 회귀 · 실제 방 서버 + WebSocket', () => {
  it('RR-14: 본편 claimAll 생성은 bad_request(연습 안내) — 연습 claimAll 은 두 좌석 표를 받는다', async () => {
    const s = await WsSeat.open(server.wsUrl);
    try {
      for (const options of [{ claimAll: true }, { claimAll: true, practice: false }]) {
        const err = await s.create(options).then(
          () => null,
          (e: unknown) => e,
        );
        expect(err, JSON.stringify(options)).toBeInstanceOf(ServerError);
        expect((err as ServerError).code).toBe('bad_request');
        expect((err as ServerError).message).toContain('연습');
      }
      const from = s.messages.length;
      s.sendRaw({ t: 'create', reqId: 'rr14-practice', gameId: GAME_ID, options: { claimAll: true, practice: true } });
      const m = await s.waitFor((x) => 'reqId' in x && (x as { reqId?: string }).reqId === 'rr14-practice', 5000, from);
      expect(m.t).toBe('created');
      const claimed = m.t === 'created' ? (m.claimed ?? []) : [];
      expect(claimed.map((c) => c.seatId).sort()).toEqual(['future', 'past']);
      expect(new Set(claimed.map((c) => c.reconnectKey)).size).toBe(2);
    } finally {
      await s.close();
    }
  });

  it('1장: 인물은 과거 지도에만 · 최소 근거 미달 문장은 자동 채택 없음 · 기각 제목은 이름 아님 · 정설 미달 missing(선택) · 확정 전시 문장 = 타일 문장', async () => {
    const d = await Duo.start(server);
    try {
      // ── SA-R51: 과거 지도 — 입구에 동료 광부(☺ + 글자), 행동 payload 에는 인물 없음
      const persons = d
        .pv()
        .map.nodes.flatMap((n) => n.features.filter((f) => f.tag.startsWith('person:')).map((f) => ({ node: n.id, ...f })));
      expect(persons.map((p) => [p.node, p.tag, p.symbol])).toEqual([['entrance', 'person:partner', '☺']]);
      expect(persons[0]!.label).toContain(PERSON_LABELS.mine['person:partner']!);
      expect(persons[0]!.label).toContain(PERSON_RULE_NOTE);
      expect(JSON.stringify(d.pv().actions.map((a) => a.payload))).not.toContain('person:');

      await d.act('past', 'makeTrace', { actionId: 'rubWickInner' });
      await d.walkTo('crossroads');
      await d.act('past', 'placeOnStand');
      await d.investigateAll('cage');
      const cageName = () => d.fv().museum.find((m) => m.id === 'cage')!;
      const unknownName = cageName().name;

      // ── 최소 근거: '넣었다'(작용) 하나만 맞은 문장 → 후보 없음·자동 채택 없음·원문은 전시 제목
      const SPARSE = '광부들은 정오의 해를 한 조각 잘라 틈에 넣었다';
      const pid = await d.draft({ rawText: SPARSE, keys: ['cage.form.latched_hollow', 'soot@inner'] });
      let p = d.paper(pid);
      expect(p.parse.unknown).toBe(true);
      expect(p.parse.candidates).toEqual([]);
      expect(p.meaning).toBeNull();
      expect(p.meaningSource).toBeNull();
      expect(p.title).toBe(SPARSE);
      p = await d.review(pid);
      expect(p.review?.verdict).toBe('rejected');
      expect(p.review?.reasons.join(' ')).toContain('추정');
      expect(p.review?.missing.some((m) => m.label === MISSING_CONTEXT_OPTIONAL), '기각 심사서에는 선택 줄이 없다').toBe(false);
      expect(d.pv().grant).toBeNull();

      // ── Q-1: 금지 문장 초안 → 기각(제의용) → 고착 전 표시 이름으로 쓰지 않는다
      const FORBIDDEN = '이 새장은 만능 열쇠였다';
      const fid = await d.draft({ rawText: FORBIDDEN, keys: ['cage.form.latched_hollow', 'soot@inner'] });
      expect(d.paper(fid).parse.forbidden.length).toBeGreaterThan(0);
      expect(d.paper(fid).title).toBe(FORBIDDEN);
      const fr = await d.review(fid);
      expect(fr.review?.verdict).toBe('rejected');
      expect(fr.status).toBe('ritual');
      expect(cageName().displayName, '기각·제의용 논문 제목은 유물 이름이 아니다').toBe(unknownName);
      expect(cageName().displayName).not.toBe(SPARSE);

      // ── SA-R31: 같은 논문을 타일로 확정, 형태+흔적만 인용(맥락 없음) → 승인·정설 아님 → missing 은 선택 한 줄, 제출 가능
      await d.draft({ paperId: pid, rawText: SPARSE, meaning: MINE_MEANING.A, keys: ['cage.form.latched_hollow', 'soot@inner'] });
      p = await d.review(pid);
      expect(p.review?.verdict).toBe('approved');
      expect(p.review?.orthodox).toBe(false);
      expect(p.review?.missing).toEqual([{ kind: 'context', label: MISSING_CONTEXT_OPTIONAL }]);
      expect(p.canSubmit).toBe(true);
      // Q-1 반대편: 심사 승인된 논문의 제목은 고착 전 표시 이름이 된다
      expect(cageName().displayName).toBe(SPARSE);
      await d.submit(pid);
      expect(d.pv().grant?.functionId).toBe('dark_contain');

      // 과거: 갈림길 어둠을 담아 표식을 드러내고 같은 기호 발판에서 관문
      await d.useFn('capture', 'crossroads');
      const mark = d.revealed('mark');
      expect(mark).toBeTruthy();
      const plat = d.pv().map.nodes.find((n) => n.features.some((f) => f.tag.startsWith('platform:') && f.symbol === mark!.symbol))!;
      await d.walkTo(plat.id);
      await d.act('past', 'pressGate', {});
      expect(d.phase()).toBe('gate');
      await d.future.waitVersion(d.version());

      // ── §13: 원문이 확정 뜻을 말하지 않음 → 확정 전시 문장은 타일 조립 문장, 원문은 전시 제목
      const fixed = d.fv().exhibits.filter((x) => x.status === 'fixed');
      expect(fixed).toHaveLength(1);
      expect(fixed[0]!.text).toBe(renderMeaning(MINE_MEANING.A));
      expect(fixed[0]!.text).not.toBe(SPARSE);
      expect(fixed[0]!.title).toBe(SPARSE);
      // 금지 문장 제의용 전시는 원문 그대로(뜻 없음) — 게임 상태와 무관한 전시 문구
      const ritual = d.fv().exhibits.find((x) => x.paperId === fid);
      expect(ritual?.status).toBe('ritual');

      // ── SA-R51 정보 분리: 미래가 받은 원문 어디에도 인물이 없다(과거 원문에는 있다 — 음성 대조)
      const futureRaw = d.sockets.future.flatMap((s) => s.raw);
      const pastRaw = d.sockets.past.flatMap((s) => s.raw);
      expect(rawHits(futureRaw, PERSON_NEEDLES)).toEqual([]);
      expect(rawHits(pastRaw, PERSON_NEEDLES).length).toBeGreaterThan(0);
      expect((d.fv() as FutureView).role).toBe('future');
      expect((d.pv() as PastView).role).toBe('past');
    } finally {
      await d.close();
    }
  });
});
