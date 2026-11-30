/**
 * 종료 영수증(집계) 계산. 원장 행(wm_ledger)과 잔액(wm_balances)만으로 만든다. 원문은 쓰지 않는다.
 * 순수 함수라 서버 트랜잭션 밖에서도 같은 입력이면 같은 결과가 나온다.
 */
import type {
  AggregateLine,
  AggregateReceipt,
  CardId,
  CompiledDict,
  EndReason,
  Seat,
} from '../contracts.ts';

export interface LedgerRow {
  seq: number;
  lexemeId: string;
  count: number;
  from: Seat;
  to: Seat;
}

export interface AggregateInput {
  /**
   * 방의 사전(표제어 이름·버전). 사전을 불러올 수 없으면(9.1 S7) moving이 빈 대체 사전을 넘긴다
   * → 표제어 이름은 id로 대신한다.
   */
  dict: Pick<CompiledDict, 'version' | 'rulesVersion' | 'moving'>;
  cardId: CardId;
  startedAt: number | null;
  endedAt: number;
  reason: EndReason;
  endedBy: Seat | null;
  /** seq 오름차순(같은 seq 안에서는 lexemeId 오름차순) */
  ledger: readonly LedgerRow[];
  /** 종료 직전 잔액. 없는 표제어는 원장에서 다시 계산한다 */
  balances: ReadonlyMap<string, { A: number; B: number }>;
  messageCount: { A: number; B: number };
}

/** 코드 단위 사전순 비교(ledger/pure.ts normalizeMoves와 같은 기준) */
export function cmpId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function computeAggregate(input: AggregateInput): AggregateReceipt {
  interface Acc {
    sentAtoB: number;
    sentBtoA: number;
    first: 'AtoB' | 'BtoA';
  }
  const acc = new Map<string, Acc>();
  const ordered = [...input.ledger].sort((x, y) => x.seq - y.seq || cmpId(x.lexemeId, y.lexemeId));
  for (const row of ordered) {
    const dir: 'AtoB' | 'BtoA' = row.from === 'A' ? 'AtoB' : 'BtoA';
    let a = acc.get(row.lexemeId);
    if (!a) {
      a = { sentAtoB: 0, sentBtoA: 0, first: dir };
      acc.set(row.lexemeId, a);
    }
    if (dir === 'AtoB') a.sentAtoB += row.count;
    else a.sentBtoA += row.count;
  }

  const lines: AggregateLine[] = [];
  let totalAtoB = 0;
  let totalBtoA = 0;
  for (const lexemeId of [...acc.keys()].sort(cmpId)) {
    const a = acc.get(lexemeId)!;
    const def = input.dict.moving.get(lexemeId);
    const returned = a.first === 'AtoB' ? a.sentBtoA : a.sentAtoB;
    const final =
      input.balances.get(lexemeId) ?? {
        // 잔액 행이 없으면(비정상) 원장으로 다시 계산: 초기 1:1에서 이동만 반영
        A: 1 - a.sentAtoB + a.sentBtoA,
        B: 1 + a.sentAtoB - a.sentBtoA,
      };
    const line: AggregateLine = {
      lexemeId,
      headword: def?.headword ?? lexemeId,
      sentAtoB: a.sentAtoB,
      sentBtoA: a.sentBtoA,
      returned,
      firstDirection: a.first,
      oneWay: returned === 0,
      final: { A: final.A, B: final.B },
    };
    if (def?.senseLabel !== undefined) line.senseLabel = def.senseLabel;
    lines.push(line);
    totalAtoB += a.sentAtoB;
    totalBtoA += a.sentBtoA;
  }

  return {
    dictVersion: input.dict.version,
    rulesVersion: input.dict.rulesVersion,
    cardId: input.cardId,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    reason: input.reason,
    endedBy: input.endedBy,
    messageCount: { A: input.messageCount.A, B: input.messageCount.B },
    lines,
    oneWay: lines.filter((l) => l.oneWay).map((l) => l.lexemeId),
    totalMoved: { AtoB: totalAtoB, BtoA: totalBtoA },
  };
}
