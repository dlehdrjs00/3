/**
 * WebSocket 전송 계층(room-core 계약 프로토콜 v1).
 *
 * - 연결마다 좌석 하나에 묶인다(joined/resumed 이후). 다시 create/join/resume 하면 새 좌석으로 다시 묶인다.
 * - 같은 좌석에 여러 연결(두 탭)을 허용하고, 뷰는 모두에게 발행한다.
 * - 좌석의 접속 상태(presence)가 바뀌면 같은 버전으로 뷰를 다시 발행한다.
 * - 방이 완전히 삭제되면 묶인 연결에 gone을 보내고 묶음을 푼다.
 * - 로그에는 메시지 본문·페이로드를 남기지 않는다(코드만).
 *
 * ARCHITECTURE 9.1
 * - S3: 연결마다 마지막으로 발행(push)한 뷰의 지문(serverNow 제외)을 기억하고, 같으면 다시 보내지 않는다.
 *   (상대가 손 내밀기를 숨기는 등 내 뷰가 바뀌지 않는 변경이 '같은 뷰 한 번 더'로 드러나지 않게) cmdResult의 뷰는 그대로 보낸다.
 * - S4·S5: 대입·자원 고갈 제한(limits로 조정, 기본값 DEFAULT_LIMITS). 넘으면 error code RATE_LIMITED(저장 안 함).
 *   IP당 동시 연결 수, 연결당 토큰 버킷(ping 제외), IP당 방 생성 수, IP당 join 실패 수(넘으면 창이 지날 때까지 조회 없이 거절),
 *   연결당 join 실패가 일정 수에 닿으면 연결을 닫는다. 역방향 프록시 뒤에서는 모든 연결이 한 IP로 보인다(한 호스트·LAN 배치 전제).
 * - N1(4단계 재검증): 다시 붙기로 연결당 토큰 버킷을 우회하지 못하게 한다.
 *   (1) 끊긴 연결의 버킷 잔량을 IP 상태에 남기고(같은 IP에서 끊긴 연결 중 가장 적은 잔량, 시간이 지나면 다시 참),
 *       같은 IP의 새 연결은 가득 찬 버킷이 아니라 그 잔량에서 시작한다.
 *   (2) IP 공용 토큰 버킷(ipBucketCapacity·ipRefillPerSecond): ping을 뺀 모든 메시지(create·join·resume·cmd 포함)는
 *       연결 버킷과 IP 버킷에서 토큰을 하나씩 쓴다. 둘 중 하나라도 비면 RATE_LIMITED(어느 쪽에서도 쓰지 않음).
 * - S14: create·join·resume의 문자열 필드가 문자열이 아니면 BAD_REQUEST.
 * - V1(9.3 처리 비용 폭주): 빈도 제한이 메시지 처리 비용까지 막는다.
 *   (1) ping도 연결당 작은 버킷(pingBucketCapacity·pingRefillPerSecond)으로 센다. 넘으면 error RATE_LIMITED(reqId 포함).
 *       클라이언트는 20초마다(+ 화면 복귀·온라인 복귀 때 한 번) ping하므로 정상 주기는 닿지 않는다.
 *       WebSocket 제어 ping 프레임(opcode 9)도 같은 버킷을 쓴다(autoPong 끔, 버킷 안에서만 pong. 넘치면 답하지 않는다).
 *   (2) 파싱 전 계량: 소켓이 받은 바이트를 ws 수신기보다 먼저 보고(prependListener('data')) 프레임 경계를 따라가며
 *       연결과 IP의 1초 창 프레임 수·바이트를 센다(maxFramesPerSecond·maxBytesPerSecond, maxIpFramesPerSecond·maxIpBytesPerSecond).
 *       앱 메시지뿐 아니라 제어 ping·pong, FIN 없는 프레임 뒤의 이어짐 프레임(길이 0 포함), close까지 모든 프레임을 센다(V1-B1).
 *       넘으면 오류 응답 없이 close 1008('flood') 뒤 읽기를 멈추고(pause) 잠시 뒤 terminate 한다.
 *       그 IP는 floodPenaltyMs 동안 새 연결을 받지 않는다(app.ts가 TCP 연결을 받자마자 끊고, 열린 연결의 업그레이드는 429).
 *   (3) WebSocket maxPayload(maxPayloadBytes, app.ts가 WebSocketServer에 넘김): 넘는 프레임은 ws가 1009로 닫고,
 *       이 계층은 그 연결을 곧 terminate 한다(닫는 동안 상대가 계속 보내는 바이트를 읽지 않게).
 *   (4) 쓰기 버퍼 상한(V1-B2): 상대가 읽지 않아 쌓이는 쓰기 버퍼(bufferedAmount)가 연결당 maxBufferedBytes,
 *       또는 그 IP 연결들의 합이 maxIpBufferedBytes를 넘으면(합은 자기 버퍼가 쌓인 연결에서만 확인) 그 연결을 바로 끊는다.
 *       보낼 때(응답·뷰·pong)와 생존 확인 때 검사한다. 생존 확인 ping에는 연결마다 무작위 값을 싣고, 같은 값의 pong만 살아 있다고 본다
 *       (읽지 않으면서 요청 없는 pong만 보내 연결을 붙잡아 두지 못하게).
 *   (5) HTTP 요청 빈도(V1-B3): IP당 1초 창 요청 수(maxHttpRequestsPerSecond, app.ts가 admitHttpRequest로 묻는다).
 *       넘으면 429(Connection: close)로 답하고 그 IP에 같은 벌점을 준다. 본문 있는 요청(app.ts가 413으로 끊음, V1-R2)도 센다.
 *   (6) IP 1초 창 유지(V1-R1): 같은 IP의 마지막 연결이 닫혀도 프레임·바이트 창과 HTTP 요청 창이 진행 중이면 IP 상태를 지우지 않는다
 *       (연결을 하나씩 열고 닫기를 반복해 IP 창을 매번 새로 시작하지 못하게). 그런 상태는 생존 확인 주기(30초)에 정리한다.
 *   (7) 업그레이드 전 HTTP 연결 수(V1-R2-잔여): IP당 동시에 열린 HTTP 연결(TCP 연결부터 업그레이드 요청·닫힘까지) 수 상한
 *       (maxHttpConnectionsPerIp, app.ts가 openHttpConnection으로 묻는다). 넘는 연결은 요청을 읽기 전에 끊는다(벌점 없음).
 *       요청 없이 연결을 많이 열어 둔 뒤 한꺼번에 본문·요청을 쓰는 몰림의 비용을 '상한 × 연결당 비용'으로 묶는다.
 *   제한으로 거절하는 연결(벌점 중·IP당 연결 수 상한)도 알린 뒤 읽기를 멈추고 곧 끊는다(닫는 동안 보내는 프레임을 처리하지 않게).
 *
 * 좌석 복구 계약 v2(7단계, contracts.ts R1~R8)
 * - create·join의 requestKey(문자열이 아니면 BAD_REQUEST, 형식은 room-core가 확인)와 recover 메시지를 room-core에 넘긴다.
 *   recover가 성공하면 그 좌석에 연결을 묶는다(resume과 같다). 모든 메시지는 기존 토큰 버킷·IP 버킷을 쓴다.
 * - R8 계수: 재실행 없이 복구한(recovered) create는 IP 방 생성 수에 세지 않는다. REQUEST_* 오류는 join 실패 수에 세지 않는다.
 *   방 생성 수·join 실패 창이 찼어도 같은 요청 키의 이전 실행 결과는 돌려준다(새로 실행하지는 않는다, room-core lookupRequest).
 *   recover{abandon}이 새 묘비를 남기는 것은 IP당 abandonWindowMs 창에 maxAbandonsPerWindow개까지다(넘으면 RATE_LIMITED, 저장 안 함).
 * - 로그에는 요청 키·해시를 남기지 않는다(오류 코드와 메시지 종류만).
 */
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import type { WebSocket, WebSocketServer } from 'ws';
import {
  ABANDON_WINDOW_MS,
  MAX_ABANDONS_PER_WINDOW,
  RoomError,
  type ClientMessage,
  type Clock,
  type JoinResult,
  type Requester,
  type ServerMessage,
} from '../../../packages/room-core/src/contracts.ts';
import type { RoomCore } from '../../../packages/room-core/src/roomCore.ts';

const REQ_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const HEARTBEAT_MS = 30_000;

/** 전송 계층 제한(ARCHITECTURE 9.1 S4·S5) */
export interface TransportLimits {
  /** IP당 동시 WebSocket 연결 수. 넘으면 error RATE_LIMITED를 보내고 연결을 닫는다(1013) */
  maxConnectionsPerIp: number;
  /** 연결당 토큰 버킷 용량. ping을 뺀 메시지 하나에 토큰 1개 */
  bucketCapacity: number;
  /** 연결당 토큰 버킷이 초당 채워지는 양 */
  refillPerSecond: number;
  /**
   * IP 공용 토큰 버킷 용량(N1). 같은 IP의 모든 연결이 나눠 쓴다(ping 제외, 메시지 하나에 토큰 1개).
   * 연결을 여럿 열거나 다시 붙어도 IP 전체 빈도가 이 버킷을 넘지 못한다.
   */
  ipBucketCapacity: number;
  /** IP 공용 토큰 버킷이 초당 채워지는 양(N1) */
  ipRefillPerSecond: number;
  /**
   * 연결당 ping 버킷 용량(V1). ping 하나에 토큰 1개, 넘으면 error RATE_LIMITED(reqId 포함). 토큰 버킷·IP 버킷과 따로.
   * WebSocket 제어 ping 프레임도 이 버킷을 쓴다(넘치면 pong 없이 버린다)
   */
  pingBucketCapacity: number;
  /** 연결당 ping 버킷이 초당 채워지는 양(V1) */
  pingRefillPerSecond: number;
  /**
   * 연결당 1초 창 프레임 상한(V1). ws가 프레임을 해석하기 전에 소켓이 받은 바이트에서 센다
   * (앱 메시지·제어 ping·pong·이어짐 프레임·close 등 종류와 무관하게 모든 프레임, V1-B1).
   * 넘으면 오류 응답 없이 close 1008 + IP 벌점. 정상 클라이언트의 최대 순간 버스트보다 넉넉히 위
   */
  maxFramesPerSecond: number;
  /** 연결당 1초 창 바이트 상한(V1, 소켓이 받은 바이트. 프레임 머리 포함) */
  maxBytesPerSecond: number;
  /** IP 전체(그 IP의 모든 연결 합) 1초 창 프레임 상한(V1). 넘게 만든 프레임의 연결을 닫는다 */
  maxIpFramesPerSecond: number;
  /** IP 전체 1초 창 바이트 상한(V1) */
  maxIpBytesPerSecond: number;
  /**
   * 프레임 홍수·HTTP 요청 홍수를 일으킨 IP의 새 연결을 거절하는 시간(ms, V1). 이미 열린 그 IP의 WebSocket 연결은 그대로 둔다.
   * 벌점 중 그 IP의 새 TCP 연결은 받자마자 끊고, 열린 HTTP 연결의 요청은 429. 0이면 벌점 없음
   */
  floodPenaltyMs: number;
  /**
   * 연결당 쓰기 버퍼 상한(바이트, V1-B2). 상대가 읽지 않아 서버 쪽에 쌓인 보낼 데이터(bufferedAmount)가 넘으면 연결을 바로 끊는다.
   * 정상 클라이언트는 느린 회선에서 몰린 응답(300개 방 뷰 약 78KiB × 수십 개)도 이 아래다
   */
  maxBufferedBytes: number;
  /** IP 전체 쓰기 버퍼 상한(바이트, V1-B2). 자기 버퍼가 쌓인 연결에 보낼 때 그 IP 연결들의 합이 넘으면 그 연결을 끊는다 */
  maxIpBufferedBytes: number;
  /** IP당 1초 창 HTTP 요청 수 상한(V1-B3, WebSocket 업그레이드 제외). 넘으면 429(Connection: close) + IP 벌점 */
  maxHttpRequestsPerSecond: number;
  /**
   * IP당 업그레이드 전 HTTP 연결의 동시 수 상한(V1-R2-잔여). TCP 연결을 받을 때부터 닫히거나 WebSocket 업그레이드 요청을 받을 때까지 센다
   * (WebSocket이 되면 maxConnectionsPerIp로 센다). 넘는 연결은 app.ts가 받자마자(요청을 읽기 전에) 끊는다. 벌점은 주지 않는다.
   * 벌점이 걸리기 전에 받아 둔 연결들이 한꺼번에 본문·요청을 써도 파싱하는 연결이 이 수까지만 되게 한다
   */
  maxHttpConnectionsPerIp: number;
  /** WebSocket 프레임(메시지) 최대 크기(바이트, V1). 넘으면 ws가 1009로 닫는다. app.ts가 WebSocketServer maxPayload로 넘긴다 */
  maxPayloadBytes: number;
  /** IP당 방 생성 제한 창(ms) */
  createWindowMs: number;
  /** 창 안에서 IP당 만들 수 있는 방 수 */
  maxCreatesPerWindow: number;
  /** IP당 join 실패 제한 창(ms) */
  joinFailWindowMs: number;
  /** 창 안에서 IP당 허용하는 join 실패(ROOM_NOT_FOUND·ROOM_FULL·ROOM_CLOSED) 수. 닿으면 창이 지날 때까지 조회 없이 RATE_LIMITED */
  maxJoinFailsPerWindow: number;
  /** 연결당 join 실패(제한으로 거절된 join 포함)가 이 수에 닿으면 연결을 닫는다(1008) */
  maxJoinFailsPerConnection: number;
  /** recover{abandon} 묘비 제한 창(ms, 좌석 복구 계약 v2 R8. 운영값 ABANDON_WINDOW_MS) */
  abandonWindowMs: number;
  /**
   * 창 안에서 IP당 recover{abandon}으로 새 'abandoned' 묘비를 남길 수 있는 수(R8. 운영값 MAX_ABANDONS_PER_WINDOW).
   * 넘으면 RATE_LIMITED(묘비를 남기지 않음). 'done' 복구·REQUEST_EXPIRED·abandon 없는 recover는 세지 않는다
   */
  maxAbandonsPerWindow: number;
  /** 제한 판정용 시계(ms). 기본 Date.now. 서버 시계(clock)와 따로 둔다(테스트의 가짜 서버 시계는 멈춰 있으므로) */
  now?: () => number;
}

/** 운영 기본값(ARCHITECTURE 9.1) */
export const DEFAULT_LIMITS: Readonly<TransportLimits> = Object.freeze({
  maxConnectionsPerIp: 50,
  bucketCapacity: 20,
  refillPerSecond: 5,
  // N1: 한 사람(탭 두세 개)의 정상 사용은 넉넉히 넘고, 연결 수십 개로 나눠 보내는 폭주는 막는 값
  ipBucketCapacity: 60,
  ipRefillPerSecond: 20,
  // V1: 정상 ping은 20초에 1번(+ 화면·온라인 복귀 때 1번)이다. 10개를 한꺼번에 써도 1초에 1개씩 다시 찬다
  pingBucketCapacity: 10,
  pingRefillPerSecond: 1,
  // V1: 정상 클라이언트의 이론상 최대는 1초 창에 약 620프레임·170KB다(재연결 직후 resume + 몰린 ack 300 + send 재전송,
  // RATE_LIMITED 자동 재시도가 0.5~2초 간격이라 대기 명령 하나가 한 창에 많아야 두 번). 그 3배 이상으로 둔다
  maxFramesPerSecond: 2000,
  maxBytesPerSecond: 1024 * 1024,
  // 같은 IP(NAT) 두 사람이 동시에 최대 버스트를 내도(약 1240프레임) 닿지 않는 값
  maxIpFramesPerSecond: 4000,
  maxIpBytesPerSecond: 2 * 1024 * 1024,
  floodPenaltyMs: 5000,
  // V1-B2: 300개 방 뷰(약 78KiB)를 100개 넘게 쌓아야 닿는 값. IP 합은 그 2배(같은 IP 두 사람이 함께 느린 회선이어도)
  maxBufferedBytes: 8 * 1024 * 1024,
  maxIpBufferedBytes: 16 * 1024 * 1024,
  // V1-B3: 페이지 한 번 여는 데 요청 3개(index.html·JS·CSS). 탭 수십 개를 한꺼번에 새로 고쳐도 닿지 않는 값
  maxHttpRequestsPerSecond: 200,
  // V1-R2-잔여: 브라우저는 호스트당 HTTP 연결 6개를 쓰고(탭이 여럿이어도 나눠 씀), WebSocket 연결은 업그레이드 요청을 받는 순간 빠진다.
  // 같은 IP(NAT)의 기기·브라우저 몇 개가 함께 써도 닿지 않고, 한꺼번에 쓰는 1바이트 청크 본문(연결당 약 0.35ms)의 합이 십여 ms인 값
  maxHttpConnectionsPerIp: 32,
  // 정상 최대 send 프레임은 약 11KB(뜻 선택 64개 + 원문 2000자까지 보이지 않는 문자로 채운 경우), 보통은 6KB 이하
  maxPayloadBytes: 32 * 1024,
  createWindowMs: 10 * 60 * 1000,
  maxCreatesPerWindow: 20,
  joinFailWindowMs: 60 * 1000,
  maxJoinFailsPerWindow: 10,
  maxJoinFailsPerConnection: 20,
  // 좌석 복구 계약 v2 R8: 계약 상수(10분 20개). 정상 사용자는 확인 못 한 요청 하나마다 많아야 한 번 쓴다
  abandonWindowMs: ABANDON_WINDOW_MS,
  maxAbandonsPerWindow: MAX_ABANDONS_PER_WINDOW,
});

/**
 * 테스트·E2E 전용: 한 IP(127.0.0.1)에서 방을 많이 만들고 명령을 몰아 보내는 시험용 넉넉한 값.
 * 운영 서버(main.ts 직접 실행)는 쓰지 않는다.
 */
export const RELAXED_LIMITS: Readonly<TransportLimits> = Object.freeze({
  maxConnectionsPerIp: 100_000,
  bucketCapacity: 1_000_000,
  refillPerSecond: 1_000_000,
  ipBucketCapacity: 1_000_000,
  ipRefillPerSecond: 1_000_000,
  pingBucketCapacity: 1_000_000,
  pingRefillPerSecond: 1_000_000,
  maxFramesPerSecond: 1_000_000_000,
  maxBytesPerSecond: Number.MAX_SAFE_INTEGER,
  maxIpFramesPerSecond: 1_000_000_000,
  maxIpBytesPerSecond: Number.MAX_SAFE_INTEGER,
  floodPenaltyMs: 0,
  // 쓰기 버퍼 상한·프레임 크기 상한은 빈도 제한이 아니므로 시험에서도 운영값 그대로(정상 메시지가 실제로 통과하는지 E2E가 함께 확인)
  maxBufferedBytes: 8 * 1024 * 1024,
  maxIpBufferedBytes: 16 * 1024 * 1024,
  maxHttpRequestsPerSecond: 1_000_000_000,
  maxHttpConnectionsPerIp: 100_000,
  maxPayloadBytes: 32 * 1024,
  createWindowMs: 10 * 60 * 1000,
  maxCreatesPerWindow: 1_000_000,
  joinFailWindowMs: 60 * 1000,
  maxJoinFailsPerWindow: 1_000_000,
  maxJoinFailsPerConnection: 1_000_000,
  abandonWindowMs: ABANDON_WINDOW_MS,
  maxAbandonsPerWindow: 1_000_000,
});

/** join 실패로 세는 코드 */
const JOIN_FAIL_CODES = new Set(['ROOM_NOT_FOUND', 'ROOM_FULL', 'ROOM_CLOSED']);

const LIMIT_MSG = {
  connections: '이 주소에서 연결이 너무 많아요. 다른 탭을 닫고 잠시 뒤 다시 시도해 주세요.',
  rate: '요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요.',
  creates: '방을 너무 많이 만들었어요. 잠시 뒤 다시 만들어 주세요.',
  joins: '입장 시도가 너무 많아요. 1분쯤 뒤에 다시 시도해 주세요.',
  abandons: '확인 요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.',
} as const;

/** 1초 고정 창 계량(V1): 창 시작 시각, 창 안의 프레임 수·바이트 */
interface Meter {
  start: number;
  frames: number;
  bytes: number;
}

/**
 * 프레임 경계 추적(V1-B1): 소켓이 받은 바이트를 ws 수신기와 같은 순서로 보며 프레임 머리만 읽고 페이로드는 건너뛴다.
 * (클라이언트 → 서버 프레임 머리: 2바이트 + 확장 길이 0·2·8바이트 + 마스크 키 0·4바이트, 최대 14바이트)
 */
export interface FrameScanner {
  /** 지금 프레임에서 아직 건너뛸 페이로드 바이트 */
  skip: number;
  /** 모으는 중인 프레임 머리 */
  head: Uint8Array;
  headLen: number;
}

export function newFrameScanner(): FrameScanner {
  return { skip: 0, head: new Uint8Array(14), headLen: 0 };
}

/**
 * chunk 안에서 머리가 끝난 프레임 수를 센다(길이 0 프레임 포함). limit을 넘으면 거기서 멈추고 limit+1을 돌려준다
 * (넘은 연결은 닫으므로 나머지는 볼 필요가 없다)
 */
export function scanFrames(sc: FrameScanner, chunk: Uint8Array, limit = Number.POSITIVE_INFINITY): number {
  let frames = 0;
  let i = 0;
  const n = chunk.length;
  while (i < n) {
    if (sc.skip > 0) {
      const k = Math.min(sc.skip, n - i);
      sc.skip -= k;
      i += k;
      continue;
    }
    sc.head[sc.headLen++] = chunk[i++];
    if (sc.headLen < 2) continue;
    const b1 = sc.head[1];
    const len7 = b1 & 0x7f;
    const need = 2 + (len7 === 126 ? 2 : len7 === 127 ? 8 : 0) + ((b1 & 0x80) !== 0 ? 4 : 0);
    if (sc.headLen < need) continue;
    let len = len7;
    if (len7 === 126) len = (sc.head[2] << 8) | sc.head[3];
    else if (len7 === 127) {
      len = 0;
      for (let k = 2; k < 10; k++) len = len * 256 + sc.head[k];
    }
    sc.headLen = 0;
    sc.skip = len;
    frames += 1;
    if (frames > limit) return frames;
  }
  return frames;
}

/** 프레임 홍수로 1008을 보낸 뒤 읽기를 멈추고 이만큼 뒤 소켓을 끊는다(close 프레임이 나갈 시간) */
const FLOOD_TERMINATE_MS = 250;
/** 1초 창 길이(ms) */
const METER_WINDOW_MS = 1000;
/** 생존 확인 ping에 싣는 무작위 값 길이(V1-B2) */
const HEARTBEAT_TOKEN_BYTES = 8;

interface Conn {
  id: number;
  ws: WebSocket;
  binding: Requester | null;
  alive: boolean;
  /** 연결한 IP(제한 판정용, 로그에 남기지 않는다) */
  ip: string;
  /** 토큰 버킷 */
  tokens: number;
  refilledAt: number;
  /** ping 버킷(V1) */
  ping: Bucket;
  /** 프레임·바이트 1초 창(V1) */
  meter: Meter;
  /** 받은 바이트의 프레임 경계(V1-B1). 소켓을 얻지 못했으면 null(그때는 앱 메시지 단위로 센다) */
  scanner: FrameScanner | null;
  /** 프레임 홍수로 닫았다(같은 연결에 벌점·닫기를 두 번 하지 않음) */
  flooded: boolean;
  /** 쓰기 버퍼 상한으로 끊었다(V1-B2) */
  dropped: boolean;
  /** 마지막 생존 확인 ping에 실은 값. 같은 값의 pong만 살아 있다고 본다(V1-B2) */
  heartbeatToken: Buffer | null;
  /** 이 연결의 join 실패 수 */
  joinFails: number;
  /** 제한으로 닫는 중: 이후 메시지는 처리하지 않는다 */
  closing: boolean;
  /** 마지막으로 발행(push)한 뷰의 지문(S3). 다른 방·좌석으로 다시 묶이면 비운다 */
  lastPush: { key: string; seatId: string; fp: string } | null;
}

/** 토큰 버킷 상태(잔량, 마지막으로 채운 시각) */
interface Bucket {
  tokens: number;
  at: number;
}

interface IpState {
  /** 이 IP의 열린 연결 */
  members: Set<Conn>;
  /** 성공한 방 생성 시각들(창 안) */
  creates: number[];
  /** join 실패 시각들(창 안) */
  joinFails: number[];
  /** recover{abandon}으로 새 묘비를 남긴 시각들(창 안, 좌석 복구 계약 v2 R8) */
  abandons: number[];
  /** IP 공용 토큰 버킷(N1) */
  bucket: Bucket;
  /** IP 전체 프레임·바이트 1초 창(V1) */
  meter: Meter;
  /** IP 전체 HTTP 요청 1초 창(V1-B3, bytes는 쓰지 않음) */
  http: Meter;
  /** 이 IP의 열린 업그레이드 전 HTTP 연결 수(V1-R2-잔여) */
  httpConns: number;
  /** HTTP 연결 수 상한으로 끊었다는 로그를 마지막으로 남긴 시각(1초에 한 번까지) */
  httpCapLoggedAt: number;
  /** 프레임 홍수 벌점: 이 시각까지 새 연결을 거절한다(V1) */
  penaltyUntil: number;
  /**
   * 끊긴 연결이 남긴 연결 버킷 잔량(N1). 같은 IP의 새 연결은 이 잔량(시간만큼 다시 찬 값)에서 시작한다.
   * 여러 연결이 끊기면 가장 적은 잔량을 남긴다. null이면 새 연결은 가득 찬 버킷으로 시작한다.
   */
  spare: Bucket | null;
}

/** 버킷을 지금 시각까지 채운 잔량(용량 상한) */
function refilled(b: Bucket, now: number, capacity: number, perSecond: number): number {
  const elapsed = Math.max(0, now - b.at);
  return Math.min(capacity, b.tokens + (elapsed * perSecond) / 1000);
}

/** 발행 뷰 지문: 방 버전 + serverNow를 뺀 뷰 */
function viewFingerprint(version: number, view: unknown): string {
  const body =
    view !== null && typeof view === 'object' && !Array.isArray(view) ? { ...(view as Record<string, unknown>), serverNow: 0 } : view;
  return createHash('sha256').update(JSON.stringify([version, body])).digest('base64');
}

/**
 * 1초 창이 아직 진행 중인가(V1-R1): 센 것이 있고 창 시작 뒤 METER_WINDOW_MS가 지나지 않았다.
 * 진행 중인 창이 있는 IP 상태는 마지막 연결이 닫혀도 지우지 않는다(지우면 같은 IP가 연결을 하나씩 열고 닫을 때마다 창이 새로 시작한다)
 */
function windowActive(m: Meter, now: number): boolean {
  return (m.frames > 0 || m.bytes > 0) && withinWindow(m.start, now);
}

/** at부터 METER_WINDOW_MS(1초)가 아직 지나지 않았다(at이 아직 오지 않은 시각이면 false) */
function withinWindow(at: number, now: number): boolean {
  return now >= at && now - at < METER_WINDOW_MS;
}

/** 창을 지금 시각으로 넘기고 프레임 frames개·bytes바이트를 더한다. 상한을 넘었으면 true */
function meterAdd(m: Meter, now: number, frames: number, bytes: number, maxFrames: number, maxBytes: number): boolean {
  if (now - m.start >= METER_WINDOW_MS || now < m.start) {
    m.start = now;
    m.frames = 0;
    m.bytes = 0;
  }
  m.frames += frames;
  m.bytes += bytes;
  return m.frames > maxFrames || m.bytes > maxBytes;
}

/** ws 'message' 데이터의 바이트 수(Buffer·ArrayBuffer·조각 배열) */
function byteLength(data: unknown): number {
  if (Buffer.isBuffer(data)) return data.length;
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (Array.isArray(data)) return data.reduce((n: number, b: unknown) => n + (Buffer.isBuffer(b) ? b.length : 0), 0);
  return typeof data === 'string' ? Buffer.byteLength(data) : 0;
}

function prune(times: number[], since: number): void {
  let i = 0;
  while (i < times.length && times[i] <= since) i++;
  if (i > 0) times.splice(0, i);
}

export interface Transport {
  /** 방에 접속 중인 좌석 집합(어댑터 presence 주입용) */
  presence(gameId: string, roomId: string): ReadonlySet<string>;
  /**
   * 이 IP의 새 연결을 받아도 되는가(V1). 프레임 홍수 벌점 중이면 false.
   * app.ts는 WebSocket 업그레이드 전에 물어 false면 HTTP 429로 끊는다(핸드셰이크 비용도 쓰지 않게)
   */
  admits(ip: string): boolean;
  /**
   * HTTP 요청 하나를 그 IP의 1초 창에 센다(V1-B3). 벌점 중이거나 상한을 넘으면 false(넘긴 요청은 그 IP에 벌점).
   * app.ts는 false면 429(Connection: close)로 답하고 연결을 닫는다
   */
  admitHttpRequest(ip: string): boolean;
  /**
   * 본문 있는 HTTP 요청을 보낸 IP에 벌점을 준다(V1-R2). 앱은 GET·HEAD만 쓰고 본문을 받지 않으므로, 실수든 장난이든
   * 그 IP의 새 연결을 floodPenaltyMs 동안 받지 않는다(이미 열린 WebSocket은 그대로, 0이면 벌점 없음).
   * 요청 창에는 app.ts가 admitHttpRequest로 따로 센다. 새로 벌점을 줬으면 true(app.ts가 그때만 로그를 남긴다)
   */
  penalizeHttpBody(ip: string): boolean;
  /**
   * 업그레이드 전 HTTP 연결 하나를 그 IP에 센다(V1-R2-잔여, app.ts가 TCP 연결을 받을 때 묻는다).
   * 그 IP의 열린 HTTP 연결이 maxHttpConnectionsPerIp에 닿았으면 세지 않고 null(app.ts가 요청을 읽기 전에 끊는다. 로그는 IP당 1초에 한 줄).
   * 셌으면 해제 함수를 돌려준다. app.ts는 연결이 닫히거나 업그레이드 요청을 받을 때 부른다(여러 번 불러도 한 번만 뺀다)
   */
  openHttpConnection(ip: string): (() => void) | null;
  /** 테스트·진단용: 그 IP의 열린 업그레이드 전 HTTP 연결 수(V1-R2-잔여) */
  httpConnectionCount(ip: string): number;
  /** 테스트·진단용: 생존 확인(30초마다 하는 것)을 지금 한 번 한다 */
  heartbeat(): void;
  /** 현재 연결 수(테스트·상태 확인용) */
  connectionCount(): number;
  /** 기억하고 있는 IP 상태 수(테스트·진단용, V1-R1: 창이 끝난 연결 없는 IP는 생존 확인 때 정리된다) */
  ipStateCount(): number;
  close(): void;
}

export interface TransportOptions {
  wss: WebSocketServer;
  core: RoomCore;
  clock: Clock;
  log?: (line: string) => void;
  /** 제한값(빠진 항목은 DEFAULT_LIMITS) */
  limits?: Partial<TransportLimits>;
}

const roomKey = (gameId: string, roomId: string) => `${gameId}\u0000${roomId}`;

export function createTransport(opts: TransportOptions): Transport {
  const { wss, core, clock } = opts;
  const log = opts.log ?? ((line: string) => console.log(line));
  const limits: TransportLimits = { ...DEFAULT_LIMITS, ...(opts.limits ?? {}) };
  const limitNow = limits.now ?? (() => Date.now());
  const ips = new Map<string, IpState>();
  const conns = new Set<Conn>();
  /** roomKey → seatId → 연결들 */
  const rooms = new Map<string, Map<string, Set<Conn>>>();
  const pending = new Set<string>();
  let flushScheduled = false;
  let nextId = 1;
  let closed = false;

  function sendTo(conn: Conn, msg: ServerMessage): void {
    if (conn.dropped || conn.ws.readyState !== conn.ws.OPEN) return;
    try {
      // V1-B2: UTF-8 바이트로 바꿔 텍스트 프레임으로 보낸다. 문자열을 그대로 넘기면 소켓 쓰기 대기열에 JS 문자열로 남고
      // bufferedAmount가 바이트가 아니라 UTF-16 단위로 세어져(한국어는 실제 바이트의 1/3) 쓰기 버퍼 상한이 어긋난다
      conn.ws.send(Buffer.from(JSON.stringify(msg), 'utf8'), { binary: false });
    } catch {
      // 끊어지는 중인 연결은 무시
    }
    checkBacklog(conn);
  }

  /**
   * 쓰기 버퍼 상한(V1-B2): 이 연결에 쌓인 보낼 데이터가 연결 상한을 넘거나, 자기 버퍼가 쌓인 상태에서 그 IP 연결들의 합이
   * IP 상한을 넘으면 연결을 바로 끊는다(읽지 않는 상대에게는 close 프레임도 닿지 않으므로 terminate). 끊었으면 true.
   * 잘 읽는 연결은 보낸 데이터가 곧바로 커널로 넘어가 버퍼가 0이므로 IP 합은 거의 계산하지 않는다
   */
  function checkBacklog(conn: Conn): boolean {
    if (conn.dropped) return true;
    const own = conn.ws.bufferedAmount;
    if (own <= 0) return false;
    let over = own > limits.maxBufferedBytes;
    if (!over) {
      const st = ips.get(conn.ip);
      if (st) {
        let sum = 0;
        for (const c of st.members) if (!c.dropped) sum += c.ws.bufferedAmount;
        over = sum > limits.maxIpBufferedBytes;
      }
    }
    if (!over) return false;
    conn.dropped = true;
    conn.closing = true;
    log('[ws] 읽지 않는 연결의 쓰기 버퍼가 상한을 넘어 끊음');
    try {
      conn.ws.terminate();
    } catch {
      // 이미 닫힘
    }
    return true;
  }

  function seatConns(gameId: string, roomId: string): Map<string, Set<Conn>> | undefined {
    return rooms.get(roomKey(gameId, roomId));
  }

  /** 좌석에서 연결을 떼어 낸다. 그 좌석의 마지막 연결이었으면 true(접속 상태 변화) */
  function unbind(conn: Conn): Requester | null {
    const b = conn.binding;
    if (!b) return null;
    conn.binding = null;
    conn.lastPush = null;
    const key = roomKey(b.gameId, b.roomId);
    const seats = rooms.get(key);
    const set = seats?.get(b.seatId);
    if (!seats || !set) return null;
    set.delete(conn);
    if (set.size > 0) return null;
    seats.delete(b.seatId);
    if (seats.size === 0) rooms.delete(key);
    return b;
  }

  /** 연결을 좌석에 묶는다. 그 좌석의 첫 연결이면 true(접속 상태 변화) */
  function bind(conn: Conn, r: Requester): boolean {
    const prev = unbind(conn);
    if (prev) schedule(prev.gameId, prev.roomId);
    conn.binding = { gameId: r.gameId, roomId: r.roomId, seatId: r.seatId };
    conn.lastPush = null;
    const key = roomKey(r.gameId, r.roomId);
    let seats = rooms.get(key);
    if (!seats) {
      seats = new Map();
      rooms.set(key, seats);
    }
    let set = seats.get(r.seatId);
    if (!set) {
      set = new Set();
      seats.set(r.seatId, set);
    }
    const first = set.size === 0;
    set.add(conn);
    return first;
  }

  /** 방 뷰 재발행 예약(같은 동기 구간의 여러 변경을 한 번에, 명령 응답 뒤에 보낸다) */
  function schedule(gameId: string, roomId: string): void {
    pending.add(roomKey(gameId, roomId));
    if (flushScheduled) return;
    flushScheduled = true;
    queueMicrotask(flush);
  }

  function flush(): void {
    flushScheduled = false;
    const keys = [...pending];
    pending.clear();
    for (const key of keys) {
      const [gameId, roomId] = key.split('\u0000');
      publishRoom(gameId, roomId);
    }
  }

  function publishRoom(gameId: string, roomId: string): void {
    const seats = seatConns(gameId, roomId);
    if (!seats) return;
    const key = roomKey(gameId, roomId);
    for (const [seatId, set] of [...seats]) {
      let snap: ReturnType<RoomCore['snapshot']>;
      try {
        snap = core.snapshot(gameId, roomId, seatId);
      } catch (e) {
        log(`[ws] 뷰 생성 오류 code=${e instanceof RoomError ? e.code : 'INTERNAL'}`);
        continue;
      }
      const fp = snap === null ? '' : viewFingerprint(snap.version, snap.view);
      for (const conn of [...set]) {
        if (snap === null) {
          sendTo(conn, { t: 'gone', gameId, roomId });
          unbind(conn);
        } else {
          // S3: 이 연결에 마지막으로 발행한 뷰와 같으면(serverNow만 다르면) 다시 보내지 않는다
          const last = conn.lastPush;
          if (last && last.key === key && last.seatId === seatId && last.fp === fp) continue;
          sendTo(conn, { t: 'view', gameId, roomId, version: snap.version, view: snap.view });
          conn.lastPush = { key, seatId, fp };
        }
      }
    }
  }

  // ---- 제한(S4·S5) ----

  function ipState(ip: string): IpState {
    let st = ips.get(ip);
    if (!st) {
      const t = limitNow();
      st = {
        members: new Set(),
        creates: [],
        joinFails: [],
        abandons: [],
        bucket: { tokens: limits.ipBucketCapacity, at: t },
        spare: null,
        meter: { start: t, frames: 0, bytes: 0 },
        http: { start: t, frames: 0, bytes: 0 },
        httpConns: 0,
        httpCapLoggedAt: Number.NEGATIVE_INFINITY,
        penaltyUntil: 0,
      };
      ips.set(ip, st);
    }
    return st;
  }

  /**
   * 연결이 없고 창 기록이 비었으며 두 버킷이 다시 가득 찬 IP 상태는 지운다
   * (지운 뒤 새로 만들어도 같은 상태: 가득 찬 버킷, 잔량 없음, 빈 1초 창, 벌점 없음).
   * V1-R1: 프레임·바이트 1초 창(meter)이나 HTTP 요청 1초 창(http)이 아직 진행 중이면 지우지 않는다. 그런 상태는 창이 끝난 뒤
   * 생존 확인 주기(30초)의 정리가 지운다. 기억하는 나머지 상태(방 생성·join 실패 기록, 버킷 잔량, 벌점)도 같은 원리로 다 지난 뒤에만 지운다.
   * V1-R2-잔여: 열린 업그레이드 전 HTTP 연결이 있거나, 연결 수 상한 로그를 남긴 지 1초가 안 됐으면 지우지 않는다
   * (HTTP 연결이 닫힐 때마다 다시 묻는다)
   */
  function dropIpIfIdle(ip: string): void {
    const st = ips.get(ip);
    if (!st) return;
    const t = limitNow();
    prune(st.creates, t - limits.createWindowMs);
    prune(st.joinFails, t - limits.joinFailWindowMs);
    prune(st.abandons, t - limits.abandonWindowMs);
    if (st.spare && refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) >= limits.bucketCapacity) st.spare = null;
    const ipFull = refilled(st.bucket, t, limits.ipBucketCapacity, limits.ipRefillPerSecond) >= limits.ipBucketCapacity;
    const penalized = st.penaltyUntil > t;
    const windowsOver = !windowActive(st.meter, t) && !windowActive(st.http, t) && !withinWindow(st.httpCapLoggedAt, t);
    if (
      st.members.size === 0 &&
      st.httpConns === 0 &&
      st.creates.length === 0 &&
      st.joinFails.length === 0 &&
      st.abandons.length === 0 &&
      st.spare === null &&
      ipFull &&
      !penalized &&
      windowsOver
    ) {
      ips.delete(ip);
    }
  }

  /** 프레임 홍수 벌점 중인가(V1) */
  function penalized(ip: string): boolean {
    const st = ips.get(ip);
    return st !== undefined && st.penaltyUntil > limitNow();
  }

  /** 그 IP에 벌점을 준다(floodPenaltyMs 동안 새 연결 거절, 0이면 없음) */
  function penalize(st: IpState): void {
    if (limits.floodPenaltyMs <= 0) return;
    st.penaltyUntil = Math.max(st.penaltyUntil, limitNow() + limits.floodPenaltyMs);
  }

  /** ping 버킷에서 토큰 하나(V1). 모자라면 false */
  function takePing(conn: Conn): boolean {
    const t = limitNow();
    const tokens = refilled(conn.ping, t, limits.pingBucketCapacity, limits.pingRefillPerSecond);
    if (tokens < 1) {
      conn.ping = { tokens, at: t };
      return false;
    }
    conn.ping = { tokens: tokens - 1, at: t };
    return true;
  }

  /**
   * 파싱 전 계량(V1): 연결과 IP의 1초 창에 프레임 frames개·bytes바이트를 더한다. 어느 쪽이든 상한을 넘으면 false.
   * IP 창은 그 IP의 모든 연결이 함께 쓴다(넘게 만든 프레임을 보낸 연결을 닫는다)
   */
  function meterFrames(conn: Conn, frames: number, bytes: number): boolean {
    const t = limitNow();
    const connOver = meterAdd(conn.meter, t, frames, bytes, limits.maxFramesPerSecond, limits.maxBytesPerSecond);
    const ipOver = meterAdd(ipState(conn.ip).meter, t, frames, bytes, limits.maxIpFramesPerSecond, limits.maxIpBytesPerSecond);
    return !connOver && !ipOver;
  }

  /**
   * 소켓이 받은 바이트(V1-B1): ws 수신기보다 먼저 프레임 수·바이트를 센다(prependListener). 넘으면 이 조각을 ws가 해석하기 전에
   * closing으로 표시하므로 이 조각과 그 뒤의 메시지·ping은 처리하지 않는다. 닫는 중인 연결(join 실패 상한 1008 등)도 계속 센다
   */
  function onRawData(conn: Conn, chunk: Buffer): void {
    if (conn.flooded || conn.dropped || !conn.scanner) return;
    const frames = scanFrames(conn.scanner, chunk, limits.maxFramesPerSecond);
    if (!meterFrames(conn, frames, chunk.length)) closeForFlood(conn);
  }

  /**
   * 프레임 홍수로 닫기(V1): 오류 응답 없이 close 1008, 읽기를 멈추고(이미 받은 조각은 ws가 마저 넘기지만 onMessage·ping 처리가 버린다)
   * 잠시 뒤 terminate. 그 IP에 벌점을 준다(새 연결 거절). 로그에는 IP·내용을 남기지 않는다
   */
  function closeForFlood(conn: Conn): void {
    if (conn.flooded) return;
    conn.flooded = true;
    conn.closing = true;
    penalize(ipState(conn.ip));
    log('[ws] 처리 비용 폭주(프레임 홍수)로 연결을 닫음 code=1008');
    try {
      conn.ws.close(1008, 'flood');
    } catch {
      // 아래 terminate로 정리
    }
    terminateSoon(conn.ws);
  }

  /** 읽기를 멈추고 잠시 뒤 소켓을 끊는다(닫는 동안 상대가 계속 보내는 바이트를 읽고 버리느라 CPU를 쓰지 않게) */
  function terminateSoon(ws: WebSocket): void {
    try {
      ws.pause();
    } catch {
      // 무시
    }
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        // 이미 닫힘
      }
    }, FLOOD_TERMINATE_MS);
    timer.unref?.();
  }

  /** 연결 버킷과 IP 공용 버킷에서 토큰을 하나씩 쓴다. 어느 하나라도 모자라면 쓰지 않고 false */
  function takeToken(conn: Conn): boolean {
    const t = limitNow();
    conn.tokens = refilled({ tokens: conn.tokens, at: conn.refilledAt }, t, limits.bucketCapacity, limits.refillPerSecond);
    conn.refilledAt = t;
    const st = ipState(conn.ip);
    st.bucket = { tokens: refilled(st.bucket, t, limits.ipBucketCapacity, limits.ipRefillPerSecond), at: t };
    if (conn.tokens >= 1 && st.bucket.tokens >= 1) {
      conn.tokens -= 1;
      st.bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  /** 새 연결의 시작 잔량: 같은 IP에서 끊긴 연결이 남긴 잔량(시간만큼 다시 찬 값), 없으면 가득 */
  function startTokens(st: IpState, t: number): number {
    return st.spare ? refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) : limits.bucketCapacity;
  }

  /** 끊긴 연결의 잔량을 IP 상태에 남긴다(이미 남은 것보다 적을 때만) */
  function keepSpare(conn: Conn): void {
    const st = ips.get(conn.ip);
    if (!st) return;
    const t = limitNow();
    const mine = refilled({ tokens: conn.tokens, at: conn.refilledAt }, t, limits.bucketCapacity, limits.refillPerSecond);
    const kept = st.spare ? refilled(st.spare, t, limits.bucketCapacity, limits.refillPerSecond) : limits.bucketCapacity;
    st.spare = { tokens: Math.min(mine, kept), at: t };
  }

  /** join 실패 하나를 센다(IP 창 + 연결). 연결 상한에 닿으면 true */
  function countJoinFail(conn: Conn, recordForIp: boolean): boolean {
    if (recordForIp) ipState(conn.ip).joinFails.push(limitNow());
    conn.joinFails += 1;
    return conn.joinFails >= limits.maxJoinFailsPerConnection;
  }

  /** 제한으로 닫기(join 실패 상한 1008): 알린 뒤 읽기를 멈추고 곧 끊는다(닫는 동안 상대가 계속 보내는 프레임을 읽지 않게) */
  function closeForLimit(conn: Conn, code: number, reason: string): void {
    conn.closing = true;
    try {
      conn.ws.close(code, reason);
    } catch {
      // 아래 terminate로 정리
    }
    terminateSoon(conn.ws);
  }

  const unsubscribe = core.onRoomChanged((gameId, roomId) => schedule(gameId, roomId));

  function errorReply(conn: Conn, reqId: string | undefined, code: string, message: string): void {
    sendTo(conn, reqId === undefined ? { t: 'error', code, message } : { t: 'error', reqId, code, message });
  }

  /**
   * 입장류(create·join·resume·recover) 결과를 연결에 묶고 joined로 답한다. run이 null을 돌려주면(lookupRequest의 기록 없음)
   * 아무것도 하지 않고 null. 결과(recovered 포함)를 돌려준다(R8 계수용)
   */
  function handleJoinLike(conn: Conn, reqId: string, run: () => JoinResult | null): JoinResult | null {
    const result = run();
    if (result === null) return null;
    const r: Requester = { gameId: result.gameId, roomId: result.roomId, seatId: result.seatId };
    const first = bind(conn, r);
    // 접속 상태를 반영한 뷰로 바꿔 보낸다
    const snap = core.snapshot(r.gameId, r.roomId, r.seatId);
    if (snap) {
      result.version = snap.version;
      result.view = snap.view;
    }
    sendTo(conn, { t: 'joined', reqId, result });
    if (first) schedule(r.gameId, r.roomId);
    return result;
  }

  function onMessage(conn: Conn, data: unknown, isBinary: boolean): void {
    if (conn.closing) return;
    // V1: 프레임은 소켓 단계(onRawData)에서 이미 셌다. 소켓을 얻지 못한 연결만 여기서 메시지 단위로 센다
    if (!conn.scanner && !meterFrames(conn, 1, byteLength(data))) {
      closeForFlood(conn);
      return;
    }
    if (isBinary) {
      if (!takeToken(conn)) return errorReply(conn, undefined, 'RATE_LIMITED', LIMIT_MSG.rate);
      errorReply(conn, undefined, 'BAD_REQUEST', '텍스트(JSON) 메시지만 받을 수 있어요.');
      return;
    }
    let msg: unknown;
    try {
      msg = JSON.parse(String(data));
    } catch {
      if (!takeToken(conn)) return errorReply(conn, undefined, 'RATE_LIMITED', LIMIT_MSG.rate);
      errorReply(conn, undefined, 'BAD_JSON', 'JSON 형식이 아니에요.');
      return;
    }
    const obj = typeof msg === 'object' && msg !== null && !Array.isArray(msg) ? (msg as Record<string, unknown>) : null;
    const reqId = obj && typeof obj.reqId === 'string' && REQ_ID_RE.test(obj.reqId) ? obj.reqId : undefined;
    // 토큰 버킷: ping을 뺀 모든 메시지(형식이 틀린 것 포함)에 토큰 1개. ping은 따로 작은 ping 버킷(V1)
    if (obj && obj.t === 'ping') {
      if (!takePing(conn)) {
        errorReply(conn, reqId, 'RATE_LIMITED', LIMIT_MSG.rate);
        return;
      }
    } else if (!takeToken(conn)) {
      errorReply(conn, reqId, 'RATE_LIMITED', LIMIT_MSG.rate);
      return;
    }
    if (!obj) {
      errorReply(conn, undefined, 'BAD_REQUEST', '요청 형식이 올바르지 않아요.');
      return;
    }
    const m = obj;
    const t = m.t;
    const known = t === 'create' || t === 'join' || t === 'resume' || t === 'recover' || t === 'cmd' || t === 'ping';
    if (!known) {
      errorReply(conn, reqId, 'UNKNOWN_TYPE', '알 수 없는 메시지 종류예요.');
      return;
    }
    if (reqId === undefined) {
      errorReply(conn, undefined, 'BAD_REQUEST', 'reqId(1~64자)가 필요해요.');
      return;
    }
    const cm = m as ClientMessage;
    try {
      switch (cm.t) {
        case 'ping':
          sendTo(conn, { t: 'pong', reqId, serverNow: clock.now() });
          return;
        case 'create': {
          if (typeof cm.gameId !== 'string') throw new RoomError('BAD_REQUEST', '게임 ID가 필요해요.');
          if (cm.requestKey !== undefined && typeof cm.requestKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '요청 키 형식이 올바르지 않아요.');
          }
          const st = ipState(conn.ip);
          const t0 = limitNow();
          prune(st.creates, t0 - limits.createWindowMs);
          const gameId = cm.gameId;
          const requestKey = cm.requestKey;
          if (st.creates.length >= limits.maxCreatesPerWindow) {
            // R8: 창이 찼어도 같은 요청 키로 이미 만든 방은 되찾는다(새로 만들지 않으므로 세지 않는다). 기록이 없으면 RATE_LIMITED
            if (requestKey !== undefined && handleJoinLike(conn, reqId, () => core.lookupRequest(gameId, 'create', cm.options, requestKey))) {
              return;
            }
            throw new RoomError('RATE_LIMITED', LIMIT_MSG.creates);
          }
          const result = handleJoinLike(conn, reqId, () => core.create(gameId, cm.options, conn.binding, requestKey));
          // 만들어진 방만 센다(실패한 요청은 위 토큰 버킷이 막는다). R8: 재실행 없이 복구한 것은 세지 않는다
          if (result && result.recovered !== true) st.creates.push(t0);
          return;
        }
        case 'join': {
          if (typeof cm.gameId !== 'string' || typeof cm.code !== 'string') {
            throw new RoomError('BAD_REQUEST', '게임 ID와 초대 코드가 필요해요.');
          }
          if (cm.requestKey !== undefined && typeof cm.requestKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '요청 키 형식이 올바르지 않아요.');
          }
          const gameId = cm.gameId;
          const code = cm.code;
          const requestKey = cm.requestKey;
          const st = ipState(conn.ip);
          prune(st.joinFails, limitNow() - limits.joinFailWindowMs);
          if (st.joinFails.length >= limits.maxJoinFailsPerWindow) {
            // R8: 같은 요청 키로 이미 앉은 좌석은 코드를 조회하지 않고 되찾는다(256비트 키라 대입과 무관, 세지 않음).
            // REQUEST_KEY_REUSED·REQUEST_EXPIRED도 그대로 답한다(세지 않음)
            if (requestKey !== undefined && handleJoinLike(conn, reqId, () => core.lookupRequest(gameId, 'join', code, requestKey))) {
              return;
            }
            // 창이 지날 때까지 코드를 조회하지 않는다(대입 차단). 이 거절도 연결의 실패로 센다
            const tooMany = countJoinFail(conn, false);
            errorReply(conn, reqId, 'RATE_LIMITED', LIMIT_MSG.joins);
            if (tooMany) closeForLimit(conn, 1008, 'too many failed joins');
            return;
          }
          try {
            // REQUEST_* 오류는 JOIN_FAIL_CODES가 아니므로 join 실패로 세지 않는다(R8)
            handleJoinLike(conn, reqId, () => core.join(gameId, code, requestKey));
          } catch (e) {
            if (e instanceof RoomError && JOIN_FAIL_CODES.has(e.code)) {
              const tooMany = countJoinFail(conn, true);
              errorReply(conn, reqId, e.code, e.message);
              if (tooMany) closeForLimit(conn, 1008, 'too many failed joins');
              return;
            }
            throw e;
          }
          return;
        }
        case 'resume': {
          if (typeof cm.gameId !== 'string' || typeof cm.roomId !== 'string' || typeof cm.reconnectKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '게임 ID, 방 ID와 재접속 키가 필요해요.');
          }
          const { gameId, roomId, reconnectKey } = cm;
          handleJoinLike(conn, reqId, () => core.resume(gameId, roomId, reconnectKey));
          return;
        }
        case 'recover': {
          // 좌석 복구 계약 v2 R4: 실행하지 않고 결과만 되찾는다. 성공하면 그 좌석에 묶는다(resume과 같다)
          if (typeof cm.gameId !== 'string' || typeof cm.requestKey !== 'string') {
            throw new RoomError('BAD_REQUEST', '게임 ID와 요청 키가 필요해요.');
          }
          if (cm.abandon !== undefined && typeof cm.abandon !== 'boolean') {
            throw new RoomError('BAD_REQUEST', 'abandon은 참·거짓이어야 해요.');
          }
          const { gameId, requestKey } = cm;
          const abandon = cm.abandon === true;
          const st = ipState(conn.ip);
          const t0 = limitNow();
          prune(st.abandons, t0 - limits.abandonWindowMs);
          // R8: 묘비 창이 찼으면 묘비 없이 확인만 한다('done'은 되찾고, 묘비가 필요한 '기록 없음'만 RATE_LIMITED)
          const full = abandon && st.abandons.length >= limits.maxAbandonsPerWindow;
          try {
            handleJoinLike(conn, reqId, () => core.recover(gameId, requestKey, abandon && !full));
          } catch (e) {
            if (e instanceof RoomError && e.code === 'REQUEST_NOT_FOUND' && abandon) {
              if (full) throw new RoomError('RATE_LIMITED', LIMIT_MSG.abandons);
              // 기록 없음 + abandon: room-core가 같은 트랜잭션에서 새 묘비를 남겼다
              st.abandons.push(t0);
            }
            throw e;
          }
          return;
        }
        case 'cmd': {
          if (!conn.binding) throw new RoomError('NOT_BOUND', '먼저 방에 들어가야 해요.');
          const response = core.command(conn.binding, cm.env);
          sendTo(conn, { t: 'cmdResult', reqId, response });
          if (response.view === null) {
            // 방이 이미 삭제됨
            const b = conn.binding;
            if (b) {
              sendTo(conn, { t: 'gone', gameId: b.gameId, roomId: b.roomId });
              unbind(conn);
            }
          }
          return;
        }
      }
    } catch (e) {
      if (e instanceof RoomError) {
        if (e.code === 'INTERNAL') log(`[ws] 처리 오류 t=${cm.t} code=INTERNAL`);
        errorReply(conn, reqId, e.code, e.message);
      } else {
        log(`[ws] 예기치 못한 오류 t=${cm.t}`);
        errorReply(conn, reqId, 'INTERNAL', '서버 내부 오류예요. 잠시 뒤 다시 시도해 주세요.');
      }
    }
  }

  /** 제한으로 받지 않는 연결: 알리고 닫은 뒤 읽기를 멈추고 곧 끊는다(닫는 동안 보내는 프레임을 처리하지 않게) */
  function rejectConnection(ws: WebSocket, message: string, code: number, reason: string): void {
    ws.on('error', () => {});
    try {
      ws.send(JSON.stringify({ t: 'error', code: 'RATE_LIMITED', message } satisfies ServerMessage));
    } catch {
      // 무시
    }
    try {
      ws.close(code, reason);
    } catch {
      // 아래 terminate로 정리
    }
    terminateSoon(ws);
  }

  wss.on('connection', (ws: WebSocket, req?: IncomingMessage) => {
    if (closed) {
      ws.close(1001, 'server closing');
      terminateSoon(ws);
      return;
    }
    const socket: Socket | undefined = req?.socket;
    const ip = socket?.remoteAddress ?? 'unknown';
    if (penalized(ip)) {
      // V1 벌점 중(보통은 app.ts가 TCP 연결·업그레이드 단계에서 거절한다)
      rejectConnection(ws, LIMIT_MSG.rate, 1013, 'try again later');
      return;
    }
    const st = ipState(ip);
    if (st.members.size >= limits.maxConnectionsPerIp) {
      // IP당 동시 연결 상한: 알리고 닫는다(이 연결은 세지 않는다)
      rejectConnection(ws, LIMIT_MSG.connections, 1013, 'too many connections');
      return;
    }
    const t0 = limitNow();
    const conn: Conn = {
      id: nextId++,
      ws,
      binding: null,
      alive: true,
      ip,
      // N1: 다시 붙어도 가득 찬 버킷으로 시작하지 않는다(같은 IP에서 끊긴 연결의 잔량을 이어받음)
      tokens: startTokens(st, t0),
      refilledAt: t0,
      ping: { tokens: limits.pingBucketCapacity, at: t0 },
      meter: { start: t0, frames: 0, bytes: 0 },
      scanner: socket ? newFrameScanner() : null,
      flooded: false,
      dropped: false,
      heartbeatToken: null,
      joinFails: 0,
      closing: false,
      lastPush: null,
    };
    st.members.add(conn);
    conns.add(conn);
    // V1-B1: ws 수신기보다 먼저 받은 바이트를 센다. ws가 업그레이드 뒤 남은 바이트(head)를 소켓에 되돌려 넣고 'data'를 다음 틱부터
    // 흘리므로, 여기서 붙이면 업그레이드 직후의 첫 바이트부터 ws와 같은 바이트를 본다
    socket?.prependListener('data', (chunk: Buffer) => onRawData(conn, chunk));
    ws.on('ping', (data: Buffer) => {
      // 제어 ping(autoPong 끔): 앱 ping과 같은 버킷 안에서만 답한다. 넘치거나 닫는 중이면 답하지 않는다(오류 응답도 없음)
      if (conn.closing || conn.dropped || !takePing(conn)) return;
      try {
        ws.pong(data);
      } catch {
        // 끊어지는 중
      }
      checkBacklog(conn);
    });
    ws.on('pong', (data: Buffer) => {
      // V1-B2: 마지막 생존 확인 ping에 실은 값과 같은 pong만 살아 있다는 뜻으로 본다(요청 없는 pong은 무시)
      if (conn.heartbeatToken && Buffer.isBuffer(data) && data.equals(conn.heartbeatToken)) conn.alive = true;
    });
    ws.on('message', (data, isBinary) => onMessage(conn, data, isBinary));
    ws.on('close', () => {
      conns.delete(conn);
      const ipst = ips.get(conn.ip);
      if (ipst) ipst.members.delete(conn);
      keepSpare(conn);
      dropIpIfIdle(conn.ip);
      const left = unbind(conn);
      if (left && !closed) schedule(left.gameId, left.roomId);
    });
    ws.on('error', () => {
      // 받기 오류(maxPayload 초과 1009, 잘못된 프레임 1002 등): ws가 close 프레임을 보낸다.
      // 상대가 계속 보내는 바이트를 30초(ws closeTimeout) 동안 읽고 버리지 않도록 곧 끊는다(V1). 정리는 close 이벤트에서
      if (!conn.closing) {
        conn.closing = true;
        terminateSoon(ws);
      }
    });
  });

  /** 생존 확인: 지난 확인에 답하지 않은 연결은 끊고, 쓰기 버퍼 상한을 보고, 연결마다 새 무작위 값을 실은 ping을 보낸다 */
  function heartbeat(): void {
    // 창이 지난 IP 기록 정리(연결이 없는 IP. 마지막 연결이 닫힐 때 1초 창이 진행 중이라 남겨 둔 IP도 여기서 지운다, V1-R1)
    for (const ip of [...ips.keys()]) dropIpIfIdle(ip);
    for (const conn of [...conns]) {
      if (!conn.alive) {
        conn.ws.terminate();
        continue;
      }
      if (checkBacklog(conn)) continue;
      conn.alive = false;
      conn.heartbeatToken = randomBytes(HEARTBEAT_TOKEN_BYTES);
      try {
        conn.ws.ping(conn.heartbeatToken);
      } catch {
        // 무시
      }
    }
  }

  const heartbeatTimer = setInterval(heartbeat, HEARTBEAT_MS);
  heartbeatTimer.unref();

  return {
    admits(ip) {
      return !closed && !penalized(ip);
    },
    admitHttpRequest(ip) {
      if (penalized(ip)) return false;
      const st = ipState(ip);
      if (!meterAdd(st.http, limitNow(), 1, 0, limits.maxHttpRequestsPerSecond, Number.POSITIVE_INFINITY)) return true;
      penalize(st);
      // 창마다 처음 넘었을 때만 남긴다(IP·경로 없음)
      if (st.http.frames === limits.maxHttpRequestsPerSecond + 1) log('[http] 요청 홍수로 429 응답 후 연결을 닫음');
      return false;
    },
    penalizeHttpBody(ip) {
      if (limits.floodPenaltyMs <= 0) return false;
      const st = ipState(ip);
      const already = st.penaltyUntil > limitNow();
      penalize(st);
      return !already;
    },
    openHttpConnection(ip) {
      const st = ipState(ip);
      if (st.httpConns >= limits.maxHttpConnectionsPerIp) {
        // IP당 1초에 한 줄(IP 없음). 상한에 닿은 IP는 열린 연결이 있으므로 상태가 지워지지 않는다
        const t = limitNow();
        if (!withinWindow(st.httpCapLoggedAt, t)) {
          st.httpCapLoggedAt = t;
          log('[http] IP당 HTTP 연결 수 상한을 넘은 연결을 받자마자 닫음');
        }
        return null;
      }
      st.httpConns += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        st.httpConns -= 1;
        // 서버를 닫으며 IP 상태를 비운 뒤면(같은 IP의 새 상태가 아니면) 지울 것이 없다
        if (ips.get(ip) === st) dropIpIfIdle(ip);
      };
    },
    httpConnectionCount(ip) {
      return ips.get(ip)?.httpConns ?? 0;
    },
    heartbeat,
    presence(gameId, roomId) {
      const seats = seatConns(gameId, roomId);
      return new Set(seats ? [...seats.keys()] : []);
    },
    connectionCount() {
      return conns.size;
    },
    ipStateCount() {
      return ips.size;
    },
    close() {
      closed = true;
      clearInterval(heartbeatTimer);
      unsubscribe();
      ips.clear();
      for (const conn of conns) {
        try {
          conn.ws.close(1001, 'server closing');
        } catch {
          // 아래 terminate로 정리
        }
        // 응답하지 않는 상대 때문에 종료가 30초(ws closeTimeout)씩 걸리지 않게 곧 끊는다
        terminateSoon(conn.ws);
      }
    },
  };
}
