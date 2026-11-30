/**
 * 무대 검증기 — 저장된 해법을 헤드리스로 재생해 기대(통과/실패)와 비교한다.
 *
 *   npm run verify                                   모든 레벨 점검(checkLevel) + 모든 SOLUTIONS 재생
 *   npm run verify -- --level main                   한 레벨의 해법만
 *   npm run verify -- --solution main-A --beats      한 해법 + 박별 줄(minIoU·최대 노출·큐·교대·이벤트)
 *                                                    큐: '턱 큐(q1·q3)' = 필수 박 부위 큐, '턱 제자리(q0~q3·잠금 전|뒤)' = 걸쇠 유지(R-7.4b)
 *   npm run verify -- --plan my-plan.json [--level main] [--beats]
 *                                                    UI 가 내보낸 Plan JSON 재생(기대값 없음, 결과만 출력)
 *   npm run verify -- --json                         기계용 JSON 출력
 *
 * 종료 코드: 레벨 점검 문제가 있거나, 해법 결과가 expect / expectFailReasons 또는 추가 관측(SOLUTION_PROBES:
 * 박별 노출·오차, 교대 성패, 거부돼야 할 행동, 최종 의심)과 다르면 1.
 */
import { readFileSync } from 'node:fs';
import {
  checkLevel,
  clockLabel,
  parsePlan,
  planIssues,
  simulate,
  stateHash,
  type CueCheck,
  type FailReason,
  type LevelData,
  type Plan,
  type SimResult,
  type SolutionSpec,
} from '../src/core/index';
import { LEVELS, SOLUTIONS, SOLUTION_PROBES, getLevel, type SolutionProbe } from '../src/levels/index';

interface Row {
  id: string;
  levelId: string;
  name: string;
  expect: 'pass' | 'fail' | null;
  expectFailReasons: FailReason[];
  success: boolean;
  ok: boolean;
  why: string[];
  actors: Array<{ id: string; name: string; exitBeat: number | null; clock: string | null; boarded: boolean | null; deadline: number | null }>;
  suspicionFinal: number;
  suspicionPeak: number;
  bowCount: number;
  earlyBows: number;
  lastExitBeat: number | null;
  failReasons: FailReason[];
  firstFailure: string | null;
  rejected: number;
  /** 추가 관측(SOLUTION_PROBES) 항목 수 */
  probes: number;
  finalHash: string;
  ms: number;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

function run(level: LevelData, plan: Plan, spec: Pick<SolutionSpec, 'id' | 'name' | 'expect' | 'expectFailReasons'> | null): { row: Row; res: SimResult } {
  const t0 = performance.now();
  const res = simulate(level, plan);
  const ms = performance.now() - t0;
  const o = res.outcome;
  const reasons = [...new Set(o.failures.map((f) => f.reason))];
  const why: string[] = [];
  let ok = true;
  if (spec && spec.expect) {
    if (spec.expect === 'pass' && !o.success) {
      ok = false;
      why.push(`통과 기대인데 실패(${reasons.join(',') || '사유 없음'})`);
    }
    if (spec.expect === 'fail') {
      if (o.success) {
        ok = false;
        why.push('실패 기대인데 통과');
      }
      for (const r of spec.expectFailReasons ?? []) {
        if (!reasons.includes(r)) {
          ok = false;
          why.push(`기대한 실패 사유 ${r} 없음`);
        }
      }
    }
  }
  const probe = spec ? SOLUTION_PROBES[spec.id] : undefined;
  const probeCount = probe ? checkProbe(res, probe, why) : 0;
  if (why.length) ok = false;
  const final = res.states[res.states.length - 1]!;
  const row: Row = {
    id: spec?.id ?? '(plan)',
    levelId: level.id,
    name: spec?.name ?? '',
    expect: spec?.expect ?? null,
    expectFailReasons: spec?.expectFailReasons ?? [],
    success: o.success,
    ok,
    why,
    actors: level.actors.map((a) => ({
      id: a.id,
      name: a.name,
      exitBeat: o.exitBeats[a.id] ?? null,
      clock: o.exitBeats[a.id] != null ? clockLabel(level, o.exitBeats[a.id]!) : null,
      boarded: o.boarded[a.id] ?? null,
      deadline: a.deadlineBeat,
    })),
    suspicionFinal: o.suspicionFinal,
    suspicionPeak: o.suspicionPeak,
    bowCount: o.bowCount,
    earlyBows: o.earlyBows,
    lastExitBeat: o.lastExitBeat,
    failReasons: reasons,
    firstFailure: o.failures[0] ? `${o.failures[0].beat}박 ${o.failures[0].reason}: ${o.failures[0].message}` : null,
    rejected: planIssues(level, plan).length,
    probes: probeCount,
    finalHash: stateHash(final),
    ms,
  };
  return { row, res };
}

/** SOLUTION_PROBES 비교. 어긋나면 why 에 한국어 사유를 넣는다. 반환: 비교한 항목 수 */
function checkProbe(res: SimResult, p: SolutionProbe, why: string[]): number {
  let n = 0;
  const rep = (beat: number) => res.reports[beat - 1];
  if (p.suspicionFinal !== undefined) {
    n++;
    if (res.outcome.suspicionFinal !== p.suspicionFinal) why.push(`관측: 최종 의심 ${res.outcome.suspicionFinal} ≠ 기대 ${p.suspicionFinal}`);
  }
  for (const b of p.beats ?? []) {
    n++;
    const r = rep(b.beat);
    if (!r) {
      why.push(`관측: ${b.beat}박 보고서 없음`);
      continue;
    }
    if (b.exposure !== undefined && (r.exposureAdded > 0) !== b.exposure) {
      why.push(`관측: ${b.beat}박 노출 +10 ${r.exposureAdded > 0 ? '있음' : '없음'} (기대 ${b.exposure ? '있음' : '없음'}, 최대 ${r.maxExposure.toFixed(2)})`);
    }
    if (b.error !== undefined && (r.errorAdded > 0) !== b.error) {
      why.push(`관측: ${b.beat}박 오차 +4 ${r.errorAdded > 0 ? '있음' : '없음'} (기대 ${b.error ? '있음' : '없음'}, 최소 IoU ${r.minIoU.toFixed(3)})`);
    }
    if (b.exposedActors && b.exposedActors.join(',') !== r.exposedActors.join(',')) {
      why.push(`관측: ${b.beat}박 노출 배우 [${r.exposedActors.join(',')}] ≠ 기대 [${b.exposedActors.join(',')}]`);
    }
  }
  for (const h of p.handovers ?? []) {
    n++;
    const hc = rep(h.beat)?.handovers.find((x) => x.roleId === h.roleId);
    if (!hc) why.push(`관측: ${h.beat}박 ${h.roleId} 교대 시도 없음`);
    else if (hc.ok !== h.ok) why.push(`관측: ${h.beat}박 ${h.roleId} 교대 ${hc.ok ? '성공' : '실패'} (기대 ${h.ok ? '성공' : '실패'})`);
  }
  for (const x of p.rejected ?? []) {
    n++;
    const a = rep(x.beat)?.actions.find((y) => y.actorId === x.actor && !y.ok);
    if (!a) why.push(`관측: ${x.beat}박 ${x.actor} 행동이 거부되지 않음`);
    else if (x.messageIncludes && !(a.message ?? '').includes(x.messageIncludes)) {
      why.push(`관측: ${x.beat}박 ${x.actor} 거부 사유 '${a.message ?? ''}' 에 '${x.messageIncludes}' 없음`);
    }
  }
  return n;
}

function pad(s: string, n: number): string {
  // 한글은 두 칸으로 센다
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᇿ㄰-㆏가-힣]/.test(ch) ? 2 : 1;
  return s + ' '.repeat(Math.max(0, n - w));
}

function printRow(level: LevelData, r: Row): void {
  const mark = r.expect === null ? '··' : r.ok ? 'OK' : '✗✗';
  const result = r.success ? '통과' : `실패(${r.failReasons.join(',')})`;
  const exp = r.expect === null ? '' : ` 기대 ${r.expect === 'pass' ? '통과' : `실패${r.expectFailReasons.length ? `(${r.expectFailReasons.join(',')})` : ''}`}`;
  console.log(`${mark} ${pad(r.id, 20)} ${pad(r.name, 22)} → ${result}${exp}  [${r.ms.toFixed(0)}ms]`);
  const actors = r.actors
    .map((a) => {
      const dl = a.deadline != null ? `/마감${a.deadline}` : '';
      if (a.exitBeat == null) return `${a.name} 남음${dl}`;
      const b = a.deadline == null ? '퇴장' : a.boarded ? '탑승' : '놓침';
      return `${a.name} ${a.exitBeat}박 ${a.clock} ${b}${dl}`;
    })
    .join(' · ');
  console.log(`     배우: ${actors}`);
  console.log(
    `     의심 최종 ${r.suspicionFinal} / 최고 ${r.suspicionPeak} (한도 ${level.suspicionLimit}) · 인사 ${level.bow ? `${r.bowCount}회${r.earlyBows ? ` (이른 인사 ${r.earlyBows})` : ''}` : '해당 없음'} · 잠금 ${r.lastExitBeat ?? '-'}박 · 계획 거부 ${r.rejected}건${r.probes ? ` · 관측 ${r.probes}개` : ''}`,
  );
  if (r.firstFailure) console.log(`     첫 실패: ${r.firstFailure}`);
  for (const w of r.why) console.log(`     !! ${w}`);
}

/**
 * 큐 한 건: 필수 박 부위 큐(R-7.4)는 '턱 큐(q1·q3)' + 지정 서브포즈 순 창 IoU,
 * 걸쇠 유지 검사(R-7.4b)는 '턱 제자리(q0~q3·잠금 전|잠금 뒤)' + 걸쇠 유지 IoU 4개 — 둘을 헷갈리지 않게 이름과 서브포즈를 붙인다.
 * 잠금 전 걸쇠 유지는 창 안 장치가 그 박에 움직인 빈 박에만 기록되고 실패해도 +4 뿐, 잠금 뒤 실패는 +4 + POST_EXIT_CUE.
 * prevLocked = 직전 박 끝 상태의 잠금 여부(엔진이 잠금 전/뒤를 가르는 기준과 같음).
 */
function cueText(level: LevelData, c: CueCheck, prevLocked: boolean): string {
  const role = level.roles.find((r) => r.id === c.roleId);
  const rn = role?.name ?? c.roleId;
  const vals = c.ious.map((x) => x.toFixed(2)).join('/');
  if (c.kind === 'hold') return `${rn} 제자리(q0~q3·${prevLocked ? '잠금 뒤' : '잠금 전'}) ${vals}${c.ok ? '' : '✗'}`;
  const des = role?.designatedSubposes.length ? role.designatedSubposes : [0, 1, 2, 3];
  return `${rn} 큐(${des.map((q) => `q${q}`).join('·')}) ${vals}${c.ok ? '' : '✗'}`;
}

function printBeats(level: LevelData, res: SimResult): void {
  for (const rep of res.reports) {
    const exp = rep.subposes.map((s) => Math.max(0, ...Object.values(s.exposure)).toFixed(2)).join('/');
    const prevLocked = res.states[rep.beat - 1]?.locked ?? false;
    const cues = rep.cueChecks.map((c) => cueText(level, c, prevLocked)).join(' ');
    const hos = rep.handovers
      .map((h) => `교대 ${h.roleId} ${h.ok ? '성공' : '실패'} 장치 ${h.deviceIoU.map((x) => x.toFixed(2)).join('/')} 역할 ${h.roleIoU.map((x) => x.toFixed(2)).join('/')}`)
      .join(' ');
    const bow = level.bow ? ` 인사 ${rep.subposes.map((s) => s.bowClass ?? '-').join('')}` : '';
    const add = rep.errorAdded || rep.exposureAdded ? ` +${rep.errorAdded + rep.exposureAdded}` : '';
    const flagMark = rep.errorAdded || rep.exposureAdded || rep.failures.length ? '*' : ' ';
    console.log(
      `${flagMark}${String(rep.beat).padStart(3)} ${clockLabel(level, rep.beat)} minIoU ${rep.minIoU.toFixed(3)} 노출 ${exp} 의심 ${rep.suspicionAfter}${add}${cues ? ` | 큐 ${cues}` : ''}${hos ? ` | ${hos}` : ''}${bow}`,
    );
    const ev = rep.events.filter((e) => !/^.+: (대기|자동 수동 연기)$/.test(e));
    for (const e of ev) console.log(`       · ${e}`);
    for (const f of rep.failures) console.log(`       ✗ ${f.reason}: ${f.message}`);
  }
}

function main(): void {
  const json = flag('json');
  const beats = flag('beats');
  const levelFilter = arg('level');
  const solFilter = arg('solution');
  const planFile = arg('plan');
  let failed = false;
  const out: { levels: Array<{ id: string; problems: string[] }>; rows: Row[] } = { levels: [], rows: [] };

  // 레벨 점검
  for (const lv of LEVELS) {
    if (levelFilter && lv.id !== levelFilter) continue;
    const problems = checkLevel(lv);
    out.levels.push({ id: lv.id, problems });
    if (problems.length) failed = true;
    if (!json) console.log(`레벨 ${pad(lv.id, 12)} ${lv.title} — ${problems.length ? `문제 ${problems.length}건: ${problems.join(' / ')}` : '점검 이상 없음'}`);
  }
  if (!json) console.log('');

  if (planFile) {
    const plan = parsePlan(readFileSync(planFile, 'utf8'));
    const level = getLevel(levelFilter ?? plan.levelId);
    const { row, res } = run(level, plan, null);
    out.rows.push(row);
    if (!json) {
      printRow(level, row);
      if (beats) printBeats(level, res);
    }
  } else {
    const list = SOLUTIONS.filter((s) => (!levelFilter || s.levelId === levelFilter) && (!solFilter || s.id === solFilter));
    if (list.length === 0) {
      console.error('재생할 해법이 없음');
      process.exit(1);
    }
    for (const sol of list) {
      const level = getLevel(sol.levelId);
      if (sol.plan.levelId !== level.id) {
        failed = true;
        console.error(`${sol.id}: plan.levelId(${sol.plan.levelId}) ≠ levelId(${sol.levelId})`);
      }
      const { row, res } = run(level, sol.plan, sol);
      out.rows.push(row);
      if (!row.ok) failed = true;
      if (!json) {
        printRow(level, row);
        if (beats) printBeats(level, res);
      }
    }
  }

  if (json) console.log(JSON.stringify(out, null, 2));
  else {
    const n = out.rows.length;
    const bad = out.rows.filter((r) => !r.ok).length;
    console.log(`\n${failed ? '불일치 있음' : '모두 기대와 일치'} — 해법 ${n}개 중 불일치 ${bad}개, 레벨 문제 ${out.levels.filter((l) => l.problems.length).length}개`);
  }
  process.exit(failed ? 1 : 0);
}

main();
