/**
 * [보안] 입력 악용 — 실서버(createServerApp, 포트 0) WebSocket
 *
 *  - payload/봉투/최상위의 __proto__·constructor·prototype 키 (원시 JSON으로 보내야 실제 키가 생긴다)
 *  - 아주 큰 수·Infinity(1e400)·음수·소수 turnIndex/start/expectedVersion, 문자열 대신 배열/객체
 *  - 16KB 경계·64KB 근처 메시지, 잘못된 JSON, 이진 프레임
 *  - 초당 수백 메시지(속도 제한), 같은 commandId를 다른 type/payload로 재전송(처음 영수증 그대로)
 *  - 닉네임·자유 줄에 HTML/스크립트·제어문자·RTL·결합 문자 폭탄
 *
 * 알려진 결함은 it.fails로 "기대(안전한 동작)"를 적어 두었다 — 제품이 고쳐지면 it.fails가 실패하므로 it으로 바꾼다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_MESSAGE_BYTES } from '@de/room-core/contract';
import { startSecServer, type SecServer } from './helpers/server';
import { GAME_ID, Table, newCommandId, newReqId } from './helpers/table';
import { SecClient, type Msg } from './helpers/ws-client';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitUntil(pred: () => boolean, timeoutMs = 5_000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeoutMs) throw new Error('조건 대기 시간 초과');
    await sleep(20);
  }
}

/** 원시 JSON 문자열로 명령을 보낸다(payloadJson은 JSON 텍스트 조각) */
function rawCommand(table: Table, seatLabel: string, type: string, payloadJson: string, commandId = newCommandId(), extraEnvelopeJson = ''): string {
  const seat = table.seats.find((s) => s.label === seatLabel)!;
  const env = `{"gameId":"${GAME_ID}","roomId":"${seat.roomId}","commandId":"${commandId}","expectedVersion":${table.version()},"type":"${type}","payload":${payloadJson}${extraEnvelopeJson}}`;
  seat.client.send(`{"t":"command","envelope":${env}}`);
  return commandId;
}

async function receiptOf(table: Table, seatLabel: string, commandId: string): Promise<Msg> {
  const seat = table.seats.find((s) => s.label === seatLabel)!;
  const m = await seat.client.waitFor((x) => x.t === 'receipt' && x.receipt.commandId === commandId.slice(0, 64));
  await table.settle();
  return m.receipt;
}

describe('[보안] 입력 악용 (형식·크기·프로토타입)', () => {
  let server: SecServer;
  let table: Table;

  beforeAll(async () => {
    server = await startSecServer();
    table = await Table.open(server, ['방장', '둘째', '셋째']);
  });
  afterAll(async () => {
    for (const s of table?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
  });

  it('payload·봉투·최상위의 __proto__ / constructor / prototype 키 → 거절, Object.prototype 오염 없음, 서버 정상', async () => {
    const payloads = [
      '{"__proto__":{"polluted":"yes","rounds":1}}',
      '{"rounds":2,"__proto__":{"polluted":"yes"}}',
      '{"constructor":{"prototype":{"polluted":"yes"}}}',
      '{"rounds":2,"constructor":{"prototype":{"polluted":"yes"}}}',
      '{"prototype":{"polluted":"yes"},"rounds":2}',
    ];
    for (const p of payloads) {
      const id = rawCommand(table, 'p0', 'setRounds', p);
      const r = await receiptOf(table, 'p0', id);
      expect(r, p).toMatchObject({ status: 'rejected', code: 'bad-payload' });
    }
    // 봉투 자체를 __proto__ 뒤에 숨김 → 봉투 필드 없음으로 처리
    const host = table.host;
    host.client.send(`{"t":"command","envelope":{"__proto__":{"gameId":"${GAME_ID}","roomId":"${host.roomId}","commandId":"protoenv1","expectedVersion":${table.version()},"type":"setRounds","payload":{"rounds":1}}}}`);
    expect((await host.client.waitFor((m) => m.t === 'receipt')).receipt).toMatchObject({ status: 'rejected', code: 'wrong-room' });
    // 최상위 __proto__로 t를 바꾸려는 시도
    host.client.send('{"__proto__":{"t":"ping"},"clientTime":1}');
    expect(await host.client.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'bad-message' });
    // (같은 연결에서 create를 보내면 기존 세션이 정리되므로 별도 연결로)
    const side = await SecClient.connect(server.url, 'side');
    side.send(`{"t":"create","reqId":"pp1","gameId":"${GAME_ID}","nickname":{"__proto__":{"length":1}}}`);
    expect(await side.waitFor((m) => m.t === 'join-error' && m.reqId === 'pp1')).toMatchObject({ code: 'bad-nickname' });
    await side.close();
    // type 이름이 Object.prototype 멤버
    for (const type of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '__defineGetter__']) {
      const id = rawCommand(table, 'p1', type, '{}');
      expect(await receiptOf(table, 'p1', id), type).toMatchObject({ status: 'rejected', code: 'unknown-command' });
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(table.state().settings.rounds).toBe(3);
    expect(server.log.lines.filter((l) => l.startsWith('error'))).toEqual([]);
  });

  it('expectedVersion: 문자열·소수·1e400(Infinity)·null·배열 → bad-envelope(저장 안 함), 음수/2^53+1 → stale', async () => {
    const host = table.host;
    for (const ev of ['"1"', '1.5', '1e400', 'null', '[1]', '{"valueOf":1}', 'true']) {
      const id = newCommandId();
      host.client.send(`{"t":"command","envelope":{"gameId":"${GAME_ID}","roomId":"${host.roomId}","commandId":"${id}","expectedVersion":${ev},"type":"setRounds","payload":{"rounds":1}}}`);
      expect(await receiptOf(table, 'p0', id), ev).toMatchObject({ status: 'rejected', code: 'bad-envelope' });
    }
    for (const ev of ['-1', '9007199254740993', '0']) {
      const id = newCommandId();
      host.client.send(`{"t":"command","envelope":{"gameId":"${GAME_ID}","roomId":"${host.roomId}","commandId":"${id}","expectedVersion":${ev},"type":"setRounds","payload":{"rounds":1}}}`);
      expect(await receiptOf(table, 'p0', id), ev).toMatchObject({ status: 'stale' });
    }
    expect(table.state().settings.rounds).toBe(3);
  });

  it('commandId: 빈 값·65자·경로·한글·공백·10KB·숫자 → bad-envelope, 영수증 echo는 64자 이하', async () => {
    const host = table.host;
    for (const cid of ['', 'a'.repeat(65), '../../x', '명령', 'a b', 'x'.repeat(10_000), "a'--"]) {
      host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: host.roomId, commandId: cid, expectedVersion: table.version(), type: 'setRounds', payload: { rounds: 1 } } });
      const r = (await host.client.waitFor((m) => m.t === 'receipt')).receipt;
      expect(r, cid.slice(0, 20)).toMatchObject({ status: 'rejected', code: 'bad-envelope' });
      expect(r.commandId.length).toBeLessThanOrEqual(64);
    }
    host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: host.roomId, commandId: 12345, expectedVersion: table.version(), type: 'setRounds', payload: { rounds: 1 } } });
    expect((await host.client.waitFor((m) => m.t === 'receipt')).receipt).toMatchObject({ code: 'bad-envelope' });
    host.client.send({ t: 'command' });
    expect((await host.client.waitFor((m) => m.t === 'receipt')).receipt).toMatchObject({ code: 'bad-envelope' });
    host.client.send({ t: 'command', envelope: 'string' });
    expect((await host.client.waitFor((m) => m.t === 'receipt')).receipt).toMatchObject({ code: 'bad-envelope' });
    host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: host.roomId, commandId: newCommandId(), expectedVersion: table.version(), type: 'x'.repeat(41), payload: {} } });
    expect((await host.client.waitFor((m) => m.t === 'receipt')).receipt).toMatchObject({ code: 'bad-envelope' });
    expect(table.state().settings.rounds).toBe(3);
  });

  it('setRounds: 1e400·-1·0·1.5·1e308·"3"·[3]·{} → 거절, 값 불변', async () => {
    for (const v of ['1e400', '-1', '0', '1.5', '1e308', '"3"', '[3]', '{}', 'null', '-0', '9', '2e0x']) {
      const id = rawCommand(table, 'p0', 'setRounds', `{"rounds":${v}}`);
      if (v === '2e0x') {
        expect(await table.host.client.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'bad-json' });
        continue;
      }
      const r = await receiptOf(table, 'p0', id);
      expect(r.status, v).toBe('rejected');
      expect(['bad-payload', 'bad-rounds']).toContain(r.code);
    }
    expect(table.state().settings.rounds).toBe(3);
  });

  it('공방: turnIndex·lines·줄 형식 악용 → 전부 거절, 줄·토큰 불변', async () => {
    await table.startGame();
    await table.readyBoth();
    await table.openTurn(0);
    const A = table.seatOfRole('A');
    const good = table.linesFor(0, ['question']);
    const before = JSON.stringify(table.state().round!.debate);
    const lab = A.label;
    const goodJson = JSON.stringify(good);
    const bad: string[] = [
      `{"turnIndex":1e400,"lines":${goodJson}}`,
      `{"turnIndex":-1,"lines":${goodJson}}`,
      `{"turnIndex":0.5,"lines":${goodJson}}`,
      `{"turnIndex":-0.0000001,"lines":${goodJson}}`,
      `{"turnIndex":9007199254740993,"lines":${goodJson}}`,
      `{"turnIndex":"0","lines":${goodJson}}`,
      `{"turnIndex":[0],"lines":${goodJson}}`,
      `{"turnIndex":null,"lines":${goodJson}}`,
      `{"turnIndex":0,"lines":"question"}`,
      `{"turnIndex":0,"lines":{"0":${JSON.stringify(good[0])},"length":1}}`,
      `{"turnIndex":0,"lines":[]}`,
      `{"turnIndex":0,"lines":[${JSON.stringify(good[0])},${JSON.stringify(good[0])},${JSON.stringify(good[0])}]}`,
      `{"turnIndex":0,"lines":[{"kind":"question","questionId":["x"]}]}`,
      `{"turnIndex":0,"lines":[{"kind":"question","questionId":"__proto__"}]}`,
      `{"turnIndex":0,"lines":[{"kind":"question","questionId":"constructor"}]}`,
      `{"turnIndex":0,"lines":[{"kind":"free","text":["배열"]}]}`,
      `{"turnIndex":0,"lines":[{"kind":"free","text":{"toString":"x"}}]}`,
      `{"turnIndex":0,"lines":[{"kind":"free","text":12345}]}`,
      `{"turnIndex":0,"lines":[{"kind":"answer","text":"응"}]}`,
      `{"turnIndex":0,"lines":[{"kind":"silence"}]}`,
      `{"turnIndex":0,"lines":[{"kind":"question","questionId":"${(good[0] as { questionId: string }).questionId}","answersSeq":1}]}`,
      `{"turnIndex":0,"lines":[{"kind":"question","questionId":"${(good[0] as { questionId: string }).questionId}","__proto__":{"kind":"free"}}]}`,
      `{"turnIndex":0,"lines":[null]}`,
      `{"turnIndex":0,"lines":${goodJson},"__proto__":{"x":1}}`,
    ];
    for (const p of bad) {
      const id = rawCommand(table, lab, 'submitTurn', p);
      const r = await receiptOf(table, lab, id);
      expect(r.status, p).toBe('rejected');
    }
    expect(JSON.stringify(table.state().round!.debate)).toBe(before);
    // 대조: 같은 턴의 정상 묶음은 통과
    const id = rawCommand(table, lab, 'submitTurn', `{"turnIndex":0,"lines":${goodJson}}`);
    expect((await receiptOf(table, lab, id)).status).toBe('accepted');
  });

  it('같은 commandId를 다른 type/payload·다른 expectedVersion으로 재전송 → 처음 영수증 그대로(duplicate), 두 번째 의도는 실행 안 됨', async () => {
    await table.openTurn(1);
    const B = table.seatOfRole('B');
    const id = newCommandId();
    const first = await table.cmd(B, 'submitTurn', { turnIndex: 1, lines: table.linesFor(1, ['answer']) }, { commandId: id });
    expect(first.status).toBe('accepted');
    const linesAfter = table.state().round!.debate!.lines.length;
    const v = table.version();
    for (const [type, payload, ev] of [
      ['forfeit', {}, v],
      ['submitTurn', { turnIndex: 1, lines: [{ kind: 'free', text: '바꿔치기' }] }, v],
      ['submitTurn', { turnIndex: 1, lines: table.linesFor(1, ['answer']) }, 0],
      ['nonexistent', null, 999],
    ] as const) {
      const r = await table.cmd(B, type, payload, { commandId: id, expectedVersion: ev });
      expect(r).toMatchObject({ commandId: id, status: 'accepted', version: first.version, duplicate: true });
      expect(r.result).toEqual(first.result);
    }
    expect(table.version()).toBe(v);
    expect(table.state().round!.debate!.lines.length).toBe(linesAfter);
    expect(table.state().round!.status).toBe('live');
    // 다른 좌석이 같은 commandId를 쓰면 그 좌석의 새 명령으로 처리(남의 영수증을 받지 않음)
    const J = table.seatOfRole('J1');
    const rj = await table.cmd(J, 'forfeit', {}, { commandId: id });
    expect(rj).toMatchObject({ status: 'rejected', code: 'not-a-role' });
    expect(rj.duplicate).toBeUndefined();
    expect(rj.result).toBeUndefined();
  });

  it('메시지 크기: 16KB 이하 처리, 16KB+1~64KB → too-large(연결 유지), 64KB 초과 → 연결 종료(1009), 서버는 계속 응답', async () => {
    const c = await SecClient.connect(server.url, 'size');
    const pad = (n: number) => `{"t":"ping","clientTime":7,"pad":"${'x'.repeat(n - '{"t":"ping","clientTime":7,"pad":""}'.length)}"}`;
    c.send(pad(MAX_MESSAGE_BYTES));
    expect(await c.waitFor((m) => m.t === 'pong' && m.clientTime === 7)).toBeTruthy();
    for (const n of [MAX_MESSAGE_BYTES + 1, 32 * 1024, 60 * 1024, 64 * 1024]) {
      c.send(pad(n));
      expect(await c.waitFor((m) => m.t === 'error'), String(n)).toMatchObject({ code: 'too-large' });
    }
    // 한글(3바이트) 16KB 경계: 문자 수가 아니라 바이트로 센다
    c.send(`{"t":"ping","clientTime":8,"pad":"${'가'.repeat(5_500)}"}`);
    expect(await c.waitFor((m) => m.t === 'error')).toMatchObject({ code: 'too-large' });
    expect(c.isClosed).toBe(false);
    c.send(pad(64 * 1024 + 1));
    const closed = await c.closed;
    expect(closed.code).toBe(1009);
    const d = await SecClient.connect(server.url, 'after');
    await d.settle();
    await d.close();
  });

  it('잘못된 JSON·형식: 빈 문자열·{·null·[]·"x"·1·이진·t 숫자·알 수 없는 t·reqId 객체 → error, 연결 유지', async () => {
    const c = await SecClient.connect(server.url, 'badjson');
    const cases: Array<[string | Buffer, string]> = [
      ['', 'bad-json'],
      ['{', 'bad-json'],
      ['{"t":"ping",}', 'bad-json'],
      ['null', 'bad-message'],
      ['[]', 'bad-message'],
      ['"ping"', 'bad-message'],
      ['1', 'bad-message'],
      ['{"t":5}', 'bad-message'],
      ['{"t":"nope"}', 'bad-message'],
      ['{"t":"create","reqId":{"x":1},"gameId":"devils-edit","nickname":"가"}', 'bad-message'],
      ['{"t":"create","reqId":"' + 'r'.repeat(129) + '","gameId":"devils-edit","nickname":"가"}', 'bad-message'],
      ['\u{FEFF}{"t":"ping","clientTime":1}', 'bad-json'],
      [Buffer.from([0xff, 0xfe, 0x00]), 'bad-message'],
    ];
    for (const [payload, code] of cases) {
      if (Buffer.isBuffer(payload)) c.sendBinary(payload);
      else c.send(payload);
      expect(await c.waitFor((m) => m.t === 'error'), String(payload).slice(0, 30)).toMatchObject({ code });
    }
    expect(c.isClosed).toBe(false);
    c.send({ t: 'ping', clientTime: 'abc' });
    expect(await c.waitFor((m) => m.t === 'pong')).toMatchObject({ clientTime: 0 });
    c.send({ t: 'create', reqId: 'nn', gameId: { x: 1 }, nickname: '가' });
    expect(await c.waitFor((m) => m.t === 'join-error' && m.reqId === 'nn')).toMatchObject({ code: 'bad-request' });
    c.send({ t: 'join', reqId: 'jj', gameId: GAME_ID, roomCode: ['ABCD'], nickname: '가' });
    expect(await c.waitFor((m) => m.t === 'join-error' && m.reqId === 'jj')).toMatchObject({ code: 'room-not-found' });
    c.send({ t: 'resume', reqId: 'rr', gameId: GAME_ID, roomId: { a: 1 }, seatId: 3, reconnectKey: null });
    expect(await c.waitFor((m) => m.t === 'join-error' && m.reqId === 'rr')).toMatchObject({ code: 'bad-request' });
    await c.close();
    expect(server.log.lines.filter((l) => l.startsWith('error'))).toEqual([]);
  });
});

describe('[보안] 닉네임·자유 줄 텍스트 악용', () => {
  let server: SecServer;
  let table: Table;
  const conns: SecClient[] = [];

  beforeAll(async () => {
    server = await startSecServer();
    table = await Table.open(server, ['<img src=x>', '<b>굵게</b>', '"\'><s>']);
  });
  afterAll(async () => {
    for (const c of conns) await c.close();
    for (const s of table?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
  });

  async function tryNick(nickname: unknown): Promise<Msg> {
    const c = await SecClient.connect(server.url, 'nick');
    conns.push(c);
    const reqId = newReqId();
    c.send({ t: 'create', reqId, gameId: GAME_ID, nickname });
    const m = await c.waitFor((x) => (x.t === 'joined' || x.t === 'join-error') && x.reqId === reqId);
    await c.close();
    return m;
  }

  it('HTML 닉네임은 서버가 바꾸지 않고 텍스트 그대로 저장·전달한다(렌더링 안전은 클라이언트 몫 — xss-browser 시험)', () => {
    const v = table.viewOf(table.host);
    expect(v.players.map((p) => p.nickname)).toEqual(['<img src=x>', '<b>굵게</b>', '"\'><s>']);
  });

  it('스크립트 페이로드 닉네임 <img src=x onerror=alert(1)> 는 길이(12자) 초과로 거절', async () => {
    expect(await tryNick('<img src=x onerror=alert(1)>')).toMatchObject({ t: 'join-error', code: 'bad-nickname' });
    expect(await tryNick('<svg onload=alert(1)>')).toMatchObject({ t: 'join-error', code: 'bad-nickname' });
  });

  it('닉네임 제어문자·서식문자(RTL 덮어쓰기·너비 없는 공백·BOM·태그 문자)·줄바꿈 → bad-nickname', async () => {
    const bad = [
      'a\u{0}b',
      'a\u{7}b',
      '\u{1B}[31m빨강',
      'a\u{7F}',
      'a\u{85}b',
      '\u{202E}gnp.exe',
      'ab\u{200F}',
      '\u{2066}x\u{2069}',
      'a\u{200B}b',
      'a\u{FEFF}b',
      'a\u{2028}b',
      'a\u{E0041}',
      '가\n나',
      '\u{3164}',
      '   ',
      '',
    ];
    for (const n of bad) expect(await tryNick(n), JSON.stringify(n)).toMatchObject({ t: 'join-error', code: 'bad-nickname' });
    // 앞뒤 BOM(U+FEFF)은 trim이 지워서 보이는 글자만 남는다(숨은 문자가 저장되지 않음)
    const trimmed = await tryNick('\u{FEFF}가\u{FEFF}');
    expect(trimmed.t).toBe('joined');
    expect(trimmed.result.view.you.nickname).toBe('가');
  });

  it('닉네임 결합 문자 폭탄: 300개 → 거절, 아주 긴 문자열(64KB 이내) → 거절', async () => {
    expect(await tryNick('a' + '\u{301}'.repeat(300))).toMatchObject({ code: 'bad-nickname' });
    expect(await tryNick('가'.repeat(4_000))).toMatchObject({ code: 'bad-nickname' });
  });

  it('닉네임 한 글자에 결합 문자를 과하게 붙이면 거절(한 글자 8 코드 포인트 상한), 적당한 결합(7개)은 통과', async () => {
    expect(await tryNick('a' + '\u{301}'.repeat(95))).toMatchObject({ t: 'join-error', code: 'bad-nickname' });
    expect(await tryNick('a' + '\u{301}'.repeat(7))).toMatchObject({ t: 'joined' });
  });

  it('자유 줄: <img onerror> 페이로드는 15자 초과로 거절, <svg onload=x>(14자)는 텍스트 그대로 확정', async () => {
    await table.startGame();
    await table.readyBoth();
    await table.openTurn(0);
    const A = table.seatOfRole('A');
    const q = table.linesFor(0, ['question'])[0];
    const r1 = await table.cmd(A, 'submitTurn', { turnIndex: 0, lines: [q, { kind: 'free', text: '<img src=x onerror=alert(1)>' }] });
    expect(r1).toMatchObject({ status: 'rejected', code: 'text-too-long' });
    const r2 = await table.cmd(A, 'submitTurn', { turnIndex: 0, lines: [q, { kind: 'free', text: '<svg onload=x>' }] });
    expect(r2.status).toBe('accepted');
    const last = table.state().round!.debate!.lines.at(-1)!;
    expect(last).toMatchObject({ kind: 'free', text: '<svg onload=x>', sworn: false });
  });

  it('자유 줄: 제어문자·RTL 덮어쓰기·너비 없는 문자·줄바꿈 → 거절 (턴 1, B)', async () => {
    await table.openTurn(1);
    const B = table.seatOfRole('B');
    const cases: Array<[string, string]> = [
      ['응\u{0}', 'text-control-char'],
      ['\u{202E}니아', 'text-control-char'],
      ['\u{2067}응\u{2069}', 'text-control-char'],
      ['응\u{200B}', 'text-control-char'],
      ['응\u{200D}응', 'text-control-char'],
      ['\u{FEFF}응', 'text-control-char'],
      ['응\u{E0041}', 'text-control-char'],
      ['\u{3164}', 'text-control-char'],
      ['응\n아니', 'text-newline'],
      ['응\u{2028}아니', 'text-newline'],
      ['  ', 'text-empty'],
      ['가'.repeat(16), 'text-too-long'],
    ];
    const ans = { kind: 'answer' };
    for (const [text, code] of cases) {
      const r = await table.cmd(B, 'submitTurn', { turnIndex: 1, lines: [ans, { kind: 'free', text }] });
      expect(r, JSON.stringify(text)).toMatchObject({ status: 'rejected', code });
    }
  });

  it('자유 줄 결합 문자 폭탄(한 글자 + U+0301 × 5000, 약 10KB)은 거절된다 (검수 발견 major 수정: text-malformed)', async () => {
    const B = table.seatOfRole('B');
    const bomb = '응' + '\u{301}'.repeat(5_000);
    const r = await table.cmd(B, 'submitTurn', { turnIndex: 1, lines: [{ kind: 'answer' }, { kind: 'free', text: bomb }] });
    if (r.status === 'accepted') {
      // 영향 기록: 확정된 줄 크기와 상대 배역이 받은 state 크기
      const line = table.state().round!.debate!.lines.at(-1)!;
      const A = table.seatOfRole('A');
      const biggest = Math.max(...A.messages().filter((m) => m.t === 'state').map((m) => JSON.stringify(m).length));
      console.info(`[결함 영향] 폭탄 줄 확정: ${Buffer.byteLength(line.text)}바이트, 상대 배역 state 최대 ${biggest}자`);
    }
    expect(r).toMatchObject({ status: 'rejected', code: 'text-malformed' });
  });

  it('자유 줄의 보이지 않는 변형 선택자·결합 자소 연결자(U+FE0F×200, U+034F)는 숨은 문자로 거절된다 (검수 발견 수정)', async () => {
    await table.openTurn(2);
    const A = table.seatOfRole('A');
    const r1 = await table.cmd(A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'free', text: '응' + '\u{FE0F}'.repeat(200) }] });
    const r2 = await table.cmd(A, 'submitTurn', { turnIndex: 2, lines: [{ kind: 'free', text: '응\u{34F}응\u{34F}' }] });
    expect([r1.status, r2.status]).toEqual(['rejected', 'rejected']);
  });

  it('참고: 강한 RTL 글자(히브리·아랍)는 정상 글자로 허용된다(방향 제어 문자는 거절됨) — 클라이언트 bidi 격리 필요 여부는 note', async () => {
    await table.openTurn(3);
    const B = table.seatOfRole('B');
    // B는 아직 질문 0회 → 강제 질문 턴: 첫 줄 질문 + 둘째 줄 RTL 자유 줄(연타)
    const q = table.linesFor(3, ['question'])[0];
    const r = await table.cmd(B, 'submitTurn', { turnIndex: 3, lines: [q, { kind: 'free', text: 'שלום 응' }] });
    expect(r.status).toBe('accepted');
  });
});

describe('[보안] 속도 제한 (기본 설정 실서버)', () => {
  let server: SecServer;
  let table: Table;
  let floodEndedAt = 0;

  beforeAll(async () => {
    server = await startSecServer({ realRateLimits: true });
    table = await Table.open(server, ['방장', '둘째', '셋째']);
    await sleep(1_100); // 입장에 쓴 버킷 회복
  });
  afterAll(async () => {
    for (const s of table?.seats ?? []) for (const c of s.clients) await c.close();
    await server?.close();
  });

  it('한 좌석이 명령 300개를 한꺼번에 → 대부분 rate-limited, 처리(영수증) ≤ 25, 상태 변경은 처리된 것만', async () => {
    const host = table.host;
    const v0 = table.version();
    const n = 300;
    for (let i = 0; i < n; i++) {
      host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: host.roomId, commandId: `flood${i}`, expectedVersion: v0 + i, type: 'setRounds', payload: { rounds: (i % 8) + 1 } } });
    }
    const isReceipt = (m: Msg) => m.t === 'receipt' && String(m.receipt.commandId).startsWith('flood');
    const isLimited = (m: Msg) => m.t === 'error' && m.code === 'rate-limited';
    await waitUntil(() => host.client.count(isReceipt) + host.client.count(isLimited) >= n);
    floodEndedAt = Date.now();
    const receipts = host.client.messages.filter(isReceipt);
    const limited = host.client.messages.filter(isLimited);
    expect(receipts.length).toBeLessThanOrEqual(25);
    expect(receipts.length + limited.length).toBe(n);
    expect(table.version() - v0).toBeLessThanOrEqual(25);
  });

  it('재접속해도 좌석 버킷은 초기화되지 않는다(연결을 바꿔 제한 회피 불가)', async () => {
    const host = table.host;
    await table.reconnect(host);
    const elapsed = Date.now() - floodEndedAt;
    const n = 40;
    for (let i = 0; i < n; i++) {
      host.client.send({ t: 'command', envelope: { gameId: GAME_ID, roomId: host.roomId, commandId: `again${i}`, expectedVersion: 0, type: 'setRounds', payload: { rounds: 2 } } });
    }
    const isReceipt = (m: Msg) => m.t === 'receipt' && String(m.receipt.commandId).startsWith('again');
    const isLimited = (m: Msg) => m.t === 'error' && m.code === 'rate-limited';
    await waitUntil(() => host.client.count(isReceipt) + host.client.count(isLimited) >= n);
    const processed = host.client.count(isReceipt);
    // 버킷이 새 연결에서 초기화됐다면 20개 이상 처리된다. 이어진다면 폭주 이후 보충분(초당 20)만 처리된다.
    if (elapsed < 600) expect(processed).toBeLessThan(20);
    expect(processed).toBeLessThanOrEqual(Math.ceil((elapsed / 1000) * 20) + 3);
  });

  it('ping 300개·create 300개 폭주 → 연결당 제한, 방은 최대 ~20개만 생긴다', async () => {
    const c = await SecClient.connect(server.url, 'flood');
    const rooms0 = server.app.manager.roomCount();
    for (let i = 0; i < 300; i++) c.send({ t: 'ping', clientTime: i + 1 });
    await waitUntil(() => c.count((m) => m.t === 'pong') + c.count((m) => m.t === 'error' && m.code === 'rate-limited') >= 300);
    const pongs = c.count((m) => m.t === 'pong');
    expect(pongs).toBeLessThanOrEqual(25);
    await sleep(1_100);
    for (let i = 0; i < 300; i++) c.send({ t: 'create', reqId: `cr${i}`, gameId: GAME_ID, nickname: `폭주${i}` });
    await waitUntil(() => c.count((m) => m.t === 'joined' || m.t === 'join-error') >= 300);
    const joined = c.count((m) => m.t === 'joined');
    const limited = c.count((m) => m.t === 'join-error' && m.code === 'rate-limited');
    expect(joined).toBeLessThanOrEqual(25);
    expect(joined + limited).toBe(300);
    expect(server.app.manager.roomCount() - rooms0).toBe(joined);
    await c.close();
  });

  it('제한이 풀리면(1초 후) 다시 정상 처리된다', async () => {
    await sleep(1_100);
    const r = await table.cmd(table.host, 'setRounds', { rounds: 4 });
    expect(r.status).toBe('accepted');
  });
});
