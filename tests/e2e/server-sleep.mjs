#!/usr/bin/env node
/**
 * 《악마의 편집》 서버 컴퓨터 "절전" 흉내·재시작 E2E (WebSocket 클라이언트 3개, 브라우저 없음, vitest 아님)
 *
 *   cd /home/user/3 && node tests/e2e/server-sleep.mjs        (약 4~5분: 공방 실시간 180초 + 대조 실험 약 65초)
 *   옵션: --port=19160 (19160~19169만)
 *
 * 왜 필요한가
 *   문서·시작 안내는 "서버 컴퓨터가 절전되거나 IP가 바뀌면 시작된 판에 복귀할 수 없다"고 묶어 썼다.
 *   주소(IP) 변경은 '이어서 하기' 정보가 접속 주소(출처)별 localStorage에 있어서 막힌다(artifacts/e2e-lan/report.json OL1).
 *   절전 자체는 서버 프로세스가 멈추는 일이므로, 같은 주소·같은 DB로 깨어나면 같은 좌석으로 돌아오는지 따로 확인한다.
 *
 * 방법 (반드시 함께 기록)
 *   - "실제 OS 절전"은 이 컨테이너에서 재현할 수 없다. 서버 프로세스 그룹에 SIGSTOP → 실시간 대기 → SIGCONT로 "프로세스 일시 정지"를 흉내 낸다.
 *     차이: 정지 중에도 커널 네트워크 스택은 살아 있어 TCP 연결 수락(SYN/ACK)·수신 버퍼링이 된다(실제 절전은 패킷에 응답하지 않음).
 *     Node 타이머가 쓰는 단조 시계는 SIGSTOP 동안에도 흐른다(실제 Linux·macOS 절전에서는 단조 시계가 멈출 수 있음).
 *   - 클라이언트는 apps/client/src/net.ts(LiveClient)의 연결 규칙을 Node로 옮긴 것이다:
 *     5초 ping, 보낸 ping에 3.5초 동안 아무 메시지도 없으면 소켓을 버리고(close 4000) 재연결, 지수 백오프 0.5→8초,
 *     재연결하면 저장한 seatId·reconnectKey로 resume, 'replaced'면 중단, bad-key·room-not-found면 세션 폐기.
 *     (화면 복귀 visibilitychange·online 이벤트, 명령 재전송·stale 재시도의 세부는 단순화했다 — 정지 중에는 명령을 보내지 않는다.)
 *   - 서버 상태의 사실 확인은 같은 SQLite 파일을 읽기 전용으로 열어 읽는다(state_json). 서버 코드는 바꾸지 않는다.
 *
 * 시나리오 (한 판 안에서 차례로; S = 공방 시작 시각 startedAt, 턴 t 마감 = S + (t+1)×15초)
 *   S1 짧은 정지 20초: 턴 0 선발언자 수동 줄 → S+26초(턴 1 진행 중, 미제출) SIGSTOP → 20초 → SIGCONT
 *      관측: 정지 중 연결 상태·/healthz, 깨어난 뒤 지난 마감 처리(자동 확정 줄·turnIndex·줄의 at), resume 좌석·역할, 마감 절대 시각, 판 상태
 *   (S1 뒤 후발언자가 턴 3에 수동 줄 → 두 배역 모두 수동 줄 있음 → 끝까지 문제없으면 ranked 예정)
 *   S2 긴 정지 72초(장기 이탈 60초 초과): S+52초(턴 3) SIGSTOP → 72초 → SIGCONT
 *      관측: 복귀 여부, 그 사이 지난 턴 수, 'absence' 표시 여부, 끊김(presence)이 서버에 언제 기록되는지
 *   S3 재시작: 턴 마감 1.2초 전 SIGTERM(정상 종료) → 같은 PORT·DB_PATH로 다시 시작 → resume, 방·버전·원문 복원, 밀린 마감 처리
 *      S3a 곧바로 다시 시작 / S3b 20초 내려 둔 뒤 다시 시작(그 사이 턴 마감 2개가 지나게)
 *   끝까지 진행: 발췌 봉인 → 배심 투표 → 공개 (판 상태 ranked/incomplete 확인)
 *   C2 대조(서버는 계속 실행): 2판 브리핑에서 배역 한 명의 기기를 꺼 62초 끊김 → 'absence' 표시 여부 → 같은 좌석 복귀
 *   S4 주소 변경: 재실행하지 않고 artifacts/e2e-lan/report.json 관찰 OL1을 인용
 *
 * 결과: artifacts/e2e-sleep/report.json (환경·명령·시각·수치). 핵심 검사가 실패하면 종료 코드 1.
 * 끝나면(실패해도) 서버 프로세스 그룹을 종료하고 임시 DB 디렉터리를 지운다.
 */
import { spawn, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, release, platform, type as osType, cpus } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO_ROOT, createRecorder, sleep, waitUntil, writeJson } from './lib.mjs';

const require = createRequire(path.join(REPO_ROOT, 'packages', 'room-core', 'package.json'));
const WebSocket = require('ws');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const PORT = Number(args.port ?? 19160);
if (!(PORT >= 19160 && PORT <= 19169)) {
  console.error(`--port는 19160~19169만 써요 (받은 값: ${args.port})`);
  process.exit(2);
}
const HOST = '127.0.0.1';
const BASE = `http://${HOST}:${PORT}`;
const WS_URL = `ws://${HOST}:${PORT}/ws`;
const OUT = path.join(REPO_ROOT, 'artifacts', 'e2e-sleep');
const GAME_ID = 'devils-edit';

/* apps/client/src/lib/netlogic.ts 값 그대로 (변경 시 함께 맞출 것) */
const CLIENT = {
  PING_INTERVAL_MS: 5_000,
  LIVENESS_TIMEOUT_MS: 3_500,
  REQUEST_TIMEOUT_MS: 8_000,
  COMMAND_TIMEOUT_MS: 8_000,
  BACKOFF_BASE_MS: 500,
  BACKOFF_MAX_MS: 8_000,
};
/* packages/devils-edit/src/config.ts 값 (보고용) */
const ENGINE = { TURN_MS: 15_000, TURN_COUNT: 12, DEBATE_LEAD_MS: 3_000, LONG_ABSENCE_MS: 60_000, CUT_MS: 30_000, JURY_MS: 45_000, GRACE_MS: 30_000 };
const SERVER_PRESENCE_GRACE_MS = 2_000; // apps/server/src/app.ts 기본값

const rec = createRecorder();
const { log, check } = rec;
const iso = (t) => (t == null ? null : new Date(t).toISOString());

/* ───────────────────────── 서버 프로세스 ───────────────────────── */

class ServerProc {
  constructor({ port, dbPath, label }) {
    this.port = port;
    this.dbPath = dbPath;
    this.label = label;
    this.child = null;
    this.exited = false;
    this.exitInfo = null;
    this.logLines = [];
  }

  async start() {
    const env = { ...process.env, PORT: String(this.port), HOST, DB_PATH: this.dbPath };
    const spawnAt = Date.now();
    const child = spawn('npx', ['tsx', 'apps/server/src/main.ts'], {
      cwd: REPO_ROOT,
      env,
      detached: true, // 새 프로세스 그룹 → 그룹째 신호(npx·tsx·node 모두)
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    const push = (prefix) => (d) => {
      for (const l of String(d).split('\n').filter(Boolean)) this.logLines.push({ at: Date.now(), line: `${prefix}${l}` });
    };
    child.stdout.on('data', push(''));
    child.stderr.on('data', push('ERR '));
    child.on('exit', (code, signal) => {
      this.exited = true;
      this.exitInfo = { at: Date.now(), code, signal };
    });
    const deadline = Date.now() + 30_000;
    let healthy = false;
    while (Date.now() < deadline && !this.exited) {
      const r = await healthz(1000);
      if (r.ok) {
        healthy = true;
        break;
      }
      await sleep(100);
    }
    if (!healthy) {
      this.kill('SIGKILL');
      throw new Error(`${this.label} 시작 실패: ${this.logLines.slice(-10).map((l) => l.line).join(' / ')}`);
    }
    this.readyAt = Date.now();
    this.spawnAt = spawnAt;
    this.pgid = child.pid;
    log(`${this.label} 시작: ${BASE} (pid/pgid ${child.pid}, 준비까지 ${this.readyAt - spawnAt}ms)`);
    return { spawnAt, readyAt: this.readyAt, startupMs: this.readyAt - spawnAt, pgid: child.pid };
  }

  /** 프로세스 그룹 목록 (pid, ppid, 상태, 명령) */
  tree() {
    try {
      return execSync(`ps -o pid=,ppid=,stat=,args= -g ${this.pgid}`, { encoding: 'utf8' })
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const m = l.match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
          return m ? { pid: Number(m[1]), ppid: Number(m[2]), stat: m[3], args: m[4].slice(0, 160) } : { raw: l };
        });
    } catch {
      return [];
    }
  }

  kill(signal) {
    try {
      process.kill(-this.pgid, signal);
      return true;
    } catch {
      return false;
    }
  }

  async terminate(signal = 'SIGTERM', timeoutMs = 8000) {
    if (this.exited) return this.exitInfo;
    const sentAt = Date.now();
    this.kill(signal);
    const until = Date.now() + timeoutMs;
    while (!this.exited && Date.now() < until) await sleep(50);
    if (!this.exited) {
      this.kill('SIGKILL');
      const until2 = Date.now() + 3000;
      while (!this.exited && Date.now() < until2) await sleep(50);
      return { ...this.exitInfo, forcedKill: true, sentAt };
    }
    return { ...this.exitInfo, sentAt, exitMs: this.exitInfo.at - sentAt };
  }

  logsSince(t) {
    return this.logLines.filter((l) => l.at >= t).map((l) => `${iso(l.at)} ${l.line}`);
  }
}

async function healthz(timeoutMs) {
  const t = Date.now();
  try {
    const res = await fetch(`${BASE}/healthz`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.text();
    return { ok: res.ok, status: res.status, body: body.slice(0, 200), ms: Date.now() - t };
  } catch (e) {
    return { ok: false, error: String(e?.name ?? e), ms: Date.now() - t };
  }
}

/* ───────────────────────── DB 읽기 (서버 측 사실) ───────────────────────── */

function readRoom(dbPath, roomId) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare('SELECT version, state_json AS stateJson, updated_at AS updatedAt FROM rooms WHERE room_id = ?').get(roomId);
    if (!row) return null;
    return { version: row.version, updatedAt: row.updatedAt, state: JSON.parse(row.stateJson) };
  } finally {
    db.close();
  }
}

/** 정지 중에도 읽기 실패가 시나리오를 멈추지 않게 */
function safeSummary(dbPath, roomId) {
  try {
    return summarize(readRoom(dbPath, roomId));
  } catch (e) {
    return { error: String(e?.message ?? e) };
  }
}

/** 상태 요약: 판·공방·출석 */
function summarize(snap) {
  if (!snap) return null;
  const s = snap.state;
  const r = s.round;
  const d = r?.debate ?? null;
  return {
    version: snap.version,
    updatedAt: snap.updatedAt,
    updatedAtIso: iso(snap.updatedAt),
    phase: s.phase,
    roundIndex: s.roundIndex,
    stage: r?.stage ?? null,
    status: r?.status ?? null,
    unrankedReason: r?.unrankedReason ?? null,
    incompleteReason: r?.incompleteReason ?? null,
    players: s.players.map((p) => ({ seatId: p.seatId, nickname: p.nickname, connected: p.connected, disconnectedAt: p.disconnectedAt })),
    debate: d
      ? {
          startedAt: d.startedAt,
          turnMs: d.turnMs,
          turnIndex: d.turnIndex,
          submitted: d.submitted,
          manualLines: d.manualLines,
          lineCount: d.lines.length,
          turns: d.turns.map((t) => ({ turn: t.turn, speaker: t.speaker, auto: t.auto, at: t.at, seqs: t.seqs })),
        }
      : null,
    cut: r?.cut ? { startedAt: r.cut.startedAt, deadline: r.cut.deadline, graceUsed: r.cut.graceUsed, sealed: r.cut.sealed } : null,
  };
}

/* ───────────────────────── 클라이언트 (net.ts LiveClient 연결 규칙) ───────────────────────── */

const FATAL_RESUME_CODES = new Set(['bad-key', 'room-not-found', 'unknown-game']);

class SimClient {
  constructor(name) {
    this.name = name;
    this.ws = null;
    this.openPromise = null;
    this.joinedOnSocket = false;
    this.session = null;
    this.view = null;
    this.version = 0;
    this.conn = 'idle';
    this.connLog = [];
    this.requests = new Map();
    this.reqSeq = 0;
    this.attempt = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.quickPings = [];
    this.awaitingSince = null;
    this.lastRecvAt = 0;
    this.halted = false;
    this.abandon = null;
    this.socketAttempts = [];
    this.joins = [];
    this.resumeErrors = [];
    this.stateMsgs = 0;
    this.otherOffline = []; // 이 기기 화면에서 다른 좌석이 '끊김'으로 보인 순간
    this.offlineShown = new Set();
    this.replaced = null;
    this.errors = [];
    this.receipts = new Map();
  }

  setConn(c, note) {
    if (this.conn === c) return;
    this.conn = c;
    this.connLog.push({ at: Date.now(), conn: c, note: note ?? null });
    log(`  ${this.name}: 연결 ${c}${note ? ` (${note})` : ''}`);
  }

  ensureSocket() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve(this.ws);
    if (this.openPromise) return this.openPromise;
    this.setConn(this.session ? 'reconnecting' : 'connecting');
    this.openPromise = new Promise((resolve, reject) => {
      const attempt = { startedAt: Date.now(), openedAt: null, closedAt: null, closeCode: null };
      this.socketAttempts.push(attempt);
      let ws;
      try {
        ws = new WebSocket(WS_URL);
      } catch (e) {
        this.openPromise = null;
        reject(e);
        return;
      }
      this.ws = ws;
      this.joinedOnSocket = false;
      ws.on('error', () => {
        /* close에서 처리 */
      });
      ws.on('open', () => {
        attempt.openedAt = Date.now();
        if (this.ws !== ws) return;
        this.openPromise = null;
        this.startPing();
        resolve(ws);
      });
      ws.on('message', (data, isBinary) => {
        if (this.ws === ws) this.onMessage(isBinary ? null : data.toString('utf8'));
      });
      let closed = false;
      const handleClose = (code) => {
        if (closed) return;
        closed = true;
        attempt.closedAt = Date.now();
        attempt.closeCode = code;
        if (this.abandon === abandon) this.abandon = null;
        const current = this.ws === ws;
        const wasOpening = current && this.openPromise !== null;
        if (current) {
          this.openPromise = null;
          this.ws = null;
          this.joinedOnSocket = false;
          this.stopPing();
          for (const [id, r] of this.requests) {
            clearTimeout(r.timer);
            r.reject(new Error('연결이 끊겼어요.'));
            this.requests.delete(id);
          }
        }
        if (wasOpening) reject(new Error('서버에 연결할 수 없어요.'));
        if (current) this.onSocketLost(code);
      };
      const abandon = () => {
        ws.removeAllListeners('message');
        ws.removeAllListeners('close');
        try {
          ws.close(4000, 'timeout');
        } catch {
          /* 무시 */
        }
        handleClose('abandoned(4000)');
      };
      this.abandon = abandon;
      ws.on('close', (code) => handleClose(code));
    });
    return this.openPromise;
  }

  onSocketLost(code) {
    if (this.halted) return;
    if (!this.session) {
      this.setConn('idle');
      return;
    }
    this.setConn('reconnecting', `소켓 닫힘 ${code}`);
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (this.reconnectTimer || this.halted) return;
    const a = this.attempt++;
    const delay = Math.min(CLIENT.BACKOFF_MAX_MS, CLIENT.BACKOFF_BASE_MS * 2 ** Math.min(a, 30));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnectNow();
    }, delay);
  }

  async reconnectNow() {
    if (!this.session || this.halted) return;
    try {
      await this.doResume(true);
    } catch {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.joinedOnSocket) this.scheduleReconnect();
    }
  }

  forceReconnect() {
    const ws = this.ws;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) && this.abandon) this.abandon();
    else if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try {
        ws.close(4000, 'timeout');
      } catch {
        /* 무시 */
      }
    } else this.onSocketLost('none');
  }

  startPing() {
    this.stopPing();
    this.awaitingSince = null;
    this.sendPing();
    this.quickPings = [setTimeout(() => this.sendPing(), 1000), setTimeout(() => this.sendPing(), 2500)];
    this.pingTimer = setInterval(() => {
      if (this.awaitingSince !== null && Date.now() - this.awaitingSince >= CLIENT.LIVENESS_TIMEOUT_MS) {
        log(`  ${this.name}: ping 응답 없음 ${Date.now() - this.awaitingSince}ms → 소켓 버리고 재연결`);
        this.forceReconnect();
        return;
      }
      this.sendPing();
    }, CLIENT.PING_INTERVAL_MS);
  }

  stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    for (const t of this.quickPings) clearTimeout(t);
    this.quickPings = [];
    this.awaitingSince = null;
  }

  sendPing() {
    if (this.send({ t: 'ping', clientTime: Date.now() }) && this.awaitingSince === null) this.awaitingSince = Date.now();
  }

  send(msg) {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  request(build) {
    return this.ensureSocket().then(
      () =>
        new Promise((resolve, reject) => {
          const reqId = `r${Date.now().toString(36)}${(++this.reqSeq).toString(36)}`;
          const timer = setTimeout(() => {
            this.requests.delete(reqId);
            reject(new Error('서버 응답이 늦어요.'));
          }, CLIENT.REQUEST_TIMEOUT_MS);
          this.requests.set(reqId, { resolve, reject, timer });
          if (!this.send(build(reqId))) {
            clearTimeout(timer);
            this.requests.delete(reqId);
            reject(new Error('서버에 연결할 수 없어요.'));
          }
        }),
    );
  }

  async joinLike(kind, build) {
    this.halted = false;
    const reply = await this.request(build);
    if (reply.t === 'join-error') throw new Error(`${kind} 실패: ${reply.code} ${reply.message}`);
    this.onJoined(kind, reply.result);
    return reply.result;
  }

  create(nickname) {
    return this.joinLike('create', (reqId) => ({ t: 'create', reqId, gameId: GAME_ID, nickname }));
  }

  join(roomCode, nickname) {
    return this.joinLike('join', (reqId) => ({ t: 'join', reqId, gameId: GAME_ID, roomCode, nickname }));
  }

  async doResume(automatic) {
    const s = this.session;
    const startedAt = Date.now();
    const reply = await this.request((reqId) => ({
      t: 'resume',
      reqId,
      gameId: GAME_ID,
      roomId: s.roomId,
      seatId: s.seatId,
      reconnectKey: s.reconnectKey,
    }));
    if (reply.t === 'join-error') {
      this.resumeErrors.push({ at: Date.now(), code: reply.code, message: reply.message });
      if (FATAL_RESUME_CODES.has(reply.code)) {
        this.halted = true;
        this.session = null;
        this.setConn('idle', `복귀 불가 ${reply.code}`);
        return false;
      }
      if (automatic) throw new Error(reply.message);
      return false;
    }
    this.onJoined('resume', reply.result, startedAt);
    return true;
  }

  onJoined(kind, result, requestedAt = null) {
    const prev = this.session;
    this.session = { roomId: result.roomId, seatId: result.seatId, reconnectKey: result.reconnectKey, roomCode: result.roomCode };
    this.joinedOnSocket = true;
    this.attempt = 0;
    const sameRoom = prev?.roomId === result.roomId;
    const keep = sameRoom && this.view && this.version > result.version;
    if (!keep) {
      this.view = result.view;
      this.version = result.version;
    }
    const v = result.view;
    this.joins.push({
      at: Date.now(),
      kind,
      requestedAt,
      roomId: result.roomId,
      roomCode: result.roomCode,
      seatId: result.seatId,
      sameSeatAsBefore: prev ? prev.seatId === result.seatId : null,
      version: result.version,
      phase: v?.phase ?? null,
      roundIndex: v?.roundIndex ?? null,
      myRole: v?.round?.myRole ?? null,
      stage: v?.round?.stage ?? null,
      turnIndex: v?.round?.debate?.turnIndex ?? null,
      unrankedReason: v?.round?.unrankedReason ?? null,
    });
    this.inspectView(v);
    this.setConn('online', kind);
  }

  onMessage(data) {
    this.awaitingSince = null;
    this.lastRecvAt = Date.now();
    if (typeof data !== 'string') return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    switch (m.t) {
      case 'joined':
      case 'join-error':
      case 'export': {
        const r = this.requests.get(m.reqId);
        if (r) {
          clearTimeout(r.timer);
          this.requests.delete(m.reqId);
          r.resolve(m);
        }
        return;
      }
      case 'state':
        this.stateMsgs++;
        if (m.version >= this.version || !this.view) {
          this.view = m.view;
          this.version = m.version;
        }
        this.inspectView(m.view);
        return;
      case 'receipt': {
        const w = this.receipts.get(m.receipt.commandId);
        if (m.receipt.view) {
          const v = m.receipt.currentVersion ?? m.receipt.version;
          if (v >= this.version) {
            this.view = m.receipt.view;
            this.version = v;
          }
        }
        if (w) {
          this.receipts.delete(m.receipt.commandId);
          clearTimeout(w.timer);
          w.resolve(m.receipt);
        }
        return;
      }
      case 'pong':
        return;
      case 'replaced':
        this.replaced = { at: Date.now(), message: m.message };
        this.halted = true;
        this.closeQuietly();
        this.setConn('replaced');
        return;
      case 'error':
        this.errors.push({ at: Date.now(), code: m.code, message: m.message });
        return;
      default:
    }
  }

  inspectView(v) {
    if (!v?.players) return;
    const me = v.you?.seatId;
    for (const p of v.players) {
      if (p.seatId === me) continue;
      if (!p.connected && !this.offlineShown.has(p.seatId)) {
        this.offlineShown.add(p.seatId);
        this.otherOffline.push({ at: Date.now(), seatId: p.seatId, nickname: p.nickname, shown: 'offline' });
      } else if (p.connected && this.offlineShown.has(p.seatId)) {
        this.offlineShown.delete(p.seatId);
        this.otherOffline.push({ at: Date.now(), seatId: p.seatId, nickname: p.nickname, shown: 'online' });
      }
    }
  }

  /** 명령 1개 (stale이면 최신 버전으로 최대 2회 재시도). 응답 없으면 8초 뒤 실패 */
  async command(type, payload) {
    for (let i = 0; i < 3; i++) {
      const envelope = {
        gameId: GAME_ID,
        roomId: this.session.roomId,
        commandId: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
        expectedVersion: this.version,
        type,
        payload,
      };
      const receipt = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.receipts.delete(envelope.commandId);
          reject(new Error(`${this.name} ${type}: 영수증 시간 초과`));
        }, CLIENT.COMMAND_TIMEOUT_MS);
        this.receipts.set(envelope.commandId, { resolve, timer });
        if (!this.send({ t: 'command', envelope })) {
          clearTimeout(timer);
          this.receipts.delete(envelope.commandId);
          reject(new Error(`${this.name} ${type}: 연결 없음`));
        }
      });
      if (receipt.status === 'stale') {
        await sleep(150);
        continue;
      }
      return receipt;
    }
    throw new Error(`${this.name} ${type}: stale 반복`);
  }

  /** 기기 전원 끔 흉내: 소켓을 닫고 재연결하지 않는다 */
  powerOff() {
    this.halted = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.closeQuietly();
    this.setConn('off', '기기 꺼짐 흉내');
  }

  /** 다시 켬: 저장한 세션으로 resume */
  async powerOn() {
    this.halted = false;
    this.attempt = 0;
    return this.doResume(false);
  }

  closeQuietly() {
    const ws = this.ws;
    this.ws = null;
    this.abandon = null;
    this.joinedOnSocket = false;
    this.openPromise = null;
    this.stopPing();
    if (ws) {
      ws.removeAllListeners('message');
      ws.removeAllListeners('close');
      try {
        ws.close(1000, 'bye');
      } catch {
        /* 무시 */
      }
    }
  }

  dispose() {
    this.halted = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const ws = this.ws;
    this.closeQuietly();
    try {
      ws?.terminate();
    } catch {
      /* 무시 */
    }
  }

  get seatId() {
    return this.session?.seatId ?? null;
  }
  get round() {
    return this.view?.round ?? null;
  }
}

/* ───────────────────────── 도우미 ───────────────────────── */

async function sleepUntil(t) {
  const ms = t - Date.now();
  if (ms > 0) await sleep(ms);
}

function connSnapshot(clients) {
  return Object.fromEntries(
    clients.map((c) => [
      c.name,
      { conn: c.conn, wsState: c.ws ? ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'][c.ws.readyState] : 'none', socketAttempts: c.socketAttempts.length },
    ]),
  );
}

/** 공방 줄 입력: 작성기 제약(답 먼저·강제 질문)을 따르고 아니면 자유 줄 */
function linesFor(view, text) {
  const comp = view.round.debate.composer;
  if (comp.mustAnswerFirst) return [{ kind: 'answer' }];
  if (comp.mustAskQuestion) return [{ kind: 'question', questionId: comp.neutralQuestionId }];
  return [{ kind: 'free', text }];
}

async function submitManual(c, text) {
  await waitUntil(
    () => {
      const d = c.round?.debate;
      return d && d.kind === 'role' && d.composer.isMyTurn && !d.composer.submitted && Date.now() >= d.startedAt + d.turnIndex * d.turnMs;
    },
    { timeout: 20_000, label: `${c.name} 내 턴 열림` },
  );
  const d = c.round.debate;
  const lines = linesFor(c.view, text);
  const receipt = await c.command('submitTurn', { turnIndex: d.turnIndex, lines });
  log(`  ${c.name} 수동 제출 턴 ${d.turnIndex}: ${JSON.stringify(lines)} → ${receipt.status}${receipt.code ? ` ${receipt.code}` : ''}`);
  return { turnIndex: d.turnIndex, lines, status: receipt.status, code: receipt.code ?? null, at: Date.now() };
}

/** 정지 구간 동안 1초마다 연결 상태 표본 */
async function sampleWhile(clients, untilT, extra) {
  const samples = [];
  while (Date.now() < untilT) {
    samples.push({ at: Date.now(), ...connSnapshot(clients) });
    if (extra) await extra(samples);
    await sleep(Math.min(1000, Math.max(0, untilT - Date.now())));
  }
  return samples;
}

/** 정지 구간 요약: 각 클라이언트의 첫 'reconnecting' 시각과 정지 동안 만든 소켓 시도 */
function clientStopSummary(clients, stopAt, contAt) {
  return Object.fromEntries(
    clients.map((c) => {
      const lost = c.connLog.find((e) => e.at >= stopAt && e.conn === 'reconnecting');
      const attempts = c.socketAttempts.filter((a) => a.startedAt >= stopAt && a.startedAt < contAt);
      return [
        c.name,
        {
          detectedDisconnectAfterMs: lost ? lost.at - stopAt : null,
          detectedNote: lost?.note ?? null,
          socketAttemptsDuringStop: attempts.length,
          attemptsOpenedBeforeCont: attempts.filter((a) => a.openedAt != null && a.openedAt < contAt).length,
        },
      ];
    }),
  );
}

function resumeAfter(c, t) {
  return c.joins.find((j) => j.kind === 'resume' && j.at >= t) ?? null;
}

function otherOfflineBetween(clients, a, b) {
  return clients.flatMap((c) => c.otherOffline.filter((e) => e.at >= a && e.at <= b).map((e) => ({ device: c.name, ...e, atIso: iso(e.at) })));
}

/* ───────────────────────── 본 실행 ───────────────────────── */

const report = {
  generatedAt: new Date().toISOString(),
  command: 'cd /home/user/3 && node tests/e2e/server-sleep.mjs',
  purpose:
    "문서의 '절전' 설명을 사실에 맞게 고치기 위한 근거: 서버 프로세스가 멈췄다 깨어날 때·재시작될 때 같은 좌석 복귀·마감 처리·장기 이탈 표시가 어떻게 되는지",
  method: '서버 프로세스 일시 정지(SIGSTOP/SIGCONT)로 흉내 — 실제 OS 절전 아님',
  limitations: [
    '실제 OS 절전(덮개 닫힘·잠자기)은 이 컨테이너에서 재현할 수 없다. 서버 프로세스 그룹에 SIGSTOP/SIGCONT를 보내 "프로세스 일시 정지"만 흉내 냈다.',
    '정지 중에도 커널 네트워크 스택은 살아 있어 새 TCP 연결 수락·수신 버퍼링이 된다. 실제 절전에서는 컴퓨터가 패킷에 응답하지 않으므로 기기 쪽 TCP 연결 시도가 시간 초과까지 걸릴 수 있다(깨어난 뒤 복귀가 이 실험보다 늦을 수 있음).',
    'SIGSTOP 동안 Node 타이머가 쓰는 단조 시계는 계속 흐른다. 실제 Linux·macOS 절전에서는 단조 시계가 멈출 수 있어, 깨어난 직후 서버 자체 타이머가 늦게 울릴 수 있다. 다만 RoomManager는 resume·명령 처리 때마다 벽시계로 tick을 먼저 돌리므로(manager.ts resume→advance) 첫 기기가 복귀하는 순간 밀린 마감이 처리된다(코드 근거, 이 실험에서는 관측 불가).',
    '주소(IP) 변경·Wi-Fi 재연결·DHCP 갱신은 재현하지 않았다. 주소 변경의 영향은 artifacts/e2e-lan/report.json 관찰 OL1을 인용한다.',
    '클라이언트는 브라우저가 아니라 apps/client/src/net.ts의 연결 규칙(5초 ping·3.5초 무응답 시 소켓 폐기·0.5→8초 백오프·resume)을 Node(ws 패키지)로 옮긴 것이다. 화면 복귀(visibilitychange)·online 이벤트는 없다.',
    '서버·클라이언트가 같은 컴퓨터(루프백 127.0.0.1)다.',
  ],
  environment: {
    node: process.version,
    platform: `${platform()} ${osType()} ${release()}`,
    cpu: cpus()[0]?.model ?? null,
    git: (() => {
      try {
        return {
          head: execSync('git rev-parse --short HEAD', { cwd: REPO_ROOT, encoding: 'utf8' }).trim(),
          branch: execSync('git branch --show-current', { cwd: REPO_ROOT, encoding: 'utf8' }).trim(),
          dirtyFiles: execSync('git status --porcelain', { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter(Boolean).length,
        };
      } catch {
        return null;
      }
    })(),
    wsPackage: require('ws/package.json').version,
    server: { cmd: 'npx tsx apps/server/src/main.ts', env: { PORT, HOST, DB_PATH: '<임시 디렉터리>/sleep.sqlite' } },
    clientModel: CLIENT,
    engine: ENGINE,
    serverPresenceGraceMs: SERVER_PRESENCE_GRACE_MS,
  },
  scenarios: {},
  checks: rec.checks,
  serverLog: [],
  timeline: rec.timeline,
};

const dir = mkdtempSync(path.join(tmpdir(), `de-sleep-${PORT}-`));
const dbPath = path.join(dir, 'sleep.sqlite');
let server = null;
const servers = [];
const clients = [];
let exitCode = 0;

async function main() {
  // 0) 포트 비어 있는지
  const pre = await healthz(800);
  if (pre.ok) throw new Error(`포트 ${PORT}에 이미 서버가 떠 있어요`);

  server = new ServerProc({ port: PORT, dbPath, label: '서버#1' });
  servers.push(server);
  const s1info = await server.start();
  report.environment.serverStart1 = { ...s1info, tree: server.tree() };

  const host = new SimClient('하린');
  const p2 = new SimClient('태오');
  const p3 = new SimClient('나래');
  clients.push(host, p2, p3);

  // 1) 방 만들기 → 입장 → 시작
  const created = await host.create('하린');
  await p2.join(created.roomCode, '태오');
  await p3.join(created.roomCode, '나래');
  const roomId = created.roomId;
  log(`방 ${created.roomCode} (${roomId}) — 3명 입장`);
  await waitUntil(() => host.view?.players?.length === 3, { label: '방장 화면 3명' });
  const st = await host.command('start', {});
  check('P0', '방장 게임 시작', st.status === 'accepted', st);
  await waitUntil(() => clients.every((c) => c.round?.stage === 'briefing'), { label: '모두 브리핑' });
  const roleOf = (c) => c.round.myRole;
  const byRole = { A: clients.find((c) => roleOf(c) === 'A'), B: clients.find((c) => roleOf(c) === 'B'), juror: clients.find((c) => roleOf(c) === 'juror') };
  log(`배정: A=${byRole.A.name} B=${byRole.B.name} 배심원=${byRole.juror.name}`);
  const seatsBefore = Object.fromEntries(clients.map((c) => [c.name, { seatId: c.seatId, role: roleOf(c) }]));

  // 2) 두 배역 준비 → 공방
  await Promise.all([byRole.A.command('ready', { ready: true }), byRole.B.command('ready', { ready: true })]);
  await waitUntil(() => clients.every((c) => c.round?.stage === 'debate'), { label: '모두 공방' });
  const d0 = byRole.A.round.debate;
  const S = d0.startedAt;
  const TM = d0.turnMs;
  const first = byRole[d0.schedule[0]];
  const second = byRole[d0.schedule[1]];
  const fromS = (t) => Number(((t - S) / 1000).toFixed(2));
  log(`공방 시작 S=${iso(S)} 턴 ${TM}ms, 선발언 ${first.name}(${d0.schedule[0]}), 후발언 ${second.name}(${d0.schedule[1]})`);
  report.round1 = {
    roomCode: created.roomCode,
    roles: { A: byRole.A.name, B: byRole.B.name, juror: byRole.juror.name },
    seats: seatsBefore,
    debateStartedAt: S,
    debateStartedAtIso: iso(S),
    turnMs: TM,
    schedule: d0.schedule,
  };

  // 턴 0: 선발언자 수동 줄
  const sub0 = await submitManual(first, '저는 그날 집에 있었어요');
  report.round1.manualTurn0 = sub0;

  /* ─────────── S1: 턴 1 진행 중 20초 정지 ─────────── */
  {
    log('── S1: 턴 1 진행 중 서버 프로세스 20초 일시 정지(SIGSTOP/SIGCONT) ──');
    await sleepUntil(S + 26_000);
    const pre = summarize(readRoom(dbPath, roomId));
    const preView = { startedAt: first.round.debate.startedAt, turnIndex: first.round.debate.turnIndex, turnDeadline: first.round.debate.turnDeadline };
    const stopAt = Date.now();
    server.kill('SIGSTOP');
    await sleep(200);
    const treeStopped = server.tree();
    log(`SIGSTOP (S+${fromS(stopAt)}초) — 프로세스 상태 ${treeStopped.map((p) => p.stat).join(',')}`);
    let hz = null;
    let dbDuring = null;
    const contTarget = stopAt + 20_000;
    const samples = await sampleWhile(clients, contTarget, async (smp) => {
      if (!hz && Date.now() - stopAt >= 3000) hz = await healthz(2000);
      if (!dbDuring && Date.now() - stopAt >= 12_000) dbDuring = safeSummary(dbPath, roomId);
      void smp;
    });
    const contAt = Date.now();
    server.kill('SIGCONT');
    log(`SIGCONT (S+${fromS(contAt)}초, 정지 ${contAt - stopAt}ms)`);
    await waitUntil(() => clients.every((c) => resumeAfter(c, contAt)), { timeout: 20_000, label: 'S1 세 기기 resume' });
    await sleep(800);
    const post = summarize(readRoom(dbPath, roomId));
    const hzAfter = await healthz(2000);
    const resumes = Object.fromEntries(clients.map((c) => [c.name, resumeAfter(c, contAt)]));
    const autoTurns = post.debate.turns.filter((t) => t.turn > pre.debate.turnIndex - 1 && t.turn < post.debate.turnIndex && t.auto);
    const deadlinesPassed = [];
    for (let t = pre.debate.turnIndex; S + (t + 1) * TM <= contAt; t++) deadlinesPassed.push({ turn: t, deadline: S + (t + 1) * TM, deadlineIso: iso(S + (t + 1) * TM) });
    const viewAfter = first.round.debate;
    const sc = {
      stopAt,
      stopAtIso: iso(stopAt),
      stopAtFromDebateStartS: fromS(stopAt),
      contAt,
      contAtIso: iso(contAt),
      contAtFromDebateStartS: fromS(contAt),
      stoppedMs: contAt - stopAt,
      processStatesWhileStopped: treeStopped.map((p) => ({ pid: p.pid, stat: p.stat, args: p.args })),
      healthzDuringStop: hz,
      healthzAfterCont: hzAfter,
      clientsDuringStop: clientStopSummary(clients, stopAt, contAt),
      connSamples: samples.map((s) => ({ tFromStopMs: s.at - stopAt, ...Object.fromEntries(clients.map((c) => [c.name, s[c.name].conn])) })),
      serverStateBeforeStop: pre,
      serverStateDuringStop: dbDuring,
      serverStateAfterCont: post,
      deadlinesPassedDuringStop: deadlinesPassed,
      autoCommittedTurns: autoTurns.map((t) => ({ ...t, atIso: iso(t.at), atEqualsDeadline: t.at === S + (t.turn + 1) * TM })),
      serverProcessedAtIso: post.updatedAtIso,
      resumes: Object.fromEntries(
        Object.entries(resumes).map(([k, j]) => [
          k,
          j && {
            msAfterCont: j.at - contAt,
            seatId: j.seatId,
            sameSeat: j.seatId === seatsBefore[k].seatId,
            role: j.myRole,
            sameRole: j.myRole === seatsBefore[k].role,
            stage: j.stage,
            turnIndex: j.turnIndex,
            version: j.version,
          },
        ]),
      ),
      roleViewAfter: { startedAt: viewAfter.startedAt, turnIndex: viewAfter.turnIndex, turnDeadline: viewAfter.turnDeadline },
      roleViewBefore: preView,
      otherDevicesShownOffline: otherOfflineBetween(clients, stopAt, Date.now()),
      serverLogAfterCont: server.logsSince(contAt),
    };
    report.scenarios.S1 = sc;
    check('S1-1', '정지 중 /healthz 응답 없음(시간 초과)', hz && !hz.ok, hz);
    check('S1-2', '정지 중 세 기기 모두 끊김 감지 → 재연결 시도(reconnecting)', Object.values(sc.clientsDuringStop).every((x) => x.detectedDisconnectAfterMs != null), sc.clientsDuringStop);
    check(
      'S1-3',
      'SIGCONT 뒤 세 기기 모두 resume으로 같은 좌석·같은 역할 복귀',
      Object.values(sc.resumes).every((r) => r && r.sameSeat && r.sameRole),
      sc.resumes,
    );
    check(
      'S1-4',
      '정지 동안 지난 턴 마감이 깨어난 뒤 처리됨(turnIndex 전진, 미제출 턴 자동 확정 at = 마감 시각)',
      post.debate.turnIndex === pre.debate.turnIndex + deadlinesPassed.length &&
        deadlinesPassed.every((dp) => post.debate.turns.some((t) => t.turn === dp.turn)) &&
        sc.autoCommittedTurns.length >= 1 &&
        sc.autoCommittedTurns.every((t) => t.atEqualsDeadline),
      { before: pre.debate.turnIndex, after: post.debate.turnIndex, deadlinesPassed, auto: sc.autoCommittedTurns },
    );
    check(
      'S1-5',
      '공방 시작 시각 불변, 턴 마감 = startedAt + (turnIndex+1)×turnMs (재시작되지 않음)',
      viewAfter.startedAt === S && viewAfter.turnDeadline === S + (viewAfter.turnIndex + 1) * TM,
      sc.roleViewAfter,
    );
    check('S1-6', '판 상태: live, unrankedReason 없음, 모두 접속 중으로 기록', post.status === 'live' && post.unrankedReason === null && post.players.every((p) => p.connected), {
      status: post.status,
      unrankedReason: post.unrankedReason,
      players: post.players,
    });
  }

  // 후발언자 수동 줄(턴 3) → 두 배역 모두 수동 줄
  const sub3 = await submitManual(second, '그건 오해라고 봐요');
  report.round1.manualTurnSecond = sub3;

  /* ─────────── S2: 72초 정지 (장기 이탈 60초 초과) ─────────── */
  {
    log('── S2: 공방 중 서버 프로세스 72초 일시 정지 (장기 이탈 기준 60초 초과) ──');
    await sleepUntil(Math.max(Date.now(), S + 52_000));
    const pre = summarize(readRoom(dbPath, roomId));
    const stopAt = Date.now();
    server.kill('SIGSTOP');
    log(`SIGSTOP (S+${fromS(stopAt)}초, turnIndex ${pre.debate.turnIndex})`);
    let hz = null;
    let dbDuring = null;
    const contTarget = stopAt + 72_000;
    const samples = await sampleWhile(clients, contTarget, async () => {
      if (!hz && Date.now() - stopAt >= 3000) hz = await healthz(2000);
      if (!dbDuring && Date.now() - stopAt >= 65_000) dbDuring = safeSummary(dbPath, roomId);
    });
    const contAt = Date.now();
    server.kill('SIGCONT');
    log(`SIGCONT (S+${fromS(contAt)}초, 정지 ${contAt - stopAt}ms)`);
    await waitUntil(() => clients.every((c) => resumeAfter(c, contAt)), { timeout: 20_000, label: 'S2 세 기기 resume' });
    await sleep(800);
    const post = summarize(readRoom(dbPath, roomId));
    const deadlinesPassed = [];
    for (let t = pre.debate.turnIndex; S + (t + 1) * TM <= contAt && t < ENGINE.TURN_COUNT; t++) deadlinesPassed.push({ turn: t, deadline: S + (t + 1) * TM });
    const autoTurns = post.debate.turns.filter((t) => t.turn >= pre.debate.turnIndex && t.auto);
    // 정지 끝 뒤 presence 기록이 있었는지: 이후 상태의 disconnectedAt
    const sc = {
      stopAt,
      stopAtIso: iso(stopAt),
      stopAtFromDebateStartS: fromS(stopAt),
      contAt,
      contAtIso: iso(contAt),
      contAtFromDebateStartS: fromS(contAt),
      stoppedMs: contAt - stopAt,
      exceedsLongAbsenceMs: contAt - stopAt > ENGINE.LONG_ABSENCE_MS,
      healthzDuringStop: hz,
      clientsDuringStop: clientStopSummary(clients, stopAt, contAt),
      connSamplesEvery5s: samples.filter((_, i) => i % 5 === 0).map((s) => ({ tFromStopMs: s.at - stopAt, ...Object.fromEntries(clients.map((c) => [c.name, s[c.name].conn])) })),
      serverStateBeforeStop: pre,
      serverStateDuringStop: dbDuring,
      serverStateAfterCont: post,
      deadlinesPassedDuringStop: deadlinesPassed.map((x) => ({ ...x, deadlineIso: iso(x.deadline) })),
      turnsPassedDuringStop: deadlinesPassed.length,
      autoCommittedTurns: autoTurns.map((t) => ({ ...t, atIso: iso(t.at), atEqualsDeadline: t.at === S + (t.turn + 1) * TM })),
      debateEndedDuringStop: post.stage !== 'debate',
      absenceFlagged: post.unrankedReason === 'absence',
      presenceRecorded: {
        note: '정지 중에는 서버가 끊김을 알 수 없다(DB의 players.connected는 정지 직전 값 그대로). 깨어난 뒤 옛 소켓의 닫힘과 새 소켓의 resume이 함께 처리된다.',
        duringStop: dbDuring?.players ?? null,
        afterCont: post.players,
      },
      resumes: Object.fromEntries(
        clients.map((c) => {
          const j = resumeAfter(c, contAt);
          return [c.name, j && { msAfterCont: j.at - contAt, seatId: j.seatId, sameSeat: j.seatId === seatsBefore[c.name].seatId, role: j.myRole, sameRole: j.myRole === seatsBefore[c.name].role, stage: j.stage, turnIndex: j.turnIndex, unrankedReason: j.unrankedReason }];
        }),
      ),
      otherDevicesShownOffline: otherOfflineBetween(clients, stopAt, Date.now()),
      serverLogAfterCont: server.logsSince(contAt),
    };
    report.scenarios.S2 = sc;
    check('S2-1', '72초 정지 뒤 세 기기 모두 같은 좌석·같은 역할로 resume', Object.values(sc.resumes).every((r) => r && r.sameSeat && r.sameRole), sc.resumes);
    check(
      'S2-2',
      '정지 동안 지난 턴 마감이 깨어난 뒤 모두 처리됨(미제출 턴 자동 확정 at = 마감 시각)',
      post.debate.turnIndex === Math.min(ENGINE.TURN_COUNT, pre.debate.turnIndex + deadlinesPassed.length) && sc.autoCommittedTurns.every((t) => t.atEqualsDeadline) && sc.autoCommittedTurns.length >= deadlinesPassed.length - 1,
      { before: pre.debate.turnIndex, after: post.debate.turnIndex, passed: deadlinesPassed.length, auto: sc.autoCommittedTurns.length },
    );
    // 관측(통과/실패가 아니라 사실 기록)
    log(`S2 관측: absence 표시 = ${sc.absenceFlagged}, unrankedReason = ${post.unrankedReason}, 지난 턴 ${deadlinesPassed.length}개, 공방 끝남 = ${sc.debateEndedDuringStop}`);
  }

  /* ─────────── S3: 정상 종료(SIGTERM) 후 같은 PORT·DB로 재시작 (S3a 곧바로, S3b 20초 내려 둔 뒤) ─────────── */
  const restartScenario = async (id, downMs) => {
    log(`── ${id}: 서버 정상 종료(SIGTERM) → ${downMs ? `${downMs / 1000}초 뒤 ` : '곧바로 '}같은 PORT·DB_PATH로 재시작 ──`);
    // 현재 턴 마감 1.2초 전에 내린다 → 내려가 있는 동안(또는 직후) 마감이 지나게
    const dNow = first.round.debate;
    let target = dNow.turnDeadline - 1200;
    if (target < Date.now() + 300) target += TM;
    await sleepUntil(target);
    const pre = summarize(readRoom(dbPath, roomId));
    const preLinesA = JSON.stringify(byRole.A.round.debate.lines);
    const preRoom = { roomId, roomCode: host.view.roomCode, version: pre.version };
    const termAt = Date.now();
    const old = server;
    const termTree = old.tree();
    const exit = await old.terminate('SIGTERM');
    log(`SIGTERM (S+${fromS(termAt)}초) → 종료 ${exit.exitMs ?? '?'}ms, code=${exit.code} signal=${exit.signal}`);
    const shutdownLog = old.logsSince(termAt);
    if (downMs > 0) await sleep(downMs);
    server = new ServerProc({ port: PORT, dbPath, label: `서버#${servers.length + 1}(${id} 재시작)` });
    servers.push(server);
    const info = await server.start();
    const restoredImmediately = safeSummary(dbPath, roomId);
    const restartT = info.spawnAt;
    await waitUntil(() => clients.every((c) => resumeAfter(c, restartT)), { timeout: 30_000, label: `${id} 세 기기 resume` });
    await sleep(800);
    const postReadAt = Date.now();
    const post = summarize(readRoom(dbPath, roomId));
    const downWindow = { from: termAt, to: info.readyAt, ms: info.readyAt - termAt };
    const deadlinesWhileDown = [];
    for (let t = 0; t < ENGINE.TURN_COUNT; t++) {
      const dl = S + (t + 1) * TM;
      if (dl > termAt && dl <= info.readyAt) deadlinesWhileDown.push({ turn: t, deadline: dl, deadlineIso: iso(dl) });
    }
    let expectedTurnIndex = 0;
    while (expectedTurnIndex < ENGINE.TURN_COUNT && S + (expectedTurnIndex + 1) * TM <= postReadAt) expectedTurnIndex++;
    const autoTurns = post.debate.turns.filter((t) => t.turn >= pre.debate.turnIndex && t.auto);
    const postLinesA = JSON.stringify(byRole.A.round.debate.lines.slice(0, JSON.parse(preLinesA).length));
    const sc = {
      downMsRequested: downMs,
      termAt,
      termAtIso: iso(termAt),
      termAtFromDebateStartS: fromS(termAt),
      processTreeBeforeTerm: termTree.map((p) => ({ pid: p.pid, ppid: p.ppid, stat: p.stat, args: p.args })),
      exit,
      shutdownLog,
      gracefulShutdownLogged: shutdownLog.some((l) => l.includes('DB를 닫고 종료했어요')),
      restart: {
        ...info,
        readyAtIso: iso(info.readyAt),
        readyAtFromDebateStartS: fromS(info.readyAt),
        downMs: downWindow.ms,
        startupLog: server.logsSince(info.spawnAt).filter((l) => /복원|ERR (?!.*(ExperimentalWarning|trace-warnings))/.test(l)),
      },
      serverStateBeforeTerm: pre,
      serverStateRightAfterRestart: restoredImmediately,
      serverStateAfterResume: post,
      postReadAtFromDebateStartS: fromS(postReadAt),
      deadlinesWhileDown,
      expectedTurnIndexAtPostRead: expectedTurnIndex,
      autoCommittedTurns: autoTurns.map((t) => ({ ...t, atIso: iso(t.at), atEqualsDeadline: t.at === S + (t.turn + 1) * TM })),
      resumes: Object.fromEntries(
        clients.map((c) => {
          const j = resumeAfter(c, restartT);
          return [
            c.name,
            j && {
              msAfterServerReady: j.at - info.readyAt,
              msAfterTerm: j.at - termAt,
              seatId: j.seatId,
              sameSeat: j.seatId === seatsBefore[c.name].seatId,
              role: j.myRole,
              sameRole: j.myRole === seatsBefore[c.name].role,
              roomId: j.roomId,
              roomCode: j.roomCode,
              version: j.version,
              stage: j.stage,
              turnIndex: j.turnIndex,
              socketAttemptsWhileDown: c.socketAttempts.filter((a) => a.startedAt >= termAt && a.startedAt < info.spawnAt).length,
            },
          ];
        }),
      ),
      readyAtNote: 'readyAt은 이 스크립트의 /healthz 폴링이 처음 성공한 시각이다. 서버는 그보다 조금 먼저 듣기 시작하므로 msAfterServerReady가 음수일 수 있다.',
      roomPreserved: { before: preRoom, roomCodeAfter: host.view.roomCode },
      linesPrefixIdentical: preLinesA === postLinesA,
      otherDevicesShownOffline: otherOfflineBetween(clients, termAt, Date.now()),
      otherDevicesNote: '재시작 직후 서버(restore)가 모든 좌석을 끊김으로 커밋한다(끊긴 시각 = 다시 켜진 시각). 먼저 복귀한 기기는 아직 복귀하지 않은 좌석을 잠깐 끊김으로 볼 수 있다.',
    };
    report.scenarios[id] = sc;
    check(`${id}-1`, 'SIGTERM 정상 종료 로그("DB를 닫고 종료했어요")', sc.gracefulShutdownLogged, shutdownLog);
    check(
      `${id}-2`,
      '재시작 뒤 세 기기 모두 같은 좌석·같은 역할로 resume',
      Object.values(sc.resumes).every((r) => r && r.sameSeat && r.sameRole && r.roomId === roomId && r.roomCode === preRoom.roomCode),
      sc.resumes,
    );
    check(`${id}-3`, '방·원문 복원: 방 코드 같음, 종료 전 원문 줄이 그대로, 버전 ≥ 종료 전', sc.linesPrefixIdentical && post.version >= pre.version && host.view.roomCode === preRoom.roomCode, {
      linesPrefixIdentical: sc.linesPrefixIdentical,
      versionBefore: pre.version,
      versionAfter: post.version,
    });
    check(
      `${id}-4`,
      '밀린 마감 처리: turnIndex = 그 시각까지 지난 마감 수, 내려가 있는 동안 지난 턴은 모두 확정(자동 확정 at = 마감 시각)',
      post.debate.turnIndex === expectedTurnIndex &&
        deadlinesWhileDown.every((dl) => post.debate.turns.some((t) => t.turn === dl.turn)) &&
        sc.autoCommittedTurns.every((t) => t.atEqualsDeadline),
      { before: pre.debate.turnIndex, after: post.debate.turnIndex, expectedTurnIndex, deadlinesWhileDown, auto: sc.autoCommittedTurns },
    );
    check(`${id}-5`, '판 상태: unrankedReason 없음, 복귀 뒤 모두 접속 중', post.unrankedReason === null && post.players.every((p) => p.connected), {
      unrankedReason: post.unrankedReason,
      players: post.players,
    });
    return sc;
  };
  await restartScenario('S3a', 0);
  await restartScenario('S3b', 20_000);

  /* ─────────── 끝까지: 발췌 → 배심 → 공개 ─────────── */
  {
    log('── 1판 마무리: 공방 끝 → 발췌 봉인 → 배심 투표 → 공개 ──');
    await waitUntil(() => [byRole.A, byRole.B].every((c) => c.round?.stage === 'cut'), { timeout: ENGINE.TURN_COUNT * TM + 20_000, label: '발췌 단계' });
    for (const c of [byRole.A, byRole.B]) {
      const starts = c.round.cut.validStarts;
      const r = await c.command('sealCut', { start: starts[0] });
      log(`  ${c.name} 봉인 start=${starts[0]} → ${r.status}`);
    }
    await waitUntil(() => byRole.juror.round?.stage === 'jury' && byRole.juror.round.jury?.kind === 'juror', { timeout: 20_000, label: '배심 단계' });
    const vr = await byRole.juror.command('submitBallot', { issueA: 'true', issueB: 'false', apology: 'hold' });
    log(`  ${byRole.juror.name} 투표 → ${vr.status}`);
    await waitUntil(() => clients.every((c) => c.round?.stage === 'reveal'), { timeout: 20_000, label: '공개 단계' });
    const rv = host.round.reveal;
    const fin = summarize(readRoom(dbPath, roomId));
    report.round1.final = {
      status: rv.status,
      reason: rv.reason,
      ranked: rv.ranked,
      score: rv.score,
      manualLines: fin.debate.manualLines,
      autoTurns: fin.debate.turns.filter((t) => t.auto).map((t) => t.turn),
      manualTurns: fin.debate.turns.filter((t) => !t.auto).map((t) => t.turn),
      players: fin.players,
    };
    log(`1판 공개: status=${rv.status} reason=${rv.reason} ranked=${rv.ranked}`);
    check('F-1', '1판 공개까지 진행(세 번의 서버 정지·재시작 뒤에도 완주)', rv.status !== undefined, report.round1.final);
    report.scenarios.S2.finalRoundStatus = { status: rv.status, reason: rv.reason, ranked: rv.ranked };
  }

  /* ─────────── C2 대조: 서버는 실행 중, 배역 기기가 62초 꺼짐 ─────────── */
  {
    log('── C2 대조: 서버 실행 중, 2판 브리핑에서 배역 기기 62초 꺼짐 ──');
    const nr = await host.command('nextRound', {});
    check('C2-0', '다음 사건(2판) 시작', nr.status === 'accepted', nr);
    await waitUntil(() => clients.every((c) => c.round?.stage === 'briefing' && c.round.index === 1), { timeout: 10_000, label: '2판 브리핑' });
    const roleA2 = clients.find((c) => c.round.myRole === 'A');
    const watchers = clients.filter((c) => c !== roleA2);
    const offAt = Date.now();
    roleA2.powerOff();
    await sleep(ENGINE.LONG_ABSENCE_MS + SERVER_PRESENCE_GRACE_MS + 500);
    const mid = summarize(readRoom(dbPath, roomId));
    const seen = watchers.map((w) => ({ device: w.name, unrankedReason: w.round.unrankedReason, shownOffline: w.view.players.find((p) => p.seatId === roleA2.seatId)?.connected === false }));
    const onAt = Date.now();
    const ok = await roleA2.powerOn();
    await sleep(500);
    const post = summarize(readRoom(dbPath, roomId));
    const pA = mid.players.find((p) => p.seatId === roleA2.seatId);
    const sc = {
      device: roleA2.name,
      role: 'A',
      offAt,
      offAtIso: iso(offAt),
      offMs: onAt - offAt,
      serverStateAt62s: { unrankedReason: mid.unrankedReason, stage: mid.stage, player: pA, disconnectedAtMinusOffAtMs: pA.disconnectedAt != null ? pA.disconnectedAt - offAt : null },
      othersSaw: seen,
      resumed: ok,
      resume: resumeAfter(roleA2, onAt),
      sameSeat: resumeAfter(roleA2, onAt)?.seatId === roleA2.seatId,
      serverStateAfterResume: { unrankedReason: post.unrankedReason, stage: post.stage, player: post.players.find((p) => p.seatId === roleA2.seatId) },
    };
    report.scenarios.C2_control = sc;
    log(`C2 관측: 62초 뒤 unrankedReason=${mid.unrankedReason}, 끊긴 시각 기록 = 끊은 시각 + ${sc.serverStateAt62s.disconnectedAtMinusOffAtMs}ms, 복귀 ${ok}`);
    check('C2-1', '대조: 서버가 실행 중이면 배역 62초 끊김에 absence가 붙는다(규칙대로)', mid.unrankedReason === 'absence', sc.serverStateAt62s);
    check('C2-2', '대조: 끊긴 기기를 다시 켜면 같은 좌석으로 resume', ok && sc.sameSeat, sc.resume);
  }

  /* ─────────── S4: 주소 변경 (인용) ─────────── */
  {
    const lanFile = path.join(REPO_ROOT, 'artifacts', 'e2e-lan', 'report.json');
    let ol1 = null;
    let lanGeneratedAt = null;
    if (existsSync(lanFile)) {
      try {
        const lan = JSON.parse(readFileSync(lanFile, 'utf8'));
        ol1 = (lan.observations ?? []).find((o) => o.id === 'OL1') ?? null;
        lanGeneratedAt = lan.generatedAt ?? null;
      } catch {
        ol1 = null;
      }
    }
    report.scenarios.S4_addressChange = {
      rerun: false,
      source: 'artifacts/e2e-lan/report.json observations[OL1]',
      sourceGeneratedAt: lanGeneratedAt,
      quoted: ol1,
      meaning:
        "같은 기기·같은 서버라도 접속 주소(출처)가 바뀌면 '이어서 하기' 정보(localStorage 'de:session')가 없다 → 새 주소에서는 resume할 좌석 정보가 없고, 새 좌석 입장은 로비에서만 되므로 시작된 판에 다시 앉을 수 없다.",
    };
  }

  /* ─────────── 요약 ─────────── */
  const S1 = report.scenarios.S1;
  const S2 = report.scenarios.S2;
  report.summary = {
    S1_shortStop20s: {
      healthzDuringStop: S1.healthzDuringStop?.ok ? '응답' : `응답 없음(${S1.healthzDuringStop?.error ?? '?'})`,
      clientsDetectedDisconnectAfterMs: Object.fromEntries(Object.entries(S1.clientsDuringStop).map(([k, v]) => [k, v.detectedDisconnectAfterMs])),
      resumeMsAfterCont: Object.fromEntries(Object.entries(S1.resumes).map(([k, v]) => [k, v?.msAfterCont ?? null])),
      allSameSeatAndRole: Object.values(S1.resumes).every((r) => r?.sameSeat && r?.sameRole),
      turnIndexBeforeAfter: [S1.serverStateBeforeStop.debate.turnIndex, S1.serverStateAfterCont.debate.turnIndex],
      autoCommittedTurns: S1.autoCommittedTurns.map((t) => t.turn),
      deadlinesKeptAbsolute: S1.autoCommittedTurns.every((t) => t.atEqualsDeadline),
      unrankedReasonAfter: S1.serverStateAfterCont.unrankedReason,
      otherDevicesShownOffline: S1.otherDevicesShownOffline.length,
    },
    S2_longStop72s: {
      resumeMsAfterCont: Object.fromEntries(Object.entries(S2.resumes).map(([k, v]) => [k, v?.msAfterCont ?? null])),
      allSameSeatAndRole: Object.values(S2.resumes).every((r) => r?.sameSeat && r?.sameRole),
      turnsPassedDuringStop: S2.turnsPassedDuringStop,
      turnIndexBeforeAfter: [S2.serverStateBeforeStop.debate.turnIndex, S2.serverStateAfterCont.debate.turnIndex],
      autoCommittedTurns: S2.autoCommittedTurns.map((t) => t.turn),
      absenceFlagged: S2.absenceFlagged,
      playersConnectedInDbDuringStop: S2.serverStateDuringStop?.players.map((p) => p.connected) ?? null,
      otherDevicesShownOffline: S2.otherDevicesShownOffline.length,
      finalRoundStatus: S2.finalRoundStatus ?? null,
    },
    ...Object.fromEntries(
      ['S3a', 'S3b'].map((id) => {
        const S3 = report.scenarios[id];
        return [
          `${id}_restart`,
          {
            downMsRequested: S3.downMsRequested,
            graceful: S3.gracefulShutdownLogged,
            downMs: S3.restart.downMs,
            startupMs: S3.restart.startupMs,
            resumeMsAfterServerReady: Object.fromEntries(Object.entries(S3.resumes).map(([k, v]) => [k, v?.msAfterServerReady ?? null])),
            socketAttemptsWhileDown: Object.fromEntries(Object.entries(S3.resumes).map(([k, v]) => [k, v?.socketAttemptsWhileDown ?? null])),
            allSameSeatAndRole: Object.values(S3.resumes).every((r) => r?.sameSeat && r?.sameRole),
            linesPrefixIdentical: S3.linesPrefixIdentical,
            turnIndexBeforeAfter: [S3.serverStateBeforeTerm.debate.turnIndex, S3.serverStateAfterResume.debate.turnIndex],
            deadlinesWhileDown: S3.deadlinesWhileDown.map((d) => d.turn),
            autoCommittedTurns: S3.autoCommittedTurns.map((t) => t.turn),
            playersRightAfterRestart:
              S3.serverStateRightAfterRestart?.players?.map((p) => ({ connected: p.connected, disconnectedAtMinusReadyMs: p.disconnectedAt != null ? p.disconnectedAt - S3.restart.readyAt : null })) ?? null,
            unrankedReasonAfter: S3.serverStateAfterResume.unrankedReason,
          },
        ];
      }),
    ),
    C2_control_clientOff62s_serverRunning: {
      absenceFlagged: report.scenarios.C2_control.serverStateAt62s.unrankedReason === 'absence',
      resumedSameSeat: report.scenarios.C2_control.sameSeat,
    },
    round1Final: report.round1.final,
  };
}

async function cleanup() {
  for (const c of clients) c.dispose();
  for (const s of servers) {
    if (!s.exited) {
      s.kill('SIGCONT');
      const r = await s.terminate('SIGTERM');
      log(`${s.label} 종료: code=${r?.code} signal=${r?.signal}${r?.forcedKill ? ' (강제)' : ''}`);
    }
  }
  report.serverLog = servers.flatMap((s) => s.logLines.map((l) => `${iso(l.at)} [${s.label}] ${l.line}`));
  report.serverProcessesLeft = servers.map((s) => ({ label: s.label, exited: s.exited, exit: s.exitInfo }));
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 무시 */
  }
}

const startedAt = Date.now();
try {
  await main();
} catch (e) {
  exitCode = 1;
  report.error = String(e?.stack ?? e);
  log(`실패: ${e?.message ?? e}`);
} finally {
  await cleanup();
  report.durationMs = Date.now() - startedAt;
  const failed = rec.checks.filter((c) => !c.ok);
  report.result = { checks: rec.checks.length, failed: failed.length, failedIds: failed.map((c) => c.id) };
  if (failed.length) exitCode = 1;
  await writeJson(path.join(OUT, 'report.json'), report);
  log(`보고서: ${path.relative(REPO_ROOT, path.join(OUT, 'report.json'))} — 검사 ${rec.checks.length}개, 실패 ${failed.length}개, ${(report.durationMs / 1000).toFixed(0)}초`);
  process.exit(exitCode);
}
