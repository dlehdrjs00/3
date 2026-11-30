/**
 * 리플레이 결과 출력 — 콘솔 표 · JSON · docs/REPLAY.md. [담당: 리플레이 작업자]
 */
import { ROUTES } from './routes.ts';
import type { ReplayReport, RouteResult } from './runner.ts';

/** 터미널 표시 폭: 한글·CJK·전각은 2칸 */
export function displayWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    const wide =
      (c >= 0x1100 && c <= 0x115f) ||
      (c >= 0x2e80 && c <= 0xa4cf) ||
      (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xfe30 && c <= 0xfe4f) ||
      (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6);
    w += wide ? 2 : 1;
  }
  return w;
}

function pad(s: string, w: number): string {
  return s + ' '.repeat(Math.max(0, w - displayWidth(s)));
}

function textTable(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(displayWidth(h), ...rows.map((r) => displayWidth(r[i] ?? ''))));
  const line = (cells: string[]) => cells.map((c, i) => pad(c, widths[i]!)).join('  ').trimEnd();
  return [line(head), widths.map((w) => '─'.repeat(w)).join('  '), ...rows.map(line)].join('\n');
}

function mdTable(head: string[], rows: string[][]): string {
  const esc = (s: string) => s.replace(/\|/g, '\\|');
  return [
    `| ${head.map(esc).join(' | ')} |`,
    `|${head.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
  ].join('\n');
}

const MAIN_HEAD = ['경로', '시드', '1장 기능', '2장 기능', '3장 기능', '되감기(1/2/3장)', '빚 처리(2장)', '명령 수(과거/미래)', '소요 ms', '도록 해시(앞 12자)', '결과'];

function mainRows(routes: RouteResult[]): string[][] {
  return routes.map((r) => {
    const ch = (id: string) => r.chapters.find((c) => c.chapterId === id);
    return [
      r.id,
      r.seed === null ? '서버' : String(r.seed),
      ch('mine')?.functionName ?? '-',
      ch('belfry')?.functionName ?? '-',
      ch('garden')?.functionName ?? '-',
      ['mine', 'belfry', 'garden'].map((id) => String(ch(id)?.resets ?? '-')).join('/'),
      ch('belfry')?.debt ?? '-',
      `${r.commands.total} (${r.commands.past}/${r.commands.future})`,
      String(r.ms),
      r.catalogHash ? r.catalogHash.slice(0, 12) : '-',
      r.ok ? '통과' : '실패',
    ];
  });
}

function failureLines(report: ReplayReport): string[] {
  const out: string[] = [];
  report.runs.forEach((run, k) => {
    for (const r of run.routes) {
      if (r.error) out.push(`${k + 1}회차 ${r.id}: 진행 중단 — ${r.error}`);
      for (const f of r.failures) out.push(`${k + 1}회차 ${r.id}: ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
    }
  });
  if (report.determinism.checked && !report.determinism.ok) {
    for (const p of report.determinism.pairs) if (!p.same) out.push(`결정론: ${p.id} 해시 다름 ${p.first} / ${p.second}`);
  }
  if (!report.determinism.distinct) out.push('도록 해시가 겹치는 경로가 있다');
  return out;
}

function auditSummary(routes: RouteResult[]) {
  let pm = 0;
  let pb = 0;
  let pi = 0;
  let fm = 0;
  let fb = 0;
  let fi = 0;
  for (const r of routes) {
    pm += r.audit.past?.scanned ?? 0;
    pb += r.audit.past?.bytes ?? 0;
    pi += r.audit.past?.issues.length ?? 0;
    fm += r.audit.future?.scanned ?? 0;
    fb += r.audit.future?.bytes ?? 0;
    fi += r.audit.future?.issues.length ?? 0;
  }
  return { pm, pb, pi, fm, fb, fi };
}

/** 실제로 돈 경로 수(1회차 기준) — --routes 로 일부만 돌리면 그 수만 센다 */
export function routeTally(report: ReplayReport): { passed: number; total: number; partial: boolean; ids: string[] } {
  const routes = report.runs[0]?.routes ?? [];
  const ids = routes.map((r) => r.id);
  return {
    passed: routes.filter((r) => r.ok).length,
    total: routes.length,
    partial: !ROUTES.every((r) => ids.includes(r.id)),
    ids,
  };
}

/** 콘솔 마지막 줄 — 통과면 '결과: 통과 (n/n 경로)', 아니면 '결과: 실패 (통과 수/돈 수 경로 통과)'. 일부만 돌렸으면 어느 경로인지 덧붙인다 */
export function resultLine(report: ReplayReport): string {
  const t = routeTally(report);
  const scope = t.partial ? ` — 전체 ${ROUTES.length}개 중 ${t.ids.join(',') || '없음'}만 재생(--routes)` : '';
  return report.ok ? `결과: 통과 (${t.passed}/${t.total} 경로)${scope}` : `결과: 실패 (${t.passed}/${t.total} 경로 통과)${scope}`;
}

export function consoleReport(report: ReplayReport): string {
  const first = report.runs[0]!;
  const lines: string[] = [];
  const tally = routeTally(report);
  lines.push(
    `《학계에서는 이것을 새장으로 본다》 ${tally.partial ? `${tally.total}경로(일부) ` : `${tally.total}경로 전수 `}무모델 리플레이 — 실제 방 서버 + WebSocket 두 좌석`,
  );
  lines.push(
    `환경: Node ${report.env.node} · ${report.env.platform}/${report.env.arch} · 서버 127.0.0.1:임의 포트 · SQLite :memory: · ` +
      (report.seedBase === null ? '시드: 서버가 방마다 뽑음' : `시드: 경로 i → ${report.seedBase}+i`),
  );
  lines.push('');
  lines.push(textTable(MAIN_HEAD, mainRows(first.routes)));
  lines.push('');
  const a = auditSummary(first.routes);
  lines.push(
    `정보 분리 감사(ended 이전 수신 원문): 과거 ${a.pm}개 메시지 ${a.pb}바이트 위반 ${a.pi} · 미래 ${a.fm}개 메시지 ${a.fb}바이트 위반 ${a.fi}`,
  );
  if (report.determinism.checked) {
    const same = report.determinism.pairs.filter((p) => p.same).length;
    lines.push(`결정론: 같은 시드로 2회 재생 — 도록 해시 ${same}/${report.determinism.pairs.length} 일치 · 경로별 해시 모두 다름: ${report.determinism.distinct ? '예' : '아니오'}`);
  } else {
    lines.push('결정론: 비교하지 않음(서버 시드 또는 --once)');
  }
  const checks = report.runs.reduce((n, run) => n + run.routes.reduce((m, r) => m + r.checks, 0), 0);
  lines.push(`단언 ${checks}개 · 전체 ${report.runs.reduce((n, r) => n + r.ms, 0)}ms`);
  const fails = failureLines(report);
  if (fails.length) {
    lines.push('');
    lines.push(`실패 ${fails.length}건:`);
    for (const f of fails) lines.push(`  - ${f}`);
  }
  lines.push('');
  lines.push(resultLine(report));
  return lines.join('\n');
}

/** --json: 도록 본문까지 포함 */
export function jsonReport(report: ReplayReport): string {
  return JSON.stringify(report, null, 2);
}

export function markdownReport(report: ReplayReport, meta: { command: string; generatedAt: string }): string {
  const first = report.runs[0]!;
  const L: string[] = [];
  L.push('# 8경로 전수 리플레이 (C5)');
  L.push('');
  L.push('> 이 문서는 `npm run replay -- --write-doc` 가 생성한다. 손으로 고치지 말고 다시 생성할 것.');
  L.push('');
  L.push('## 명령');
  L.push('');
  L.push('```bash');
  L.push('npm run replay                  # 콘솔 표 + 종료 코드(실패 시 1)');
  L.push('npm run -s replay -- --json     # 같은 결과를 JSON 으로(도록 본문 포함; -s 는 npm 머리말을 빼서 JSON 만 남긴다)');
  L.push('npm run replay -- --write-doc   # 이 문서를 다시 쓴다');
  L.push('npm run replay -- --seed 42     # 시드 기준값 바꾸기(경로 i → 42+i)');
  L.push('npm run replay -- --server-seed # 서버가 방마다 시드를 뽑게 둔다(결정론 비교 생략)');
  L.push('npm run replay -- --routes ACE,BDF --once');
  L.push('npx vitest run test/replay      # 같은 핵심 함수(runReplay)로 8경로 + 결정론 검사');
  L.push('```');
  L.push('');
  L.push(`이번 생성 명령: \`${meta.command}\``);
  L.push('');
  L.push('## 환경');
  L.push('');
  L.push(`- Node ${report.env.node} · ${report.env.platform}/${report.env.arch}`);
  L.push('- 방 서버: `apps/server/src/server.ts` 의 `startServer({ port: 0, host: "127.0.0.1", dbPath: ":memory:", quiet: true })` — 실제 HTTP+WebSocket, 실제 `RoomService`·`SqliteStore`(node:sqlite)');
  L.push('- 좌석: 경로마다 `ws` 소켓 두 개(과거·미래). 과거 소켓이 방을 만들고 방 코드로 두 좌석이 각각 입장');
  L.push(
    report.seedBase === null
      ? '- 시드: 서버(room-core)가 방마다 무작위로 뽑음'
      : `- 시드: 경로 i(0부터) → ${report.seedBase}+i. 리플레이 전용 어댑터(\`scripts/lib/seededAdapter.ts\`)가 방 생성 옵션 \`replaySeed\` 로 시드만 고정하고 apply·view 는 원본 \`cageAdapter\` 그대로`,
  );
  L.push(`- 생성 시각: ${meta.generatedAt}`);
  L.push('');
  L.push('## 재생 방식과 정보 분리');
  L.push('');
  L.push('- 각 봇은 **자기 소켓이 받은 뷰만** 본다. `PastBot` 은 `WsSeat<PastView>`, `FutureBot` 은 `WsSeat<FutureView>` 하나만 가진다. 두 봇 사이에 건너가는 값은 방의 최신 버전 숫자뿐이다(낡은 버전으로 보내지 않으려고).');
  L.push('- 명령은 `view.actions` 에서 골라 payload 그대로 보낸다. `draftPaper` 만 UI 처럼 만든다 — 클라이언트의 `buildDraftPayload`(apps/client/src/screens/future/draft.ts)를 그대로 쓰고, 인용 증거 ID 는 미래 뷰의 `evidence` 에서 key 로 찾는다.');
  L.push('- 비밀에 따라 갈리는 선택은 화면 글자·기호로만 한다: 과거는 드러난 표식 기호와 같은 발판, 드러난 걸쇠 로마 숫자의 레버, 드러난 문양 기호의 기둥을 고른다. 미래는 벽돌 윗면 탄 자국 문장에서 면 이름을 읽어 그 면을 조사한다.');
  L.push('- 대본(경로·문장·타일·칸)은 사람이 대화로 정할 몫이라 `scripts/lib/routes.ts` 에 고정했다. 1장은 원 명세의 기준 문장 두 개를 rawText 로(뜻 자동 채택), 2장 C 는 타일, 2장 D 는 사전에 없는 문구(전시 제목으로 보존)+타일, 3장 E 는 문장+파서 후보 고르기, 3장 F 는 타일.');
  L.push('- 각 장에서 한 번 일부러 엉뚱한 곳에 기능을 쓰고 → 관문 버튼이 비활성이고 서버도 `gate_locked` 로 거절함을 확인 → `resetTrial` → 정상 경로로 회복한다.');
  L.push('- 1장 관문 직후: 같은 `commandId` 재전송 → 처음 영수증(`duplicate`), 과거 소켓을 끊고 서버가 발급한 재접속 키로 `resume`.');
  L.push('- 경로마다 제3의 소켓이 방 코드로 이미 앉은 과거 좌석에 입장을 시도해 `seat_taken` 을 받는다(방 코드는 좌석 소유권이 아님).');
  L.push('- BDF 는 1장에서 먼저 형태+출토 맥락만 인용해 기각(제의용 도구, 재검토 대기 · 부족한 근거=동적 흔적 · "장소만으로…")을 받고, 과거 화면에는 상태 신호(ritual)만 가는지 본 뒤 같은 논문을 고쳐 승인받는다. 기각 심사서에는 \'정설 요건 — 선택\' 줄이 없고, 정설 승인 심사서의 부족한 근거는 비어 있음도 본다.');
  L.push('- 장마다 과거 지도의 인물(1장 입구 동료 광부, 2장 종루 마당 아이, 3장 신호대 아이)이 ☺ 기호 + 글자(\'사람은 기능의 대상이 아니다\')로 보이고, 행동 payload 에는 인물 태그가 없는지 확인한다.');
  L.push('- 승인 문장(§13): 원문이 확정 뜻을 그대로 말할 때만 원문(1장 기준 문장, 3장 E), 그 밖에는 타일 조립 문장(2장 C·D, 3장 F)이다. 2장 D 의 해석 불가 원문은 승인 문장이 아니라 전시 제목으로 남는다.');
  L.push('- 시제(4차): 3장 마지막 신호 사건의 앞부분(`FINAL_SIGNAL_TEXT.action` — "청동판을 신호대에 매달아 울렸다" / "청동판으로 노을빛을 던졌다")이 과거형인지 상수로 확인하고, 도록의 그 사건이 상수로 시작해 과거형으로 끝나는지(현재형 "울린다"·"던진다" 없음), 도록의 사건·일기 문장이 모두 과거형으로 끝나는지 본다. 승인 문장(사람이 쓴 문장)과 맺음말 표제("학계에서는 이것을 새장으로 본다.")는 화자 문장이라 제외한다.');
  L.push('');
  L.push('## 결과');
  L.push('');
  L.push(mdTable(MAIN_HEAD, mainRows(first.routes)));
  L.push('');
  const tally = routeTally(report);
  const scope = tally.partial ? ` (전체 ${ROUTES.length}개 중 ${tally.ids.join(',')}만 재생)` : '';
  L.push(
    report.ok
      ? `**통과** — ${tally.passed}/${tally.total} 경로, 실패 0${scope}`
      : `**실패** — ${tally.passed}/${tally.total} 경로 통과${scope}, 아래 실패 목록 참조`,
  );
  const checksAll = report.runs.reduce((n, run) => n + run.routes.reduce((m, r) => m + r.checks, 0), 0);
  L.push('');
  L.push(`단언 ${checksAll}개(${report.runs.length}회 재생 합계, 1회차 ${first.routes.reduce((m, r) => m + r.checks, 0)}개)`);
  L.push('');
  const fails = failureLines(report);
  if (fails.length) {
    L.push('### 실패 목록');
    L.push('');
    for (const f of fails) L.push(`- ${f}`);
    L.push('');
  }
  L.push('## 장별 상세 — 엉뚱한 곳 → 막힘 → 되감기 → 회복');
  L.push('');
  const detailHead = ['경로', '장', '기능', '일부러 엉뚱하게', '관문 거절 이유(서버)', '되감기', '과거 화면에 드러난 값', '뜻 출처', '빚'];
  const detailRows: string[][] = [];
  for (const r of first.routes) {
    for (const c of r.chapters) {
      detailRows.push([
        r.id,
        c.chapterId === 'mine' ? '1장 갱도' : c.chapterId === 'belfry' ? '2장 종루' : '3장 정원',
        c.functionName,
        c.wrong,
        c.gateLocked,
        String(c.resets),
        c.revealed,
        c.meaningSource ?? '-',
        c.debt ?? '-',
      ]);
    }
  }
  L.push(mdTable(detailHead, detailRows));
  L.push('');
  L.push('## 다음 장이 이전 결과를 실제로 참조하는가');
  L.push('');
  L.push('- 2장: 어둠 경로(A)는 이월 새장에 1장 어둠 1이 담겨 있고, 방출하면 청동판 출토 맥락에 "같은 층 {칸} 자리에서 한낮의 그을음 없는 검은 띠" 가 생겨 미래가 조사로 읽는다. 빛새 경로(B)는 탄 자국 벽돌이 마당에 출토되어 미래가 화살이 가리키는 면을 조사해야 빚이 회수된다. 두 경로 모두 이월 새장 안쪽에서 1장 시험 흔적(`dark_residue@inner` / `ember_scorch@inner`)이 다시 읽힌다.');
  L.push('- 3장: 이월 청동판에서 2장 시험 흔적(`vibration@rim` / `light_mark@inner`)이 다음 층의 증거로 읽힌다. 관문 선택지 라벨(◎ 청동판을 울려 … / ◇ 청동판으로 빛을 던져 …), 마지막 신호 사건, 사용 시설(청동판(공명)·청동판(반사)), 맺음말이 모두 2장 고착 기능을 따른다.');
  L.push('');
  L.push(
    mdTable(
      ['경로', '도록 경로(마지막 면)', '새장 일기(도록)', "'정오에 잠깐 밤이 왔다'"],
      first.routes.map((r) => [r.id, r.routeString ?? '-', r.cageDiary ?? '-', r.noonNight ? '있음' : '없음']),
    ),
  );
  L.push('');
  const noon = first.routes.filter((r) => r.noonNight).map((r) => r.id);
  const undone = first.routes.filter((r) => (r.chapters.find((c) => c.chapterId === 'belfry')?.debt ?? '').includes('되감기로 방출 취소'));
  L.push(
    `'정오에 잠깐 밤이 왔다' 가 실린 도록: ${noon.length ? noon.join('·') : '없음'} — 2장에서 햇빛 칸에 최종 방출한 어둠 경로만 해당한다(단언으로 확인).` +
      (undone.length
        ? ` ${undone.map((r) => r.id).join('·')} 는 시험 중 먼저 풀었다가 되감기로 취소하고 다른 칸에서 다시 풀었으며, 도록에는 다시 푼 칸의 일기만 남는다(되감은 효과로 빚·일기를 적립하지 않음).`
        : ''),
  );
  L.push('');
  L.push('## 결정론');
  L.push('');
  if (report.determinism.checked) {
    L.push('같은 시드로 새 서버를 띄워 8경로를 두 번 재생하고, 도록(`CatalogView`)을 키 정렬 JSON 으로 만든 SHA-256 을 비교했다.');
    L.push('');
    L.push(
      mdTable(
        ['경로', '1회차 도록 해시', '2회차 도록 해시', '같음'],
        report.determinism.pairs.map((p) => [p.id, p.first ?? '-', p.second ?? '-', p.same ? '예' : '아니오']),
      ),
    );
    L.push('');
    L.push(`- 2회 재생 해시 일치: ${report.determinism.pairs.filter((p) => p.same).length}/${report.determinism.pairs.length}`);
    L.push(`- 경로별 도록 해시가 서로 모두 다름: ${report.determinism.distinct ? '예' : '아니오'}`);
  } else {
    L.push('이번 생성에서는 결정론 비교를 하지 않았다(서버 시드 또는 `--once`).');
  }
  L.push('');
  L.push('## 정보 분리 감사');
  L.push('');
  const a = auditSummary(first.routes);
  L.push('각 좌석 소켓이 **받은 원문 그대로**(`view`·`receipt`·`joined`·`presence`)를 도록(ended) 이전까지 문자열로 검사했다.');
  L.push('');
  L.push(mdTable(['좌석', '검사한 메시지', '바이트', '위반'], [
    ['과거', String(a.pm), String(a.pb), String(a.pi)],
    ['미래', String(a.fm), String(a.fb), String(a.fi)],
  ]));
  L.push('');
  L.push('- 과거 원문에 없어야 하는 것: 미래가 쓴 논문 원문·제목(대본 문자열), `papers`·`citedEvidenceIds`·`usedEvidence`·`partSeenStamp`·`reviewStale`·`museum`·`evidence`·`hintsSent`·`investigated` 필드, 미래 피드 문장.');
  L.push('- 미래 원문에 없어야 하는 것: `secrets`·`revealed`·`position`·`resources`·`vessel`·`hand`·`map`·`feedPast`·`world` 필드, 비밀 기호(▲●■ Ⅰ Ⅱ Ⅲ ★◆✚)와 걸쇠 이름(어느 장에서도), 1장 메시지의 표식 이름(세모·동그라미·네모), 과거 지도 시설 문구·과거 피드 문구, 인물(태그 `person:*`·기호 ☺·인물 라벨·\'사람은 기능의 대상이 아니다\' — 도록에도 없음).');
  L.push('- 2장 빛새 경로의 벽돌 맥락 문장("1장의 빛새가 {표식 이름} 표식을 비추고…")은 설계상 미래에게 보이는 증거라(DESIGN §6) 표식 이름 검사는 1장 메시지에만 한다.');
  L.push('- 음성 대조: 같은 검사기에 상대 좌석의 원문을 넣으면 반드시 위반이 잡히는지도 경로마다 확인한다(검사가 헛돌지 않음).');
  L.push('');
  L.push('## 한계');
  L.push('');
  L.push('- 무모델 대본 재생이다. 사람이 고를 법한 다른 문장·다른 칸·다른 실수 순서는 다루지 않는다(무작위 표본은 후속).');
  L.push('- 브라우저 UI 를 거치지 않는다. 화면 조작은 E2E(`npm run e2e`) 몫이고, 여기서는 같은 서버 프로토콜과 클라이언트의 논문 payload 구성 함수만 공유한다.');
  L.push('- 재미·균형(C6)은 다루지 않는다 — `docs/PLAYTEST.md`.');
  L.push('');
  return L.join('\n');
}
