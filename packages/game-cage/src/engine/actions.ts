/**
 * listActions — 지금 보낼 수 있는 명령(버튼·봇용). 각 항목의 payload 는 그대로 applyCommand 에 보낼 수 있다.
 * enabled/reason 은 대부분 실제 리듀서로 시험 적용(dry-run)해 계산하므로 규칙과 어긋나지 않는다.
 */
import type { ActionView, GameCommand, GameState, Role } from '../contract.ts';
import { ARTIFACTS } from '../content/artifacts.ts';
import { CHAPTERS } from '../content/chapters.ts';
import { FUNCTIONS } from '../content/functions.ts';
import { HINT_LIST } from '../content/labels.ts';
import { applyCommand } from './apply.ts';
import { gateChoiceLabel, gateChoices } from './gate.ts';
import { LIMITS } from './payload.ts';
import { futureArtifactName } from './text.ts';
import { isNewArtifact, josa, nodeDef } from './util.ts';

function dry(state: GameState, role: Role, cmd: { type: string; payload: Record<string, unknown> }): { enabled: boolean; reason?: string } {
  const r = applyCommand(state, role, cmd as GameCommand);
  return r.ok ? { enabled: true } : { enabled: false, reason: r.message };
}

function action(
  state: GameState,
  role: Role,
  type: ActionView['type'],
  payload: Record<string, unknown>,
  label: string,
  group: string,
  known?: { enabled: boolean; reason?: string },
): ActionView {
  const res = known ?? dry(state, role, { type, payload });
  const out: ActionView = { type, payload, label, group, enabled: res.enabled };
  if (!res.enabled && res.reason) out.reason = res.reason;
  return out;
}

const OPS_WITH_TARGET = new Set(['capture', 'reflect', 'filter']);

function pastActions(state: GameState): ActionView[] {
  const out: ActionView[] = [];
  const ch = state.chapter;
  if (state.phase === 'gate') {
    out.push(action(state, 'past', 'advance', {}, '다음 지층으로', 'advance', { enabled: true }));
    return out;
  }
  if (state.phase === 'ended') return out;

  const here = nodeDef(ch.id, ch.world.position);
  if (!here) return out;

  for (const nb of here.neighbors) {
    const n = nodeDef(ch.id, nb);
    if (!n) continue;
    out.push(action(state, 'past', 'move', { to: nb }, `${josa(n.name, '으로/로')} 이동`, 'move', { enabled: true }));
  }

  for (const t of CHAPTERS[ch.id].traceActions) {
    out.push(action(state, 'past', 'makeTrace', { actionId: t.id }, t.label, 'trace'));
  }

  if (state.phase === 'explore' && here.stand) {
    out.push(action(state, 'past', 'placeOnStand', {}, `${here.stand.name}에 물건 올려 두기`, 'stand'));
  }

  if (ch.id === 'belfry' && ch.debts.some((d) => d.debt.kind === 'release_darkness' && d.status === 'open')) {
    out.push(action(state, 'past', 'resolveDebt', { op: 'releaseDarkness' }, `${here.name}에서 새장의 어둠 풀어 주기`, 'debt'));
  }

  if (state.phase === 'trial' && ch.grant) {
    const fdef = FUNCTIONS[ch.grant.functionId];
    for (const op of fdef.ops) {
      if (OPS_WITH_TARGET.has(op.op)) {
        const targets = op.op === 'reflect' ? [...here.neighbors] : [here.id, ...here.neighbors];
        for (const tid of targets) {
          const tn = nodeDef(ch.id, tid);
          if (!tn) continue;
          out.push(
            action(state, 'past', 'useFunction', { op: op.op, target: tid }, `${fdef.icon} ${op.label} → ${tid === here.id ? '지금 칸' : tn.name}`, 'function'),
          );
        }
      } else {
        out.push(action(state, 'past', 'useFunction', { op: op.op }, `${fdef.icon} ${op.label}`, 'function'));
      }
    }
    out.push(action(state, 'past', 'resetTrial', {}, '시험 되감기 — 시험 시작 상태로 처음부터', 'trial', { enabled: true }));
  }

  for (const choice of gateChoices(ch.id)) {
    const payload: Record<string, unknown> = choice === undefined ? {} : { choice };
    out.push(action(state, 'past', 'pressGate', payload, gateChoiceLabel(ch.id, choice), 'gate'));
  }
  return out;
}

function futureActions(state: GameState): ActionView[] {
  const out: ActionView[] = [];
  const ch = state.chapter;
  if (state.phase === 'gate') {
    out.push(action(state, 'future', 'advance', {}, '다음 지층으로', 'advance', { enabled: true }));
    return out;
  }
  if (state.phase === 'ended') return out;

  for (const aid of Object.keys(ch.artifacts) as (keyof typeof ARTIFACTS)[]) {
    const art = ch.artifacts[aid];
    if (!art || !art.excavated) continue;
    const name = futureArtifactName(state, aid);
    for (const part of ARTIFACTS[aid].parts) {
      out.push(
        action(state, 'future', 'investigate', { artifactId: aid, partId: part.id }, `${name} · ${part.name} 조사`, 'investigate', {
          enabled: true,
        }),
      );
    }
  }

  const paperPhase = state.phase === 'excavate' || state.phase === 'review' || state.phase === 'trial';
  const newArt = CHAPTERS[ch.id].newArtifacts.find((a) => isNewArtifact(ch.id, a) && ch.artifacts[a]?.excavated);
  out.push(
    action(
      state,
      'future',
      'draftPaper',
      { artifactId: newArt ?? CHAPTERS[ch.id].newArtifacts[0], rawText: '', title: '', meaning: null, citedEvidenceIds: [] },
      '논문 쓰기 — 과거형 문장·뜻 타일·인용 증거',
      'paper',
      !paperPhase || !newArt
        ? { enabled: false, reason: '유물이 발굴대에 올라온 뒤에 쓸 수 있다.' }
        : ch.papers.length >= LIMITS.papers
          ? { enabled: false, reason: `논문은 한 지층에 ${LIMITS.papers}편까지 쓸 수 있다 — 기존 논문을 고쳐 써라.` }
          : { enabled: true },
    ),
  );

  for (const paper of ch.papers) {
    const name = paper.title.trim() || `논문 ${paper.id}`;
    if (paper.status !== 'approved' && paper.status !== 'fixed') {
      out.push(
        action(
          state,
          'future',
          'reviewPaper',
          { paperId: paper.id },
          `「${name}」 심사 받기`,
          'paper',
          paperPhase ? { enabled: true } : { enabled: false, reason: '지금은 심사할 수 없다.' },
        ),
      );
    }
    if (paper.status === 'reviewed') {
      out.push(action(state, 'future', 'submitPaper', { paperId: paper.id }, `「${name}」 제출 — 과거에게 기능 부여`, 'paper'));
    }
  }

  if (state.phase === 'trial') {
    out.push(action(state, 'future', 'requestRevision', {}, '가설 수정 요청 — 기능 회수, 현장 되돌리기', 'trial', { enabled: true }));
  }

  for (const h of HINT_LIST) {
    out.push(action(state, 'future', 'sendHint', { hintId: h.id }, `신호 보내기: ${h.icon} ${h.label}`, 'hint', { enabled: true }));
  }
  return out;
}

export function listActions(state: GameState, role: Role): ActionView[] {
  return role === 'past' ? pastActions(state) : futureActions(state);
}
