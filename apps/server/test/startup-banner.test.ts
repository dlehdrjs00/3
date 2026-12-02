/**
 * 서버 시작 안내(banner.ts) 형식 시험: 가짜 networkInterfaces 목록을 주입해 기대 문구를 확인한다.
 * 실제 네트워크·실기기와 무관한 문자열 시험이다(실기기 접속 확인은 docs/real-device-run-log.md 참고).
 */
import { describe, expect, it } from 'vitest';
import {
  DEVICE_URL_LABEL,
  classifyAddresses,
  isVirtualInterfaceName,
  startupBanner,
  startupInfo,
  type BannerInput,
  type NetInterfaceMap,
} from '../src/banner';

const v4 = (address: string, internal = false) => ({ address, family: 'IPv4', internal });
const v6 = (address: string, internal = false) => ({ address, family: 'IPv6', internal });

function banner(interfaces: NetInterfaceMap, over: Partial<BannerInput> = {}): string {
  return startupBanner({
    host: '0.0.0.0',
    port: 8787,
    interfaces,
    dbPath: '/repo/data/devils-edit.sqlite',
    restoredRooms: 0,
    clientBuilt: true,
    clientDist: '/repo/apps/client/dist',
    ...over,
  });
}

const lines = (s: string) => s.split('\n');
const deviceLine = (s: string) => lines(s).find((l) => l.includes(DEVICE_URL_LABEL)) ?? '';
const indexOfLine = (s: string, needle: string) => lines(s).findIndex((l) => l.includes(needle));

const MAC: NetInterfaceMap = {
  lo0: [v4('127.0.0.1', true), v6('::1', true)],
  en0: [v6('fe80::1c2b:aaaa:bbbb:cccc'), v4('192.168.0.10')],
  utun3: [v4('100.101.102.103')],
  bridge100: [v4('192.168.64.1')],
};

const WINDOWS: NetInterfaceMap = {
  'vEthernet (WSL)': [v4('172.29.112.1')],
  'VirtualBox Host-Only Network': [v4('192.168.56.1')],
  'Wi-Fi': [v4('192.168.1.23')],
  'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
};

describe('시작 안내: 휴대폰·태블릿용 주소', () => {
  it('macOS: Wi-Fi(en0) 주소를 맨 위에 크게, 가상(utun·bridge)은 뒤에 (가상) 표시', () => {
    const s = banner(MAC);
    expect(deviceLine(s)).toBe(`  ${DEVICE_URL_LABEL}  http://192.168.0.10:8787`);
    // 맨 위: 제목 다음 구분선 사이에 있다
    const top = indexOfLine(s, DEVICE_URL_LABEL);
    expect(lines(s)[top - 1]).toMatch(/^=+$/);
    expect(lines(s)[top + 1]).toMatch(/^=+$/);
    expect(top).toBeLessThan(indexOfLine(s, 'localhost'));
    // 가상 주소는 목록 뒤, (가상) 표시
    expect(s).toContain('http://100.101.102.103:8787 (utun3, 가상)');
    expect(s).toContain('http://192.168.64.1:8787 (bridge100, 가상)');
    expect(indexOfLine(s, 'utun3')).toBeGreaterThan(top);
    expect(indexOfLine(s, '참고 — 휴대폰에서는 대개 열리지 않는 주소:')).toBe(indexOfLine(s, 'utun3') - 1);
    // IPv6·루프백은 후보에 없다
    expect(s).not.toContain('fe80');
    expect(s).not.toContain('127.0.0.1');
  });

  it('Windows: vEthernet(WSL)·VirtualBox보다 Wi-Fi 주소가 먼저', () => {
    const s = banner(WINDOWS, { port: 19150 });
    expect(deviceLine(s)).toContain('http://192.168.1.23:19150');
    expect(s).toContain('http://172.29.112.1:19150 (vEthernet (WSL), 가상)');
    expect(s).toContain('http://192.168.56.1:19150 (VirtualBox Host-Only Network, 가상)');
    expect(indexOfLine(s, 'vEthernet')).toBeGreaterThan(indexOfLine(s, DEVICE_URL_LABEL));
  });

  it('LAN 주소가 둘이면 첫째를 크게, 둘째는 "다른 후보"로', () => {
    const s = banner({ eth0: [v4('192.168.0.5')], wlan0: [v4('192.168.0.6')] });
    expect(deviceLine(s)).toContain('http://192.168.0.5:8787');
    expect(s).toContain('다른 후보(위 주소가 안 열릴 때): http://192.168.0.6:8787 (wlan0)');
  });

  it('사설 대역(192.168/10/172.16)을 사설 대역이 아닌 주소보다 먼저', () => {
    const s = banner({ eth1: [v4('203.0.113.7')], wlan0: [v4('10.0.0.42')] });
    expect(deviceLine(s)).toContain('http://10.0.0.42:8787');
    expect(s).toContain('http://203.0.113.7:8787 (eth1)');
  });

  it('Node 18 초기 형식(family가 숫자 4)도 인식', () => {
    const s = banner({ en0: [{ address: '192.168.0.77', family: 4, internal: false }] });
    expect(deviceLine(s)).toContain('http://192.168.0.77:8787');
  });

  it('가상 어댑터만 있으면: 주소를 찾지 못했다고 하고 같은 Wi-Fi 연결 안내 + (가상) 목록', () => {
    const s = banner({ lo: [v4('127.0.0.1', true)], docker0: [v4('172.17.0.1')], tailscale0: [v4('100.64.0.5')] });
    expect(deviceLine(s)).toBe(`  ${DEVICE_URL_LABEL}  찾지 못했어요`);
    expect(s).toContain('가상 어댑터 주소만 보여요(docker·vEthernet·utun·tailscale 등)');
    expect(s).toContain('같은 Wi-Fi(또는 같은 공유기의 유선)에 연결한 뒤 서버를 다시 켜세요');
    expect(s).toContain('http://172.17.0.1:8787 (docker0, 가상)');
    expect(s).toContain('http://100.64.0.5:8787 (tailscale0, 가상)');
    expect(startupInfo({ host: '0.0.0.0', port: 8787, interfaces: { docker0: [v4('172.17.0.1')] } }).reason).toBe('virtual-only');
  });

  it('자동 사설 IP(169.254.x.x)만 있으면: 공유기에서 주소를 받지 못했다고 안내', () => {
    const s = banner({ en0: [v4('169.254.10.20')] });
    expect(deviceLine(s)).toContain('찾지 못했어요');
    expect(s).toContain('자동 사설 IP(169.254.x.x)만 있어요');
    expect(s).toContain('http://169.254.10.20:8787 (en0, 자동 사설 IP — 공유기에서 주소를 받지 못함)');
  });

  it('외부 IPv4가 하나도 없으면: Wi-Fi 연결 안내', () => {
    const s = banner({ lo: [v4('127.0.0.1', true), v6('::1', true)] });
    expect(deviceLine(s)).toContain('찾지 못했어요');
    expect(s).toContain('네트워크에 연결된 IPv4 주소가 없어요');
    expect(startupInfo({ host: '0.0.0.0', port: 1, interfaces: {} }).reason).toBe('no-address');
  });

  it('HOST=127.0.0.1(또는 localhost)이면 다른 기기 주소 없음 + HOST 없이 다시 실행 안내', () => {
    for (const host of ['127.0.0.1', 'localhost', '::1']) {
      const s = banner(MAC, { host });
      expect(deviceLine(s)).toBe(`  ${DEVICE_URL_LABEL}  없음 — HOST=${host} 이라 이 컴퓨터 전용이에요`);
      expect(s).toContain('HOST 없이(기본 0.0.0.0) 서버를 다시 실행하세요');
      expect(s).not.toContain('192.168.0.10');
    }
  });

  it('HOST를 특정 주소로 지정하면 그 주소를 크게', () => {
    expect(deviceLine(banner(MAC, { host: '192.168.0.10' }))).toContain('http://192.168.0.10:8787');
    expect(deviceLine(banner(MAC, { host: 'fd00::10' }))).toContain('http://[fd00::10]:8787');
  });

  it("HOST='::'(IPv6 전체)도 0.0.0.0처럼 LAN 주소를 찾는다", () => {
    expect(deviceLine(banner(MAC, { host: '::' }))).toContain('http://192.168.0.10:8787');
  });
});

describe('시작 안내: localhost·안내 문구', () => {
  it("localhost는 '이 컴퓨터에서만'이고 휴대폰 주소 줄에는 나오지 않는다", () => {
    const s = banner(MAC);
    expect(s).toContain('  이 컴퓨터에서만: http://localhost:8787  ← 휴대폰에 입력하면 휴대폰 자신을 가리켜 열리지 않아요');
    expect(deviceLine(s)).not.toContain('localhost');
    expect(s).toContain('상태 확인:       http://localhost:8787/healthz');
    expect(s).toContain('데이터:          /repo/data/devils-edit.sqlite (복원한 방 0개)');
  });

  it('같은 Wi-Fi(게스트망·단말 격리)·방화벽(Windows·macOS)·평문 통신 주의·종료 안내', () => {
    const s = banner(MAC);
    expect(s).toContain("게스트 Wi-Fi나 '단말 간 격리(AP 격리)'가 켜진 망에서는 기기끼리 접속할 수 없어요");
    expect(s).toMatch(/방화벽: Windows는 'Windows Defender 방화벽' 창에서 '개인 네트워크' 허용, macOS는 '들어오는 연결 허용'/);
    expect(s).toContain('평문(http·ws) 통신이에요. 공용 Wi-Fi에서는');
    expect(s).toContain('종료: Ctrl+C');
    // 방화벽 안내는 한 줄
    expect(lines(s).filter((l) => l.includes('방화벽')).length).toBe(1);
  });

  it('클라이언트 빌드가 없으면 npm run build 안내', () => {
    expect(banner(MAC, { clientBuilt: false })).toContain('※ 클라이언트 빌드가 없어요(/repo/apps/client/dist). 먼저 npm run build 를 실행해 주세요.');
    expect(banner(MAC)).not.toContain('클라이언트 빌드가 없어요');
  });

  it('복원한 방 수를 그대로 표시', () => {
    expect(banner(MAC, { restoredRooms: 3 })).toContain('(복원한 방 3개)');
  });
});

describe('인터페이스 분류', () => {
  it('가상 어댑터 이름', () => {
    for (const n of ['docker0', 'br-1a2b3c', 'veth12ab', 'virbr0', 'vmnet8', 'vboxnet0', 'utun4', 'tun0', 'tap0', 'wg0', 'tailscale0', 'ztabc123', 'awdl0', 'llw0', 'bridge100', 'vEthernet (Default Switch)', 'VMware Network Adapter VMnet1', 'Tailscale', 'ZeroTier One [abcd]', 'OpenVPN TAP-Windows6']) {
      expect(isVirtualInterfaceName(n), n).toBe(true);
    }
    for (const n of ['en0', 'en1', 'eth0', 'wlan0', 'wlp2s0', 'enp3s0', 'eno1', 'Wi-Fi', 'Wi-Fi 2', '이더넷', 'Ethernet 2', '무선 네트워크 연결']) {
      expect(isVirtualInterfaceName(n), n).toBe(false);
    }
  });

  it('정렬: LAN 사설 → LAN 기타 → 가상 → 자동 사설 IP, 루프백·IPv6 제외', () => {
    const got = classifyAddresses({
      lo: [v4('127.0.0.1', true)],
      eth9: [v4('169.254.1.1')],
      docker0: [v4('172.17.0.1')],
      eth1: [v4('198.51.100.4')],
      wlan0: [v4('192.168.0.9'), v6('fe80::1')],
    });
    expect(got.map((c) => `${c.iface}:${c.kind}`)).toEqual(['wlan0:lan', 'eth1:lan', 'docker0:virtual', 'eth9:link-local']);
  });

  it('100.64.0.0/10(Tailscale 등 VPN 대역)은 이름이 평범해도 가상으로', () => {
    expect(classifyAddresses({ en5: [v4('100.80.1.2')] })[0]?.kind).toBe('virtual');
  });
});

describe('시작 안내: 절전과 주소 변경을 구분해 안내 (문서 정정)', () => {
  it('절전은 연결 중단·마감 경과·같은 주소면 복귀 가능, 주소 변경은 이어서 하기 불가로 따로 말한다', async () => {
    const { startupBanner } = await import('../src/banner');
    const text = startupBanner({
      port: 8787,
      host: '0.0.0.0',
      dbPath: '/tmp/x.sqlite',
      restoredRooms: 0,
      clientBuilt: true,
      clientDist: '/tmp/dist',
      interfaces: { 'Wi-Fi': [{ address: '192.168.0.10', family: 'IPv4', internal: false } as never] },
    } as never);
    const sleep = text.split('\n').filter((l) => l.includes('절전'));
    expect(sleep.join(' ')).toContain('자동 처리');
    expect(text).toContain('같은 주소로 깨어나고 이 창·DB가 그대로면 기기는 같은 자리로 돌아와요');
    const addr = text.split('\n').find((l) => l.includes('주소 변경'))!;
    expect(addr).toContain("'이어서 하기' 정보가 새 주소로 따라오지 않아");
    // 절전 줄이 '다시 앉을 수 없다'고 말하지 않는다
    for (const l of sleep) expect(l).not.toContain('다시 앉을 수 없');
  });
});
