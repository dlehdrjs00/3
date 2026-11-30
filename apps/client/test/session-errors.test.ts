/**
 * 세션 오류 처리 — 방이 사라진 좌석 표 정리, 오류 문구, '나가기' 뒤 닫힘 거절, 닫힘 안내 문장. [담당: 클라이언트·UX]
 *
 *  1) 순수 함수: errText(새 코드 rate_limited·disconnected), sendFailureText(토스트를 띄울지·무엇을),
 *     closedNote / connAnnouncement(방이 사라졌으면 '이어하기' 대신 새 방 안내).
 *  2) 실제 방 서버(메모리 DB) + 실제 RoomClient(Node 전역 WebSocket)로 세션 저장소를 돌린다.
 *     - 좌석에 앉은 뒤 서버가 빈 DB 로 다시 켜지면: 자동 복귀가 room_not_found → 저장된 좌석 표가 지워지고,
 *       마지막 오류 코드가 남아 닫힘 안내가 '방이 사라졌습니다'로 바뀐다.
 *     - 연결이 끊긴 동안 보낸 명령은 '나가기'(close) 로 'closed' 거절되지만 토스트를 띄우지 않는다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../../server/src/server.ts';
import { actions, errText, forgetTicket, getSession, sendFailureText } from '../src/state/session.ts';
import { ROOM_GONE_CODES, closedNote, connAnnouncement, isRoomGone } from '../src/ui/announce.ts';

const GONE_PHRASE = '방이 사라졌습니다 — 로비로 나가 새 방을 만드세요';

describe('오류 문구 (errText)', () => {
  it('rate_limited · disconnected 를 한국어 안내로 바꾼다', () => {
    expect(errText({ code: 'rate_limited', message: 'x' })).toBe('틀린 방 코드를 너무 많이 넣었습니다. 1분 뒤 다시 시도하세요.');
    // RoomClient 는 결과를 모르는 입장 시도의 nonce 를 같은 탭 메모리에 5분 보관한다 → 같은 방 코드·같은 역할로 다시 들어오면 자리를 되찾는다
    expect(errText({ code: 'disconnected', message: 'x' })).toBe(
      '응답을 받기 전에 연결이 끊겼습니다. 같은 방 코드·같은 역할로 다시 입장하면 5분 안에는 자리를 되찾습니다.',
    );
  });
  it('모르는 코드는 서버 메시지, 그것도 없으면 기본 문구', () => {
    expect(errText({ code: 'weird', message: '서버가 말한 것' })).toBe('서버가 말한 것');
    expect(errText({})).toBe('알 수 없는 오류');
  });
});

describe('방이 사라진 오류 코드', () => {
  it('bad_reconnect_key · room_not_found · room_expired 셋만 해당', () => {
    expect([...ROOM_GONE_CODES].sort()).toEqual(['bad_reconnect_key', 'room_expired', 'room_not_found']);
    for (const c of ROOM_GONE_CODES) expect(isRoomGone(c)).toBe(true);
    for (const c of ['internal', 'closed', 'disconnected', 'seat_taken', 'rate_limited', undefined, null, '']) expect(isRoomGone(c)).toBe(false);
  });
});

describe('닫힘 안내 (closedNote · connAnnouncement)', () => {
  it('보통 닫힘은 이어하기로 돌아올 수 있다고 안내한다', () => {
    expect(closedNote(undefined)).toMatch(/이어하기/);
    expect(closedNote('internal')).toMatch(/이어하기/);
    expect(connAnnouncement('open', 'closed')).toEqual({ text: expect.stringMatching(/이어하기/), urgent: true });
  });
  it('방이 사라진 닫힘은 이어하기를 권하지 않고 새 방을 만들라고 한다', () => {
    for (const c of ROOM_GONE_CODES) {
      const t = closedNote(c);
      expect(t).toContain(GONE_PHRASE);
      expect(t).not.toMatch(/이어하기/);
      const a = connAnnouncement('reconnecting', 'closed', c);
      expect(a?.urgent).toBe(true);
      expect(a?.text).toContain(GONE_PHRASE);
      expect(a?.text).not.toMatch(/이어하기/);
    }
  });
  it('방이 사라졌을 때 낭독 알림 한 문장은 합니다체로 통일한다(해라체 \'닫혔다\'와 섞지 않는다)', () => {
    for (const c of ROOM_GONE_CODES) {
      const t = connAnnouncement('open', 'closed', c)!.text;
      expect(t.startsWith('연결이 닫혔습니다 — ')).toBe(true);
      expect(t).not.toMatch(/닫혔다|끊겼다|있다\.|없다\./);
      expect(t).toContain(GONE_PHRASE);
    }
  });
  it('기호와 함께 쓰일 문장은 코드별 이유를 글자로 담는다', () => {
    expect(closedNote('room_expired')).toMatch(/보관 기한/);
    expect(closedNote('bad_reconnect_key')).toMatch(/재접속 키/);
    expect(closedNote('room_not_found')).toMatch(/서버에 이 방이 없/);
  });
});

describe('명령 실패 토스트 (sendFailureText)', () => {
  it("'나가기'로 닫은 뒤 끝나는 'closed' 거절은 토스트를 띄우지 않는다", () => {
    expect(sendFailureText({ code: 'closed', message: '연결을 닫았습니다.' }, { userClosed: true })).toBeNull();
  });
  it("방이 사라진 뒤의 'closed' 거절은 '방이 사라졌습니다'로 알린다", () => {
    const t = sendFailureText({ code: 'closed', message: '연결을 닫았습니다.' }, { userClosed: false, lastErrorCode: 'room_not_found' });
    expect(t).toContain(GONE_PHRASE);
  });
  it('이미 오류 알림으로 알린 방-사라짐 거절은 두 번 띄우지 않는다', () => {
    expect(sendFailureText({ code: 'room_not_found', message: 'x' }, { userClosed: false, lastErrorCode: 'room_not_found' })).toBeNull();
  });
  it('그 밖의 거절은 errText 문구', () => {
    expect(sendFailureText({ code: 'disconnected', message: 'x' }, { userClosed: false })).toBe(errText({ code: 'disconnected' }));
    expect(sendFailureText({ code: 'closed', message: '연결을 닫았습니다.' }, { userClosed: false })).toBe('연결을 닫았습니다.');
  });
});

// ── 실제 서버 + 실제 RoomClient ────────────────────────────────

function until(pred: () => boolean, ms = 8000, label = '조건'): Promise<void> {
  const t0 = performance.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (pred()) return resolve();
      if (performance.now() - t0 > ms) return reject(new Error(`${label}: ${ms}ms 안에 이루어지지 않았다`));
      setTimeout(tick, 25);
    };
    tick();
  });
}

describe('세션 저장소 + 실제 방 서버', () => {
  let server: RunningServer | null = null;
  let port = 0;
  const g = globalThis as { location?: unknown };
  const hadLocation = 'location' in g;

  const pointAt = (p: number) => {
    g.location = { search: `?ws=${encodeURIComponent(`ws://127.0.0.1:${p}/ws`)}`, protocol: 'http:', host: `127.0.0.1:${p}` };
  };

  beforeAll(async () => {
    server = await startServer({ port: 0, host: '127.0.0.1', quiet: true, guessLimit: false });
    port = server.port;
    pointAt(port);
  });
  afterEach(() => {
    actions.leave();
    for (const t of [...getSession().savedTickets]) forgetTicket(t);
  });
  afterAll(async () => {
    actions.leave();
    await server?.close();
    if (!hadLocation) delete g.location;
  });

  it('좌석에 앉은 뒤 서버가 빈 DB 로 다시 켜지면: 좌석 표를 지우고 닫힘 안내를 "방이 사라졌습니다"로 바꾼다', async () => {
    await actions.createAndJoin('past');
    const s0 = getSession();
    expect(s0.mode).toBe('seat');
    expect(s0.savedTickets).toHaveLength(1);
    const code = s0.roomCode;

    // 서버를 끄고 같은 포트에 빈 메모리 DB 로 다시 켠다 → 자동 복귀가 room_not_found
    await server!.close();
    server = await startServer({ port, host: '127.0.0.1', quiet: true, guessLimit: false });
    await until(() => getSession().conn.past === 'closed', 10000, '연결이 closed 로 바뀜');

    const s = getSession();
    expect(s.lastErrorCode.past).toBe('room_not_found');
    expect(s.savedTickets.find((t) => t.roomCode === code)).toBeUndefined();
    expect(closedNote(s.lastErrorCode.past)).toContain(GONE_PHRASE);
    // 알림 토스트는 한 번(방이 사라졌다는 안내)
    const bad = s.toasts.filter((t) => t.tone === 'bad');
    expect(bad).toHaveLength(1);
    expect(bad[0]!.text).toContain(GONE_PHRASE);

    // 그 뒤 버튼을 누르면(닫힌 클라이언트) '연결을 닫았습니다'가 아니라 방이 사라졌다고 알린다
    const before = getSession().toasts.length;
    const r = await actions.send('move', { to: 'tunnel' });
    expect(r).toBeNull();
    const after = getSession().toasts.slice(before);
    expect(after.map((t) => t.text).join(' ')).toContain(GONE_PHRASE);
    expect(after.map((t) => t.text).join(' ')).not.toContain('연결을 닫았습니다');
  }, 20000);

  it("연결이 끊긴 동안 보낸 명령은 '나가기' 뒤 'closed' 로 끝나도 토스트를 띄우지 않는다", async () => {
    await actions.createAndJoin('past');
    expect(getSession().mode).toBe('seat');
    await server!.close();
    try {
      await until(() => getSession().conn.past === 'reconnecting', 5000, '다시 연결 중');
      const pending = actions.send('move', { to: 'tunnel' });
      const before = getSession().toasts.length;
      actions.leave();
      const r = await pending;
      expect(r).toBeNull();
      expect(getSession().mode).toBe('lobby');
      expect(getSession().toasts.slice(before)).toEqual([]);
    } finally {
      server = await startServer({ port, host: '127.0.0.1', quiet: true, guessLimit: false });
    }
  }, 20000);

  it('로비 이어하기가 방이 사라져 실패하면 그 좌석 표도 지운다', async () => {
    await actions.createAndJoin('future');
    const ticket = getSession().savedTickets[0]!;
    actions.leave();
    await server!.close();
    server = await startServer({ port, host: '127.0.0.1', quiet: true, guessLimit: false });
    await actions.resume(ticket);
    const s = getSession();
    expect(s.mode).toBe('lobby');
    expect(s.lobbyError).toMatch(/그런 방|방이 사라졌습니다/);
    expect(s.savedTickets.find((t) => t.roomId === ticket.roomId)).toBeUndefined();
  }, 20000);
});
