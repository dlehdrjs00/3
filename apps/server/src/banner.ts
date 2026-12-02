/**
 * 서버 시작 안내(배너) 문구. main.ts에서 분리해 네트워크 인터페이스 목록을 주입해 시험한다
 * (apps/server/test/startup-banner.test.ts).
 *
 * 원칙
 *  - 휴대폰·태블릿에서 열 주소(같은 Wi-Fi의 LAN IPv4)를 맨 위에 크게 보여 준다.
 *  - localhost는 "이 컴퓨터에서만" 쓰는 주소로 분명히 적는다. 다른 기기의 접속 주소로 안내하지 않는다.
 *  - 가상 인터페이스(docker·vEthernet·utun·tailscale 등)와 자동 사설 IP(169.254.x.x)는 후보에서 빼고
 *    목록 뒤에 '(가상)'·'(자동 사설 IP)'로 표시한다.
 *  - LAN 주소를 못 찾았을 때, 가상 주소뿐일 때, HOST가 루프백이라 다른 기기가 못 들어올 때를 안내한다.
 *  - 방화벽, 같은 Wi-Fi(게스트망·단말 격리), 공용 Wi-Fi 평문 통신 주의를 한 줄씩 적는다.
 */

/** os.networkInterfaces()의 항목 중 여기서 쓰는 필드 (Node 18.0~18.3은 family가 숫자 4/6) */
export interface NetInterfaceInfo {
  address: string;
  family: string | number;
  internal: boolean;
}

export type NetInterfaceMap = Record<string, ReadonlyArray<NetInterfaceInfo> | undefined>;

/** lan: 휴대폰이 접속할 후보 · virtual: 가상/VPN 어댑터 · link-local: 169.254.x.x(공유기에서 주소를 못 받음) */
export type AddressKind = 'lan' | 'virtual' | 'link-local';

export interface AddressCandidate {
  iface: string;
  address: string;
  kind: AddressKind;
  /** 사설 대역(10/8, 172.16/12, 192.168/16) */
  isPrivate: boolean;
}

/** 이름으로 가상·VPN 어댑터를 가린다 (Linux·macOS 인터페이스 이름, Windows 연결 이름) */
const VIRTUAL_NAME_PREFIX =
  /^(docker|br-|veth|virbr|vmnet|vboxnet|lxcbr|lxdbr|lxc|cni|flannel|cali|weave|podman|kube|tun|tap|utun|wg|tailscale|zt|ham|ppp|ipsec|gif|stf|awdl|llw|anpi|bridge|feth|vnic)/i;
const VIRTUAL_NAME_ANYWHERE =
  /vEthernet|Hyper-V|VirtualBox|VMware|Virtual|Tailscale|ZeroTier|Hamachi|WSL|Default Switch|Npcap|Loopback|TAP-|OpenVPN|WireGuard|NordLynx|AnyConnect|Fortinet|Docker|VPN|Parallels/i;

export function isVirtualInterfaceName(name: string): boolean {
  return VIRTUAL_NAME_PREFIX.test(name) || VIRTUAL_NAME_ANYWHERE.test(name);
}

function ipv4Octets(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every((n) => n <= 255) ? o : null;
}

export function isPrivateIPv4(ip: string): boolean {
  const o = ipv4Octets(ip);
  if (!o) return false;
  return o[0] === 10 || (o[0] === 172 && o[1]! >= 16 && o[1]! <= 31) || (o[0] === 192 && o[1] === 168);
}

function isLinkLocalIPv4(ip: string): boolean {
  const o = ipv4Octets(ip);
  return !!o && o[0] === 169 && o[1] === 254;
}

/** 100.64.0.0/10: 가정용 공유기는 쓰지 않고 Tailscale 같은 VPN이 주로 쓴다 */
function isCgnatIPv4(ip: string): boolean {
  const o = ipv4Octets(ip);
  return !!o && o[0] === 100 && o[1]! >= 64 && o[1]! <= 127;
}

function isIPv4(info: NetInterfaceInfo): boolean {
  return info.family === 'IPv4' || info.family === 4;
}

/**
 * 외부 IPv4 주소를 분류·정렬한다.
 * 순서: LAN(사설 대역 먼저, 같은 등급은 OS가 준 순서) → 가상 → 자동 사설 IP. 루프백(internal)은 뺀다.
 */
export function classifyAddresses(ifaces: NetInterfaceMap): AddressCandidate[] {
  const out: AddressCandidate[] = [];
  for (const [iface, list] of Object.entries(ifaces)) {
    for (const info of list ?? []) {
      if (!isIPv4(info) || info.internal) continue;
      const kind: AddressKind = isLinkLocalIPv4(info.address)
        ? 'link-local'
        : isVirtualInterfaceName(iface) || isCgnatIPv4(info.address)
          ? 'virtual'
          : 'lan';
      out.push({ iface, address: info.address, kind, isPrivate: isPrivateIPv4(info.address) });
    }
  }
  const rank = (c: AddressCandidate) => (c.kind === 'lan' ? (c.isPrivate ? 0 : 1) : c.kind === 'virtual' ? 2 : 3);
  return out.map((c, i) => ({ c, i })).sort((x, y) => rank(x.c) - rank(y.c) || x.i - y.i).map((x) => x.c);
}

export function isWildcardHost(host: string): boolean {
  return host === '' || host === '0.0.0.0' || host === '::' || host === '[::]';
}

export function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || /^127\./.test(h) || h === '::ffff:127.0.0.1';
}

export function urlFor(host: string, port: number): string {
  const h = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `http://${h}:${port}`;
}

export interface BannerInput {
  /** 서버가 바인딩한 HOST (기본 0.0.0.0) */
  host: string;
  /** 실제로 열린 포트 */
  port: number;
  /** os.networkInterfaces() 결과 (시험에서는 가짜 목록) */
  interfaces: NetInterfaceMap;
  dbPath: string;
  restoredRooms: number;
  clientBuilt: boolean;
  clientDist: string;
}

/** 다른 기기용 주소 줄의 머리말. 시험·E2E가 이 문구로 줄을 찾는다. */
export const DEVICE_URL_LABEL = '휴대폰·태블릿에서 열 주소:';
const RULE = '='.repeat(64);

/**
 * 시작 안내 전문. 반환값의 결과(다른 기기용 주소 등)는 startupInfo로도 얻을 수 있다.
 */
export function startupBanner(input: BannerInput): string {
  const info = startupInfo(input);
  const { port } = input;
  const local = `http://localhost:${port}`;
  const lines: string[] = ['', '《악마의 편집》 방 서버가 시작되었어요.', '', RULE];

  if (info.deviceUrl) {
    lines.push(`  ${DEVICE_URL_LABEL}  ${info.deviceUrl}`);
  } else if (info.reason === 'loopback-host') {
    lines.push(`  ${DEVICE_URL_LABEL}  없음 — HOST=${input.host} 이라 이 컴퓨터 전용이에요`);
  } else {
    lines.push(`  ${DEVICE_URL_LABEL}  찾지 못했어요`);
  }
  lines.push(RULE);

  if (info.deviceUrl) {
    lines.push('  같은 Wi-Fi에 연결한 휴대폰·태블릿의 브라우저(Chrome·Safari) 주소창에 위 주소를 그대로 입력하세요.');
  } else if (info.reason === 'loopback-host') {
    lines.push('  다른 기기에서 접속하려면 HOST 없이(기본 0.0.0.0) 서버를 다시 실행하세요.');
  } else if (info.reason === 'virtual-only' && info.unusable.every((c) => c.kind === 'link-local')) {
    lines.push('  자동 사설 IP(169.254.x.x)만 있어요. 이 컴퓨터가 공유기에서 주소를 받지 못한 상태예요.');
    lines.push('  Wi-Fi 연결을 확인한 뒤 서버를 다시 켜세요.');
  } else if (info.reason === 'virtual-only') {
    lines.push('  가상 어댑터 주소만 보여요(docker·vEthernet·utun·tailscale 등). 휴대폰은 보통 이 주소로 접속할 수 없어요.');
    lines.push('  이 컴퓨터를 휴대폰과 같은 Wi-Fi(또는 같은 공유기의 유선)에 연결한 뒤 서버를 다시 켜세요.');
    lines.push("  아래 '(가상)' 주소 중 공유기 대역(예: 192.168.x.x)이 보이면 그 주소를 먼저 시도해 보세요.");
  } else {
    lines.push('  네트워크에 연결된 IPv4 주소가 없어요. 이 컴퓨터를 휴대폰과 같은 Wi-Fi에 연결한 뒤 서버를 다시 켜세요.');
  }

  if (info.otherLan.length > 0) {
    lines.push(`  다른 후보(위 주소가 안 열릴 때): ${info.otherLan.map((c) => `${urlFor(c.address, port)} (${c.iface})`).join(', ')}`);
  }
  if (info.unusable.length > 0) {
    lines.push('  참고 — 휴대폰에서는 대개 열리지 않는 주소:');
    for (const c of info.unusable) {
      const tag = c.kind === 'link-local' ? '자동 사설 IP — 공유기에서 주소를 받지 못함' : '가상';
      lines.push(`    ${urlFor(c.address, port)} (${c.iface}, ${tag})`);
    }
  }

  lines.push('');
  lines.push(`  이 컴퓨터에서만: ${local}  ← 휴대폰에 입력하면 휴대폰 자신을 가리켜 열리지 않아요`);
  lines.push(`  상태 확인:       ${local}/healthz`);
  lines.push(`  데이터:          ${input.dbPath} (복원한 방 ${input.restoredRooms}개)`);
  if (!input.clientBuilt) {
    lines.push(`  ※ 클라이언트 빌드가 없어요(${input.clientDist}). 먼저 npm run build 를 실행해 주세요.`);
  }
  lines.push('');
  lines.push('  접속이 안 될 때');
  lines.push("   · 같은 Wi-Fi인지 확인하세요. 게스트 Wi-Fi나 '단말 간 격리(AP 격리)'가 켜진 망에서는 기기끼리 접속할 수 없어요.");
  lines.push("   · 방화벽: Windows는 'Windows Defender 방화벽' 창에서 '개인 네트워크' 허용, macOS는 '들어오는 연결 허용'을 눌러 주세요.");
  lines.push("   · 절전: 이 컴퓨터가 잠들면 서버가 멈춰 모든 기기가 끊기고, 그동안 지난 턴·단계는 깨어난 뒤 자동 처리돼요(그 사이 입력 기회는 사라져요).");
  lines.push('     같은 주소로 깨어나고 이 창·DB가 그대로면 기기는 같은 자리로 돌아와요. 게임 중에는 절전을 꺼 두세요.');
  lines.push("   · 주소 변경: 이 컴퓨터의 주소(IP)가 바뀌면 휴대폰의 '이어서 하기' 정보가 새 주소로 따라오지 않아 시작된 판에 다시 앉을 수 없어요. 공유기에서 주소를 고정(DHCP 예약)해 두세요.");
  lines.push('  보안: 평문(http·ws) 통신이에요. 공용 Wi-Fi에서는 같은 망의 누군가가 사실표·재접속 키를 엿볼 수 있으니 믿을 수 있는 망에서만 하세요.');
  lines.push('  종료: Ctrl+C', '');
  return lines.join('\n');
}

export interface StartupInfo {
  /** 다른 기기가 열 주소 (없으면 null) */
  deviceUrl: string | null;
  /** deviceUrl이 없는 이유 */
  reason: 'ok' | 'loopback-host' | 'virtual-only' | 'no-address';
  /** deviceUrl 말고 남은 LAN 후보 */
  otherLan: AddressCandidate[];
  /** 가상·자동 사설 IP (목록 뒤에 표시) */
  unusable: AddressCandidate[];
}

export function startupInfo(input: Pick<BannerInput, 'host' | 'port' | 'interfaces'>): StartupInfo {
  const host = input.host.trim();
  if (isLoopbackHost(host)) return { deviceUrl: null, reason: 'loopback-host', otherLan: [], unusable: [] };
  if (!isWildcardHost(host)) return { deviceUrl: urlFor(host, input.port), reason: 'ok', otherLan: [], unusable: [] };
  const all = classifyAddresses(input.interfaces);
  const lan = all.filter((c) => c.kind === 'lan');
  const unusable = all.filter((c) => c.kind !== 'lan');
  if (lan.length === 0) return { deviceUrl: null, reason: unusable.length > 0 ? 'virtual-only' : 'no-address', otherLan: [], unusable };
  return { deviceUrl: urlFor(lan[0]!.address, input.port), reason: 'ok', otherLan: lan.slice(1), unusable };
}
