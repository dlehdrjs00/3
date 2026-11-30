/**
 * E6 시뮬레이션 · 보고서(마크다운) 생성 (소유: 시뮬레이션 작업자)
 */
import { JUROR_POLICIES, ROLE_POLICIES, type JurorPolicyName, type RolePolicyName } from './bots';
import { CHECK_LABELS, CHECKS, PASS_CHECKS } from './checks';
import { CASE_IDS } from './driver';
import { pct, type Aggregate } from './aggregate';

export interface RunMeta {
  rounds: number;
  seedFirst: string;
  seedLast: string;
  seedPrefix: string;
  command: string;
  node: string;
  os: string;
  cpu: string;
  durationMs: number;
}

const ROLE_LABEL: Record<RolePolicyName, string> = {
  random: 'random(무작위)',
  'burst-trap': 'burst-trap(연타 덫)',
  defense: 'defense(방어)',
  silent: 'silent(무반응)',
};
const JUROR_LABEL: Record<JurorPolicyName, string> = {
  naive: 'naive(바로 앞 질문)',
  'fifo-aware': 'fifo-aware(FIFO 확정만)',
  random: 'random(무작위)',
};
const CASE_LABEL: Record<string, string> = {
  'wallet-dishes': '지갑과 설거지',
  'group-project': '단체 과제 파일',
  'band-room': '합주실 예약',
};
const STATUS_LABEL: Record<string, string> = {
  ranked: '정상(순위 반영)',
  'practice:no-manual-line': '연습 — 수동 확정 줄 0',
  'incomplete:cut-missing': '미완료 — 창 미봉인',
  'incomplete:no-ballots': '미완료 — 유효표 0',
  'incomplete:absence': '미완료 — 장기 이탈',
  'incomplete:forfeit': '미완료 — 기권',
  unfinished: '공개 미도달',
};
const INTENT_LABEL: Record<string, string> = {
  trap: '덫 창(naive 오해 유발)',
  expose: '폭로 창(정직하게 읽혀도 유리)',
  explain: '해명 창(상대 덫의 질문1·답 보임)',
  counter: '맞폭로 창',
  random: '무작위',
  silent: '무작위(유예 중 봉인)',
  other: '기타',
  none: '봉인 안 함',
};

const f2 = (x: number) => x.toFixed(2);
const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
const sep = (n: number) => `|${' --- |'.repeat(n)}`;

export function renderReport(a: Aggregate, meta: RunMeta): string {
  const L: string[] = [];
  const passCount = PASS_CHECKS.reduce((s, c) => s + a.checks[c], 0);
  const integrityCount = CHECKS.filter((c) => !PASS_CHECKS.includes(c)).reduce((s, c) => s + a.checks[c], 0);
  L.push('# E6 시뮬레이션 보고서 (1,000판)');
  L.push('');
  L.push('> 자동 생성 파일 — `npm run sim`(= `tsx sim/run.ts`)이 덮어쓴다. 손으로 고치지 말 것.');
  L.push('> 원자료: `artifacts/sim/results.json`(집계 + 판별 기록). 코드: `sim/`(봇 `bots.ts`, 구동기 `driver.ts`, 검사 `checks.ts`).');
  L.push('');
  L.push('## 1. 결론');
  L.push('');
  L.push(
    a.passed
      ? `**합격.** 브리프 E6 합격 항목(교착·미답·불법 창·초과 자원 + 연속 3줄 독점·seq 불연속·엔진 예외·거절된 봇 명령) 합계 **${passCount}건**, 추가 무결성 검사 합계 **${integrityCount}건** — 모두 0이다.`
      : `**불합격.** 합격 항목 합계 ${passCount}건, 추가 무결성 검사 합계 ${integrityCount}건. 아래 표의 0이 아닌 항목과 예시 시드를 보라.`,
  );
  L.push('');
  L.push('정책별 승률·보류율·사실 정확도는 기록일 뿐이다. "어떤 봇이 반드시 이긴다"는 합격 조건이 아니다(브리프 E6).');
  L.push('');

  L.push('## 2. 실행 환경과 입력');
  L.push('');
  L.push(row(['항목', '값']));
  L.push(sep(2));
  L.push(row(['명령', `\`${meta.command}\``]));
  L.push(row(['판 수', `${meta.rounds.toLocaleString('en-US')}판 (판 = 3~8명 방 하나의 측정 라운드 1개)`]));
  L.push(row(['시드', `\`${meta.seedFirst}\` ~ \`${meta.seedLast}\` (접두 \`${meta.seedPrefix}\`, 고정 목록)`]));
  L.push(row(['Node', meta.node]));
  L.push(row(['OS', meta.os]));
  L.push(row(['CPU', meta.cpu]));
  L.push(row(['소요 시간(실제)', `${(meta.durationMs / 1000).toFixed(2)}초 (판당 평균 ${(meta.durationMs / meta.rounds).toFixed(2)}ms)`]));
  L.push(row(['시계', '가짜 시계(엔진 `tick(now)`·`applyCommand(…, now)` 직접 구동). 실제 대기 없음']));
  L.push(row(['소규모 회귀', '`npx vitest run sim` — 같은 구동기·검사로 90판(접두 `e6-test`) + 배심원 모형 기준 장면(E1) + 검사기 자체 점검']));
  L.push('');
  L.push('판 구성 규칙(결정적, `sim/driver.ts` `planFor`):');
  L.push('');
  L.push('- 배역 정책 조합 = 판 번호 % 9(random·burst-trap·defense의 순서쌍 9종), 사건 = ⌊i/9⌋ % 3, 인원 = 3 + (i + 2⌊i/27⌋) % 6 → 162판마다 (조합, 사건, 인원) 162가지가 정확히 한 번씩.');
  L.push('- silent(무반응) 덧씌움: i % 25 = 7 → A, i % 25 = 19 → B, i % 100 = 45 → 둘 다 (소수).');
  L.push('- 배심원 정책: 측정 판의 k번째 배심원 = [naive, fifo-aware, random][(i + k) % 3]. 배심원이 3명 이상이면 한 판에 세 정책이 모두 앉아 같은 두 장을 읽는다(짝 비교).');
  L.push('- 첫 발언자: 시드 난수로 절반은 `rounds=1`(라운드 0, A 선공·튜토리얼 브리핑), 절반은 `rounds=2`로 만들고 라운드 0을 A의 즉시 기권으로 넘긴 뒤 라운드 1(B 선공, SPEC 1.1 역할 회전)만 측정한다. 기권 판은 집계하지 않는다.');
  L.push('- 접근성 모드: 시드 난수로 약 10%는 두 배역이 모두 요청(25초/턴), 약 5%는 한쪽만 요청(적용 안 됨). silent는 요청·준비를 하지 않는다.');
  L.push('- 끊김 덧씌움(5%): i % 40 = 13 → A, i % 40 = 33 → B가 측정 판 브리핑 시작 10~260초 뒤에 끊겼다가, 절반은 15~50초, 절반은 65~150초 뒤 돌아온다(`setPresence`). 끊긴 동안 봇은 아무것도 못 하고(공방은 자동 확정), 발췌 중이었다면 복귀 2초 뒤 한 번 더 봉인을 시도한다.');
  L.push('- 구동 순서: `createGame → addPlayer → setRounds → start → (기권 → nextRound) → setAccessibility/ready(또는 브리핑 마감) → 턴마다 submitTurn 또는 시간 초과(tick) → sealCut → submitBallot → 공개 → nextRound(종료)`. 모든 명령 전에 `tick(now)`.');
  L.push('');

  L.push('## 3. 합격 검사');
  L.push('');
  L.push(row(['구분', '검사', '건수', '판정', '예시 시드']));
  L.push(sep(5));
  for (const c of CHECKS) {
    const n = a.checks[c];
    L.push(
      row([
        PASS_CHECKS.includes(c) ? '합격 항목' : '추가 무결성',
        CHECK_LABELS[c],
        n,
        n === 0 ? '0 ✔' : '✘',
        a.examples[c].length ? a.examples[c].map((s) => `\`${s}\``).join(', ') : '–',
      ]),
    );
  }
  L.push('');
  L.push(
    `거절된 봇 명령 비율: ${a.commands.rejected} / ${a.commands.total} = ${pct(a.commands.rejected, a.commands.total, 3)} ` +
      '(봇은 `evaluateBundle`·`validStarts`로 합법 선택지만 고르므로 0이어야 한다. 구동기 명령 포함).',
  );
  if (Object.keys(a.commands.byCode).length) {
    L.push('');
    L.push(row(['명령:거절 코드', '건수']));
    L.push(sep(2));
    for (const [k, n] of Object.entries(a.commands.byCode)) L.push(row([k, n]));
  }
  L.push('');
  L.push('검사 방법: 공개 단계의 최종 상태를 엔진 밖에서 다시 계산한다 — seq 1..n 연속, 연속 3줄 화자, 턴 기록(12턴·발언자 일정·턴당 1~2줄·자동 확정 1줄·burst 표시), 토큰 = 3 − 연타 수 ≥ 0, 질문 줄 수 ≤ 5, 선서 답을 FIFO로 재계산해 `answersSeq`·‘응/아니’ 내용 비교, 종료 시 두 대기열과 재계산 대기열이 빔, 봉인 창 `isValidWindow`, 점수 `scoreRound` 재계산과 합계 변화, 판 상태(연습/미완료/정상/장기 이탈) 재판정, 공개·종료 뒤 `nextWakeAt === null`이고 먼 미래 `tick`이 변화를 내지 않음, 모든 `tick`·`applyCommand`·`setPresence` 호출 전후 입력 상태 JSON이 같음(순수성). 교착은 게임 생성 후 30분(가짜 시계) 안에 공개·종료에 닿지 못한 경우. 배심원 모형 자기 점검은 모든 합법 단일 창과 봉인된 두 장에서 fifo-aware 모형이 "확정"한 연결이 실제 `answersSeq`와 같은지(그리고 가능 세계가 0이 아닌지) 본다.');
  L.push('');

  L.push('## 4. 분배');
  L.push('');
  L.push('정책 조합별 판 수 (행 = A 배역, 열 = B 배역):');
  L.push('');
  L.push(row(['A \\ B', ...ROLE_POLICIES.map((p) => ROLE_LABEL[p]), '합']));
  L.push(sep(ROLE_POLICIES.length + 2));
  for (const pa of ROLE_POLICIES) {
    const cells = ROLE_POLICIES.map((pb) => a.dist.pairs[`${pa}×${pb}`] ?? 0);
    L.push(row([ROLE_LABEL[pa], ...cells, cells.reduce((x, y) => x + y, 0)]));
  }
  L.push('');
  L.push(row(['인원', ...[3, 4, 5, 6, 7, 8].map((n) => `${n}명`)]));
  L.push(sep(7));
  L.push(row(['판 수', ...[3, 4, 5, 6, 7, 8].map((n) => a.dist.players[String(n)] ?? 0)]));
  L.push('');
  L.push(row(['사건', '판 수', 'TT', 'TF', 'FT', 'FF']));
  L.push(sep(6));
  for (const c of CASE_IDS) {
    const tc = a.dist.truthCombos[c] ?? {};
    L.push(row([CASE_LABEL[c] ?? c, a.dist.cases[c] ?? 0, tc.TT ?? 0, tc.TF ?? 0, tc.FT ?? 0, tc.FF ?? 0]));
  }
  L.push('');
  L.push('(TT/TF/FT/FF = A 쟁점·B 쟁점 진위. 엔진이 SPEC 1.2대로 조합을 먼저 균등하게 고른 결과.)');
  L.push('');
  L.push(row(['첫 발언자 A', '첫 발언자 B', '접근성 모드(25초/턴) 판']));
  L.push(sep(3));
  L.push(row([a.dist.firstSpeaker.A ?? 0, a.dist.firstSpeaker.B ?? 0, a.dist.accessible]));
  L.push('');
  L.push(row(['배심원 정책', '좌석 수', '제출된 표']));
  L.push(sep(3));
  for (const p of JUROR_POLICIES) L.push(row([JUROR_LABEL[p], a.dist.jurorSeatsByPolicy[p] ?? 0, a.dist.jurorBallotsByPolicy[p] ?? 0]));
  L.push('');

  L.push('## 5. 판 상태 (연습·미완료 비율)');
  L.push('');
  L.push(row(['상태', '판 수', '비율']));
  L.push(sep(3));
  for (const [k, n] of Object.entries(a.status).sort((x, y) => y[1] - x[1])) L.push(row([STATUS_LABEL[k] ?? k, n, pct(n, a.rounds)]));
  L.push('');
  L.push(`유예(+30초) 사용: 발췌 ${a.grace.cut}판 (${pct(a.grace.cut, a.rounds)}), 배심 ${a.grace.jury}판 (${pct(a.grace.jury, a.rounds)}).`);
  L.push('silent가 낀 판은 연습이어야 한다(수동 확정 줄 0; 상대가 창을 봉인하지 않는 등 미완료 사유가 겹치면 미완료가 우선). 그 밖의 판이 연습이 되려면 random이 6턴 모두 시간 초과해야 한다. 이 대응은 "판 상태 불일치" 검사가 판마다 재판정해 확인한다.');
  L.push('');

  const dr = a.dropout;
  L.push(`끊김 덧씌움 ${dr.rounds}판: 장기 이탈 기대(판 진행 중 연속 60초 이상 끊김) ${dr.absenceExpected}판, 실제 \`absence\` 사유로 닫힘 ${dr.absenceObserved}판(나머지 기대 판은 창 미봉인이 우선), 끊긴 동안 못 한 봇 동작 ${dr.offlineSkips}회.`);
  L.push('');
  L.push(row(['끊김 판 상태', '판 수']));
  L.push(sep(2));
  for (const [k, n] of Object.entries(dr.byStatus).sort((x, y) => y[1] - x[1])) L.push(row([STATUS_LABEL[k] ?? k, n]));
  L.push('');

  L.push('## 6. 배역 승률과 평균 점수 (정상 판만)');
  L.push('');
  const o = a.overall;
  L.push(row(['정상 판', 'A > B', 'B > A', '동점', 'A 평균', 'B 평균']));
  L.push(sep(6));
  L.push(row([o.ranked, `${o.A} (${pct(o.A, o.ranked)})`, `${o.B} (${pct(o.B, o.ranked)})`, `${o.tie} (${pct(o.tie, o.ranked)})`, f2(o.meanA), f2(o.meanB)]));
  L.push('');
  L.push('조합별 (A 정책 × B 정책):');
  L.push('');
  L.push(row(['A × B', '판', 'A 승', 'B 승', '동점', 'A 평균', 'B 평균']));
  L.push(sep(7));
  for (const [k, m] of Object.entries(a.matrix).sort()) {
    L.push(row([k, m.n, pct(m.A, m.n), pct(m.B, m.n), pct(m.tie, m.n), f2(m.meanA), f2(m.meanB)]));
  }
  L.push('');
  L.push('정책별 (A·B 어느 쪽이든):');
  L.push('');
  L.push(row(['정책', '배역 판', '정상 판', '승', '패', '동점', '승률', '다른 정책 상대 승률(거울 제외)', '평균 판 점수(0~2)']));
  L.push(sep(9));
  for (const p of ROLE_POLICIES) {
    const s = a.byRolePolicy[p];
    L.push(
      row([
        ROLE_LABEL[p],
        s.roleRounds,
        s.ranked,
        s.win,
        s.loss,
        s.tie,
        pct(s.win, s.ranked),
        s.vsOther.n ? `${pct(s.vsOther.win, s.vsOther.n)} (승 ${s.vsOther.win}·패 ${s.vsOther.loss}·무 ${s.vsOther.tie} / ${s.vsOther.n})` : '–',
        s.ranked ? f2(s.scoreSum / s.ranked) : '–',
      ]),
    );
  }
  L.push('');
  L.push('silent는 모든 판이 연습이라 정상 판이 없다(순위 점수 제외가 의도대로 작동).');
  L.push('');

  L.push('## 7. 배심원: 보류율과 사실 정확도');
  L.push('');
  L.push('표 = 실제로 제출된 배심표(연습 판 포함, 미완료 판은 표가 있으면 포함). 정확도는 쟁점 판정 기준(쟁점 2개 × 표).');
  L.push('');
  L.push(row(['배심원 정책', '표', 'A 쟁점 보류율', 'B 쟁점 보류율', '정확도(보류 제외)', '정확도(보류 포함)', '오답률(보류 포함)', '평균 배심원 점수(0~2)', '유예 중 투표']));
  L.push(sep(9));
  for (const p of JUROR_POLICIES) {
    const s = a.byJurorPolicy[p];
    const all = 2 * s.ballots;
    const correct = s.correct.A + s.correct.B;
    const wrong = s.wrong.A + s.wrong.B;
    L.push(
      row([
        JUROR_LABEL[p],
        s.ballots,
        pct(s.hold.A, s.ballots),
        pct(s.hold.B, s.ballots),
        pct(correct, correct + wrong),
        pct(correct, all),
        pct(wrong, all),
        s.ballots ? f2(s.scoreSum / s.ballots) : '–',
        s.graceVotes,
      ]),
    );
  }
  L.push('');
  L.push('쟁점별 정확도(보류 제외 / 보류 포함):');
  L.push('');
  L.push(row(['배심원 정책', 'A 쟁점', 'B 쟁점']));
  L.push(sep(3));
  for (const p of JUROR_POLICIES) {
    const s = a.byJurorPolicy[p];
    L.push(
      row([
        JUROR_LABEL[p],
        `${pct(s.correct.A, s.correct.A + s.wrong.A)} / ${pct(s.correct.A, s.ballots)}`,
        `${pct(s.correct.B, s.correct.B + s.wrong.B)} / ${pct(s.correct.B, s.ballots)}`,
      ]),
    );
  }
  L.push('');
  const pr = a.paired;
  L.push(
    `같은 판 짝 비교(naive와 fifo-aware가 같은 두 장을 읽은 ${pr.rounds}판): fifo-aware가 더 많이 맞힘 ${pr.fifoMoreCorrect}판, naive가 더 많이 맞힘 ${pr.naiveMoreCorrect}판, 같음 ${pr.same}판. ` +
      '(naive가 더 맞힌 판은 fifo-aware가 확정하지 못해 보류한 연결을 naive가 "바로 앞 질문"으로 읽어 우연히 맞힌 경우다. fifo-aware는 모든 가능 세계에서 같은 연결만 쓰므로 오답이 구조적으로 0이다 — 자기 점검 검사가 이를 판마다 확인한다.)',
  );
  L.push('');

  L.push('## 8. 연타 덫의 효과');
  L.push('');
  L.push('연타 덫 = 한 배역이 한 턴에 [질문, 상대 쟁점 질문]을 연타로 낸 판(원문에서 판별, 어느 정책이 냈든). 그 판의 배심표가 덫 설치자의 상대 쟁점을 어떻게 판정했는지:');
  L.push('');
  L.push(row(['배심원 정책', '대상 판정 수', '오도(설치자에게 유리하게 틀림)', '정답', '보류', '반대로 틀림']));
  L.push(sep(6));
  for (const p of JUROR_POLICIES) {
    const t = a.trapEffect[p];
    const c = (n: number) => `${n} (${pct(n, t.ballots)})`;
    L.push(row([JUROR_LABEL[p], t.ballots, c(t.misled), c(t.correct), c(t.hold), c(t.wrongOther)]));
  }
  L.push('');

  L.push('## 9. 공방 행태: 연타·자동 확정·창 선택');
  L.push('');
  L.push(`전체 연타 사용률(연타 턴 / 배역 턴): ${pct(a.burstRate.n, a.burstRate.d)} · 전체 자동 확정 비율(자동 확정 턴 / 배역 턴): ${pct(a.autoRate.n, a.autoRate.d)}`);
  L.push('');
  L.push(row(['정책', '배역 판', '연타 사용률', '판당 연타', '답 2개 연타', '자동 확정 비율', '판당 수동 줄', '판당 질문', '연타 덫 설치 판']));
  L.push(sep(9));
  for (const p of ROLE_POLICIES) {
    const s = a.byRolePolicy[p];
    L.push(
      row([
        ROLE_LABEL[p],
        s.roleRounds,
        pct(s.bursts, s.turns),
        s.roleRounds ? f2(s.bursts / s.roleRounds) : '–',
        s.doubleAnswers,
        pct(s.autoTurns, s.turns),
        s.roleRounds ? f2(s.manualLines / s.roleRounds) : '–',
        s.roleRounds ? f2(s.questions / s.roleRounds) : '–',
        `${s.trapInstalled} (${pct(s.trapInstalled, s.roleRounds)})`,
      ]),
    );
  }
  L.push('');
  L.push('창 선택 의도(봇이 밝힌 분류):');
  L.push('');
  const ORDER = ['trap', 'expose', 'explain', 'counter', 'random', 'silent', 'other', 'none'];
  const present = new Set(ROLE_POLICIES.flatMap((p) => Object.keys(a.byRolePolicy[p].intents)));
  const intents = [...ORDER.filter((k) => present.has(k)), ...[...present].filter((k) => !ORDER.includes(k))];
  L.push(row(['정책', ...intents.map((k) => INTENT_LABEL[k] ?? k), '유예 중 봉인']));
  L.push(sep(intents.length + 2));
  for (const p of ROLE_POLICIES) {
    const s = a.byRolePolicy[p];
    L.push(row([ROLE_LABEL[p], ...intents.map((k) => s.intents[k] ?? 0), s.sealedInGrace]));
  }
  L.push('');

  L.push('## 10. 판당 줄 수 분포');
  L.push('');
  const keys = Object.keys(a.linesHist).map(Number).sort((x, y) => x - y);
  L.push(row(['줄 수', ...keys.map(String), '평균']));
  L.push(sep(keys.length + 2));
  L.push(row(['판 수', ...keys.map((k) => a.linesHist[String(k)] ?? 0), f2(a.linesMean)]));
  L.push('');
  L.push('12턴 × 턴당 1~2줄이므로 12~24줄 범위. 연타 토큰이 1인당 3개라 이론상 최대 18줄이다.');
  L.push('');

  L.push('## 11. 봇·모형 정의와 한계');
  L.push('');
  L.push('배역 정책 (`sim/bots.ts`):');
  L.push('');
  L.push('- **random**: 그 턴의 합법 묶음(답·내 카드 질문·자유 줄, 토큰이 있으면 30% 확률로 2줄)을 `evaluateBundle`로 걸러 종류 모양별로 고르게 뽑는다. 8% 확률로 시간 초과, 약 10%는 경계 시각(턴이 열린 바로 그 시각·마감 1ms 전)에 제출. 창은 합법 창 중 무작위, 약 11%는 유예 중에(경계: 첫 마감 1ms 전·첫 마감 그 시각·유예 마감 1ms 전 포함), 2%는 봉인하지 않는다.');
  L.push('- **burst-trap(연타 덫)**: 상대 쟁점 질문 I의 정직한 답이 불리하면, 답이 ‘응’인 곁가지 질문 S를 골라 상대 대기열이 빈 첫 기회에 [S, I]를 연타로 낸다(첫 ‘응’은 S의 답). I의 답이 원래 유리하면 I만 묻는다(폭로). 밀린 답은 한 줄씩, 나머지는 도발 자유 줄. 창은 naive 읽기 점수가 가장 높은 창(동점이면 fifo 점수·I 포함 순).');
  L.push('- **defense(방어)**: 밀린 질문이 2개 이상이면 연타로 답 두 개를 붙인다(첫 답변 턴부터). 질문 차례에는 정직하게 읽혀도 유리한 질문만(맞폭로), 강제 질문 턴에는 가장 덜 해로운 질문. 창은 상대가 naive 기준으로 고를 창을 예상해, 그 창과 함께 읽힐 때 naive·fifo-aware 평균 점수가 가장 높은 창(동점이면 해명 창 → 맞폭로 창).');
  L.push('- **silent(무반응)**: 공방 전 턴 시간 초과(엔진 자동 확정만), 준비·접근성 요청 없음(브리핑 마감 자동 시작), 창은 첫 마감을 넘긴 뒤 유예 중 무작위 봉인 → 배심까지 가서 연습으로 닫히는지 확인.');
  L.push('');
  L.push('배심원 정책: **naive**는 장마다 ‘응/아니’를 그 장 안 바로 앞 상대 질문의 답으로 읽는다. **fifo-aware**는 두 장의 합집합을 놓고, 보이지 않는 앞부분을 규칙(턴 첫 줄은 밀린 답 우선·강제 질문·침묵은 자동 단독 줄·질문 5회·대기열 용량·FIFO)에 맞는 모든 세계로 펼쳐, 모든 세계에서 같은 질문에 이어지는 답만 쓴다(`sim/juror-model.ts`). **random**은 쟁점·사과표 무작위, 약 12%는 유예 중 투표(첫 마감 그 시각·유예 마감 1ms 전 경계 포함), 약 6%는 투표하지 않는다. naive·fifo-aware의 사과표는 판정에서 기계적으로 정한다(참인 쟁점의 배역, 둘 다면 ‘둘 다’, 없으면 보류) — 점수와 무관.');
  L.push('');
  L.push('정보 규율: 봇은 `GameState`를 받지 않고 `sim/observe.ts`가 뽑은 그 좌석의 관찰(SPEC 8절 범위)만 쓴다. 배역은 사실표·질문 카드·원문(연결키·질문 id 없음)·내 대기열·토큰을, 배심원은 두 장의 허용 필드(줄 번호·화자·선서 여부·종류·원문)와 공개된 첫 발언자만 본다. 난수는 `rngFor(시드, 라벨)`만 쓴다.');
  L.push('');
  L.push('한계(해석할 때 주의):');
  L.push('');
  L.push('- 사람의 "문장 이해"는 콘텐츠의 질문 문장 → 사실·yesWhen 대응표로, "상식"은 사건의 사실 제약(implies·atMostOne)으로 흉내 냈다. 사실값은 배심원 모형에 없다. 자유 줄(변명·도발·거짓말)의 설득력은 모형에 없다 — 봇 배심원은 자유 줄을 무시한다.');
  L.push('- 따라서 승률·정확도는 봇끼리의 상대 비교일 뿐 사람 플레이의 균형 지표가 아니다. 사람 대상 재미·균형 검증은 별도 인계 항목이다.');
  L.push('- 판마다 새 방이므로 측정 판은 라운드 0 또는 1이다. 역할 교대·여러 판 누적 합계는 엔진 테스트(`packages/devils-edit/test/engine.*`)가 다룬다. 기권은 B 선공 판의 워밍업(라운드 0)에서만 거치고 측정하지 않는다. 끊김은 엔진 상태 수준(`setPresence`)만 흉내 내며, 실제 소켓 재접속·중복 명령 영수증은 서버 테스트·E5 소관이다.');
  L.push('');
  return L.join('\n');
}
