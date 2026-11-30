/**
 * compileDict(def): 이동·무료 어휘 × 버전 있는 문법 표 → 모든 표면형 색인(해시).
 * - 결정론: 같은 def면 언제나 같은 색인(배열 순서·정렬 고정, Map은 삽입 순서).
 * - 브라우저에서도 동작(Node 모듈 import 금지).
 * - 무료/이동 동형 충돌은 예외 표(rules.exceptions)에 없으면 throw(개발 중 오류, 테스트로 고정).
 */
import type {
  CompiledDict,
  DictDef,
  FreeCategoryId,
  FreeLexemeDef,
  MovingLexemeDef,
  TailTag,
} from '../contracts.ts';
import { conjugate, eoForm, hadaTable, type StemPos } from './conjugate.ts';
import { addJong, finalClass, isAllSyllables, jongOf, lastChar, replaceLast, type FinalClass } from './hangul.ts';
import { getRules } from './rules/index.ts';
import type { ParticleDef, RulesDef } from './rules/types.ts';

/** 엔진 내부 꼬리: 계약 TailTag + 숫자(NUM) + 관형형(ADN) */
export type TailKey = TailTag | 'NUM' | 'ADN';

export interface PartSpec {
  /** 음절 수 */
  len: number;
  /** 이동 표제어(또는 동형어 후보)를 싣는 부분인가 */
  lex: boolean;
  freeCat?: FreeCategoryId;
  note?: string;
}

export type GateKind = 'aux' | 'unit' | 'bound';

/** 색인 한 항목 = 한 어절 구간을 덮는 단어 읽기 하나 */
export interface Cand {
  move: boolean;
  lexemeId?: string;
  freeId?: string;
  /** 무료 단어 전체 범주(lex 부분의 범주) */
  freeCat?: FreeCategoryId;
  parts: PartSpec[];
  tail: TailKey | null;
  /** 이 꼬리 뒤에서만 쓰이는 읽기(보조용언·단위·의존 명사) */
  gate: TailKey[] | null;
  gateKind: GateKind | null;
  /** 같은 표제어의 여러 읽기 중 우선순위(작을수록 먼저) */
  prio: number;
  /**
   * 조사(또는 서술격 조사)로 끝나는 낱말인가. 조사는 어절의 끝이므로 같은 어절에서 이 낱말 뒤에 다른 낱말이 올 수 없다
   * (wm-rules-1 '조사 닫기': '4랑해'·'너랑해'·'일요일에'를 나눠 읽지 않는다).
   */
  closes: boolean;
  /**
   * 용언 활용형이면 그 어미 id(등록 표면형이면 'extra'). 문맥 규칙(먹기 전)과 '용언 닫기'(같은 어절에서 활용형 뒤에 체언이 오지 않음)에 쓴다.
   */
  endingId?: string;
  /** 생성 순서(결정론적 동률 처리) */
  seq: number;
}

export interface NumSuffix {
  /** 숫자에 붙어 숫자 형태가 되는 단위 길이(음절) */
  unitLen: number;
  /** 단위 뒤 조사·계사 설명 */
  restNote?: string;
}

/** 이 사전에서 쓰는 문맥 규칙(사전에 표제어가 있는 것만) */
export interface EngineContext {
  timeNoun: null | {
    lexemeId: string;
    bare: string;
    bareFreeId: string;
    note: string;
    afterEndings: Set<string>;
    afterUnits: Set<string>;
    afterLexemes: Set<string>;
  };
  nominalized: Map<string, { freeId: string; lexemeId: string; endingId: string; note: string }>;
}

export interface Engine {
  rules: RulesDef;
  context: EngineContext;
  index: Map<string, Cand[]>;
  maxLen: number;
  /** 정수 뒤 한글 꼬리(단위·조사) */
  intSuffix: Map<string, NumSuffix>;
  /** 시각 뒤 한글 꼬리(조사) */
  timeSuffix: Map<string, NumSuffix>;
  /** 단독으로 쓰이면 PARTICLE_ALONE 인 조사·계사 사슬 */
  particleOnly: Set<string>;
  roleNames: string[];
  /** 배역명으로 시작하는 표면형(NAME 오류 제안용) */
  nameSurfaces: string[];
  /** 뜻 선택 화면 이름(senseLabel 없으면 표제어) */
  senseLabels: Map<string, string>;
  /** 오류 제안용 지연 색인(처음 오류가 날 때 만든다, 결정론적) */
  lazy: {
    byLen?: Map<number, string[]>;
    byCho?: Map<string, string[]>;
    jamoBuckets?: Map<number, Array<{ key: string; jamo: string[]; mover: string | null }>>;
  };
}

const P_CONJ = 0;
const P_BARE = 1;
const P_COPULA = 2;
const P_PARTICLE = 3;
const P_EXTRA = 4;

interface Suffix {
  s: string;
  note: string;
}

function pick(p: ParticleDef, fc: FinalClass): string {
  if (fc === 'vowel') return p.vowel;
  if (fc === 'rieul' && p.rieul) return p.rieul;
  return p.cons;
}

/** 조사 사슬 생성기(앞말 끝소리 분류·범위별 캐시) */
class SuffixTables {
  private chainCache = new Map<string, Suffix[]>();
  private byId = new Map<string, ParticleDef>();
  constructor(private rules: RulesDef) {
    for (const p of rules.particles) this.byId.set(p.id, p);
  }

  chains(fc: FinalClass, level: 'all' | 'limited'): Suffix[] {
    const key = `${fc}|${level}`;
    const hit = this.chainCache.get(key);
    if (hit) return hit;
    const out: Suffix[] = [];
    const seen = new Set<string>();
    const push = (s: string): void => {
      if (seen.has(s)) return;
      seen.add(s);
      out.push({ s, note: `조사 -${s}` });
    };
    const ok = (p: ParticleDef): boolean => level === 'all' || !!p.limited;
    const walk = (prefix: string, prevFc: FinalClass, p: ParticleDef, depth: number, prev: ParticleDef | null): void => {
      const form = pick(p, prevFc);
      const s = prefix + form;
      push(s);
      // 한테는→한텐, 에게는→에겐, 에는→엔 (조사 뒤에서만)
      if (prev && prev.contractNeun && p.id === 'eun' && prevFc === 'vowel' && prefix.length > 0) {
        push(replaceLast(prefix, addJong(lastChar(prefix), 'ㄴ')));
      }
      // 앞말 바로 뒤 조사 + 서술격 조사(어디쯤이야, 너만이야, 여기까지야)
      if (p.copula && depth === 1) {
        const sfc = finalClass(s);
        for (const c of this.rules.particleCopula) push(s + (sfc === 'vowel' ? c.vowel : c.cons));
      }
      if (depth >= this.rules.maxParticleChain) return;
      for (const nid of p.next ?? []) {
        const n = this.byId.get(nid);
        if (!n) throw new Error(`조사 사슬에 없는 조사 id: ${nid}`);
        if (!ok(n)) continue;
        walk(s, finalClass(s), n, depth + 1, p);
      }
    };
    for (const p of this.rules.particles) {
      if (!ok(p)) continue;
      walk('', fc, p, 1, null);
    }
    this.chainCache.set(key, out);
    return out;
  }

  copula(fc: FinalClass): Suffix[] {
    return this.rules.copula.map((c) => ({ s: fc === 'vowel' ? c.vowel : c.cons, note: c.note }));
  }

  /** 체언 뒤 꼬리 전체(조사 사슬 + 계사) */
  nominal(host: string, particles: 'all' | 'limited' | 'none', copula: boolean): Array<Suffix & { copula: boolean }> {
    const fc = finalClass(host);
    const out: Array<Suffix & { copula: boolean }> = [];
    if (particles !== 'none') for (const c of this.chains(fc, particles)) out.push({ ...c, copula: false });
    if (copula) for (const c of this.copula(fc)) out.push({ ...c, copula: true });
    return out;
  }
}

export class DictCompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DictCompileError';
  }
}

function defaultParticles(lx: MovingLexemeDef): 'all' | 'limited' | 'none' {
  if (lx.particles) return lx.particles;
  if (lx.pos === 'noun') return 'all';
  if (lx.pos === 'verb' && lx.hada === 'verb') return 'all';
  return 'none';
}

function defaultCopula(lx: MovingLexemeDef): boolean {
  if (lx.copula !== undefined) return lx.copula;
  if (lx.pos === 'noun') return true;
  if (lx.pos === 'verb' && lx.hada === 'verb') return true;
  return false;
}

function freeHead(fx: FreeLexemeDef): string {
  if (fx.stem) return `${fx.stem}다`;
  return fx.forms?.[0] ?? fx.id;
}

/**
 * R6 명시 목록(대명사, particles 'none')의 형태가 조사(축약 포함)로 끝나는가.
 * 첫 형태(나·너·저)와 받침 없는 한 음절 관형 축약(내·네·제)만 조사 없는 형태로 보고, 나머지(나도·내가·난·날·나야 …)는 조사로 끝난다.
 */
function pronounFormCloses(fx: FreeLexemeDef, f: string): boolean {
  if (fx.cat !== 'pronoun' || (fx.particles ?? 'none') !== 'none' || !fx.forms) return false;
  if (f === fx.forms[0]) return false;
  if (f.length === 1 && jongOf(f) === '') return false;
  return true;
}

export function compileEngine(def: DictDef): Engine {
  const rules = getRules(def.rulesVersion);
  const T = new SuffixTables(rules);
  const index = new Map<string, Cand[]>();
  let seq = 0;
  const adn = new Set(rules.adnominalEndings);

  const addCand = (key: string, c: Omit<Cand, 'seq'>): void => {
    if (!isAllSyllables(key)) throw new DictCompileError(`표면형은 완성형 한글이어야 함: '${key}'`);
    const total = c.parts.reduce((a, p) => a + p.len, 0);
    if (total !== key.length) throw new DictCompileError(`부분 길이 불일치: '${key}'`);
    let list = index.get(key);
    if (!list) {
      list = [];
      index.set(key, list);
    }
    list.push({ ...c, seq: seq++ });
  };

  const tailOf = (tail: TailTag | undefined, endingId: string): TailKey | null => tail ?? (adn.has(endingId) ? 'ADN' : null);

  // ---------------------------------------------------------------- 이동 어휘
  const movingIds = def.moving.map((m) => m.id);
  const idSet = new Set<string>();
  for (const id of movingIds) {
    if (idSet.has(id)) throw new DictCompileError(`이동 표제어 id 중복: ${id}`);
    idSet.add(id);
  }
  const movingSorted = [...def.moving].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const lx of movingSorted) {
    if (!lx.examples || lx.examples.length === 0) throw new DictCompileError(`예문이 없음: ${lx.id}`);
    if (!lx.forms && !lx.stem && !lx.extra) throw new DictCompileError(`forms·stem·extra 가 모두 없음: ${lx.id}`);
    const exclude = new Set(lx.exclude ?? []);
    const usedExclude = new Set<string>();
    const add = (key: string, parts: PartSpec[], tail: TailKey | null, prio: number, closes = false, endingId?: string): void => {
      if (exclude.has(key)) {
        usedExclude.add(key);
        return;
      }
      const c: Omit<Cand, 'seq'> = { move: true, lexemeId: lx.id, parts, tail, gate: null, gateKind: null, prio, closes };
      if (endingId !== undefined) c.endingId = endingId;
      addCand(key, c);
    };
    if (lx.forms) {
      const particles = defaultParticles(lx);
      const copula = defaultCopula(lx);
      for (const f of lx.forms) {
        add(f, [{ len: f.length, lex: true }], null, P_BARE);
        for (const sfx of T.nominal(f, particles, copula)) {
          add(
            f + sfx.s,
            [{ len: f.length, lex: true }, { len: sfx.s.length, lex: false, freeCat: 'particle', note: sfx.note }],
            null,
            sfx.copula ? P_COPULA : P_PARTICLE,
            true,
          );
        }
        if (lx.hada) {
          for (const h of hadaTable(lx.hada === 'verb' ? 'v' : 'a', rules)) {
            add(
              f + h.surface,
              [{ len: f.length, lex: true }, { len: h.surface.length, lex: false, freeCat: 'functional', note: `하다 + ${h.note}` }],
              tailOf(h.tail, h.endingId),
              P_CONJ,
              false,
              h.endingId,
            );
          }
          if (lx.eoHada && lx.hada === 'adj') {
            for (const h of hadaTable('v', rules)) {
              const rest = '해' + h.surface;
              add(
                f + rest,
                [{ len: f.length, lex: true }, { len: rest.length, lex: false, freeCat: 'functional', note: `-어하다 + ${h.note}` }],
                tailOf(h.tail, h.endingId),
                P_CONJ,
                false,
                h.endingId,
              );
            }
          }
        }
      }
    }
    if (lx.stem) {
      if (lx.pos !== 'verb' && lx.pos !== 'adj') throw new DictCompileError(`stem 은 동사·형용사만: ${lx.id}`);
      const pos: StemPos = lx.pos === 'adj' ? 'a' : 'v';
      for (const cf of conjugate(lx.stem, lx.irregular, pos, rules)) {
        add(cf.surface, [{ len: cf.surface.length, lex: true, note: cf.note }], tailOf(cf.tail, cf.endingId), P_CONJ, false, cf.endingId);
      }
      if (lx.eoHada) {
        const eo = eoForm(lx.stem, lx.irregular);
        for (const h of hadaTable('v', rules)) {
          add(
            eo + h.surface,
            [{ len: eo.length, lex: true }, { len: h.surface.length, lex: false, freeCat: 'functional', note: `-어하다 + ${h.note}` }],
            tailOf(h.tail, h.endingId),
            P_CONJ,
            false,
            h.endingId,
          );
        }
      }
    }
    for (const x of lx.extra ?? []) add(x, [{ len: x.length, lex: true, note: '등록 표면형' }], null, P_EXTRA, false, lx.stem ? 'extra' : undefined);
    for (const x of exclude) {
      if (!usedExclude.has(x)) throw new DictCompileError(`${lx.id}.exclude 의 '${x}' 는 생성되지 않는 형태(낡은 예외)`);
    }
  }

  // ---------------------------------------------------------------- 무료 어휘
  const freeIds = new Set<string>();
  for (const fx of def.free) {
    if (freeIds.has(fx.id)) throw new DictCompileError(`무료 id 중복: ${fx.id}`);
    freeIds.add(fx.id);
    const head = freeHead(fx);
    const exclude = new Set(fx.exclude ?? []);
    const usedExclude = new Set<string>();
    let gate: TailKey[] | null = null;
    if (fx.auxOnly) {
      if (!fx.stem) throw new DictCompileError(`보조용언은 stem 이 필요: ${fx.id}`);
      const permitted = rules.auxPermits[fx.stem];
      if (!permitted) throw new DictCompileError(`규칙의 보조용언 허가 표에 없는 어간: ${fx.id}`);
      const after = fx.auxAfter ?? permitted;
      for (const t of after) {
        if (!permitted.includes(t)) throw new DictCompileError(`${fx.id}: 허가 표에 없는 꼬리 ${t}`);
      }
      gate = [...after];
    }
    const isNumHost = (f: string): boolean => rules.numberHosts.includes(f);
    const isAdnHost = (f: string): boolean => rules.adnominalHosts.includes(f);
    const add = (key: string, parts: PartSpec[], tail: TailKey | null, prio: number, closes = false, endingId?: string): void => {
      if (exclude.has(key)) {
        usedExclude.add(key);
        return;
      }
      const c: Omit<Cand, 'seq'> = {
        move: false,
        freeId: fx.id,
        freeCat: fx.cat,
        parts,
        tail,
        gate,
        gateKind: gate ? 'aux' : null,
        prio,
        closes,
      };
      if (endingId !== undefined) c.endingId = endingId;
      addCand(key, c);
    };
    const baseNote = (extra?: string): string => {
      const label = fx.auxOnly ? `보조용언 ${head}` : `${CAT_LABEL[fx.cat]} ${head}`;
      return extra ? `${label} · ${extra}` : label;
    };
    if (fx.forms) {
      const particles = fx.particles ?? 'none';
      const copula = fx.copula ?? false;
      for (const f of fx.forms) {
        const bareTail: TailKey | null = isNumHost(f) ? 'NUM' : isAdnHost(f) ? 'ADN' : null;
        add(f, [{ len: f.length, lex: true, freeCat: fx.cat, note: baseNote() }], bareTail, P_BARE, pronounFormCloses(fx, f));
        for (const sfx of T.nominal(f, particles, copula)) {
          add(
            f + sfx.s,
            [
              { len: f.length, lex: true, freeCat: fx.cat, note: baseNote() },
              { len: sfx.s.length, lex: false, freeCat: 'particle', note: sfx.note },
            ],
            null,
            sfx.copula ? P_COPULA : P_PARTICLE,
            true,
          );
        }
      }
    }
    if (fx.stem) {
      const pos: StemPos = fx.pos === 'adj' ? 'a' : 'v';
      for (const cf of conjugate(fx.stem, fx.irregular, pos, rules)) {
        add(
          cf.surface,
          [{ len: cf.surface.length, lex: true, freeCat: fx.cat, note: baseNote(cf.note) }],
          tailOf(cf.tail, cf.endingId),
          P_CONJ,
          false,
          cf.endingId,
        );
      }
    }
    // 활용하지 않는 무료어의 등록 표면형(이걸·여기서·뭘·누가·왜요·그래요 …)은 조사(축약 포함)로 끝난다
    for (const x of fx.extra ?? []) {
      // 활용하는 무료어의 등록 표면형(마·마요·놔·되어)은 용언 활용형으로 본다(어미 id 'extra')
      add(x, [{ len: x.length, lex: true, freeCat: fx.cat, note: baseNote() }], null, P_EXTRA, !fx.stem, fx.stem ? 'extra' : undefined);
    }
    for (const x of exclude) {
      if (!usedExclude.has(x)) throw new DictCompileError(`${fx.id}.exclude 의 '${x}' 는 생성되지 않는 형태(낡은 예외)`);
    }
  }

  // ---------------------------------------------------------------- 배역명(3.8)
  const roleNames = [def.roleNames.A, def.roleNames.B];
  const nameSurfaces: string[] = [];
  const addName = (key: string, hostLen: number, hostNote: string, rest: Suffix | null): void => {
    const parts: PartSpec[] = [{ len: hostLen, lex: true, freeCat: 'name', note: hostNote }];
    if (rest) parts.push({ len: rest.s.length, lex: false, freeCat: 'particle', note: rest.note });
    addCand(key, {
      move: false,
      freeId: `name:${key.slice(0, hostLen)}`,
      freeCat: 'name',
      parts,
      tail: null,
      gate: null,
      gateKind: null,
      prio: rest ? P_PARTICLE : P_BARE,
      closes: rest !== null,
    });
    nameSurfaces.push(key);
  };
  for (const n of roleNames) {
    if (!isAllSyllables(n)) throw new DictCompileError(`배역명은 한글이어야 함: ${n}`);
    const note = '배역명';
    addName(n, n.length, note, null);
    for (const sfx of T.nominal(n, 'all', true)) addName(n + sfx.s, n.length, note, sfx);
    const fc = finalClass(n);
    const voc = fc === 'vowel' ? rules.vocative.vowel : rules.vocative.cons;
    addName(n + voc, n.length, note, { s: voc, note: rules.vocative.note });
    if (fc !== 'vowel') {
      const host = n + rules.nameSuffix;
      const hnote = `배역명 + 접사 -${rules.nameSuffix}`;
      addName(host, host.length, hnote, null);
      for (const sfx of T.nominal(host, 'all', true)) addName(host + sfx.s, host.length, hnote, sfx);
    }
  }

  // ---------------------------------------------------------------- 단위(숫자·몇 뒤) / 의존 명사(관형형 뒤)
  for (const u of rules.numberUnits) {
    const mk = (key: string, rest: Suffix | null): void => {
      const parts: PartSpec[] = [{ len: u.length, lex: true, freeCat: 'number', note: `단위 ${u}` }];
      if (rest) parts.push({ len: rest.s.length, lex: false, freeCat: 'particle', note: rest.note });
      addCand(key, { move: false, freeId: `unit:${u}`, freeCat: 'number', parts, tail: null, gate: ['NUM'], gateKind: 'unit', prio: rest ? P_PARTICLE : P_BARE, closes: rest !== null });
    };
    mk(u, null);
    for (const sfx of T.nominal(u, 'all', true)) mk(u + sfx.s, sfx);
  }
  for (const b of rules.boundNouns) {
    const mk = (key: string, hostLen: number, rest: Suffix | null, closes: boolean): void => {
      const parts: PartSpec[] = [{ len: hostLen, lex: true, freeCat: 'ending', note: `의존 명사 ${b.base}` }];
      if (rest) parts.push({ len: rest.s.length, lex: false, freeCat: 'particle', note: rest.note });
      addCand(key, { move: false, freeId: `bound:${b.base}`, freeCat: 'ending', parts, tail: null, gate: ['ADN'], gateKind: 'bound', prio: rest ? P_PARTICLE : P_BARE, closes });
    };
    mk(b.base, b.base.length, null, false);
    for (const sfx of T.nominal(b.base, b.particles, b.copula)) mk(b.base + sfx.s, b.base.length, sfx, true);
    // 걸·건·건데·건지 = 거 + 조사·서술격 조사 축약
    for (const x of b.extra) mk(x, x.length, null, true);
  }

  // ---------------------------------------------------------------- 같은 표제어 중복 읽기 정리
  for (const [key, list] of index) {
    list.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
    const seen = new Set<string>();
    const kept: Cand[] = [];
    for (const c of list) {
      const k = `${c.move ? 'M' : 'F'}|${c.move ? c.lexemeId : c.freeId}|${c.gateKind ?? ''}`;
      if (seen.has(k)) {
        // 꼬리가 없는 앞 읽기에 뒤 읽기의 꼬리를 보탠다(알게: ㄹ게 / -게)
        const first = kept.find((x) => `${x.move ? 'M' : 'F'}|${x.move ? x.lexemeId : x.freeId}|${x.gateKind ?? ''}` === k);
        if (first && first.tail === null && c.tail !== null) first.tail = c.tail;
        continue;
      }
      seen.add(k);
      kept.push(c);
    }
    index.set(key, kept);
  }

  // ---------------------------------------------------------------- 명시한 예외(R5)
  for (const ex of rules.exceptions) {
    for (const d of ex.drop) {
      const list = index.get(ex.surface);
      const isFree = d.startsWith('free:');
      const target = isFree ? d.slice(5) : d;
      const known = isFree ? freeIds.has(target) : idSet.has(target);
      if (!known) continue; // 이 사전에 없는 표제어: 해당 없음
      const before = list?.length ?? 0;
      const filtered = (list ?? []).filter((c) => !(isFree ? !c.move && c.freeId === target : c.move && c.lexemeId === target));
      if (filtered.length === before) {
        throw new DictCompileError(`예외 '${ex.surface}' 의 제거 대상 ${d} 가 생성되지 않음(낡은 예외)`);
      }
      if (filtered.length) index.set(ex.surface, filtered);
      else index.delete(ex.surface);
    }
  }

  // ---------------------------------------------------------------- 충돌 검사
  const senseLabels = new Map<string, string>();
  const byId = new Map(def.moving.map((m) => [m.id, m] as const));
  for (const m of def.moving) senseLabels.set(m.id, m.senseLabel ?? m.headword);
  const conflicts: string[] = [];
  for (const [key, list] of index) {
    const plain = list.filter((c) => c.gateKind === null);
    const movers = [...new Set(plain.filter((c) => c.move).map((c) => c.lexemeId as string))];
    const frees = [...new Set(plain.filter((c) => !c.move).map((c) => c.freeId as string))];
    if (movers.length && frees.length) conflicts.push(`무료/이동 충돌 '${key}': 이동 ${movers.join(',')} / 무료 ${frees.join(',')}`);
    if (movers.length > 1) {
      const unlabeled = movers.filter((id) => !byId.get(id)?.senseLabel);
      if (unlabeled.length) conflicts.push(`뜻 이름 없는 이동 동형 '${key}': ${movers.join(',')}`);
    }
  }
  if (conflicts.length) {
    throw new DictCompileError(`예외 표에 없는 동형 충돌 ${conflicts.length}건:\n${conflicts.join('\n')}`);
  }

  // ---------------------------------------------------------------- 관형어 호스트 검증(이동어 표면형이면 안 된다)
  for (const h of rules.adnominalHosts) {
    const list = index.get(h);
    if (list?.some((c) => c.move && c.gateKind === null)) throw new DictCompileError(`관형어 호스트 '${h}' 가 이동어 표면형임`);
  }

  // ---------------------------------------------------------------- 문맥 규칙(사전에 표제어가 있는 것만)
  const context: EngineContext = { timeNoun: null, nominalized: new Map() };
  const tn = rules.context?.timeNoun;
  if (tn && idSet.has(tn.lexemeId) && freeIds.has(tn.bareFreeId)) {
    context.timeNoun = {
      lexemeId: tn.lexemeId,
      bare: tn.bare,
      bareFreeId: tn.bareFreeId,
      note: tn.note,
      afterEndings: new Set(tn.afterEndings),
      afterUnits: new Set(tn.afterUnits),
      afterLexemes: new Set(tn.afterLexemes.filter((id) => idSet.has(id))),
    };
    for (const nb of rules.context?.nominalizedBeforeTime ?? []) {
      if (!idSet.has(nb.lexemeId) || !freeIds.has(nb.freeId)) continue;
      context.nominalized.set(nb.surface, { freeId: nb.freeId, lexemeId: nb.lexemeId, endingId: nb.endingId, note: nb.note });
    }
  }

  // ---------------------------------------------------------------- 숫자 꼬리
  const intSuffix = new Map<string, NumSuffix>();
  const timeSuffix = new Map<string, NumSuffix>();
  const addNum = (m: Map<string, NumSuffix>, key: string, v: NumSuffix): void => {
    if (!m.has(key)) m.set(key, v);
  };
  for (const fc of ['vowel', 'cons', 'rieul'] as const) {
    for (const c of T.chains(fc, 'all')) {
      addNum(intSuffix, c.s, { unitLen: 0, restNote: c.note });
      addNum(timeSuffix, c.s, { unitLen: 0, restNote: c.note });
    }
    for (const c of T.copula(fc)) {
      addNum(intSuffix, c.s, { unitLen: 0, restNote: c.note });
      addNum(timeSuffix, c.s, { unitLen: 0, restNote: c.note });
    }
  }
  for (const u of rules.numberUnits) {
    addNum(intSuffix, u, { unitLen: u.length });
    for (const sfx of T.nominal(u, 'all', true)) addNum(intSuffix, u + sfx.s, { unitLen: u.length, restNote: sfx.note });
  }
  // 단위가 조사보다 우선: 같은 꼬리 문자열이 단위로도 조사로도 읽히면(예: '시') 단위로 본다.
  for (const u of rules.numberUnits) intSuffix.set(u, { unitLen: u.length });

  // ---------------------------------------------------------------- 조사만 단독
  const particleOnly = new Set<string>();
  for (const fc of ['vowel', 'cons', 'rieul'] as const) {
    for (const c of T.chains(fc, 'all')) particleOnly.add(c.s);
    for (const c of T.copula(fc)) particleOnly.add(c.s);
  }

  let maxLen = 1;
  for (const k of index.keys()) if (k.length > maxLen) maxLen = k.length;

  return {
    rules,
    context,
    index,
    maxLen,
    intSuffix,
    timeSuffix,
    particleOnly,
    roleNames,
    nameSurfaces,
    senseLabels,
    lazy: {},
  };
}

export const CAT_LABEL: Record<FreeCategoryId, string> = {
  particle: '조사',
  ending: '어미',
  aux: '보조용언',
  pronoun: '대명사',
  demonstrative: '지시어',
  interrogative: '의문어',
  functional: '기능어',
  response: '응답',
  negation: '부정',
  conjunction: '접속',
  progress: '진행 표현',
  chip: '응답칩',
  number: '숫자',
  name: '배역명',
  punct: '문장부호',
};

export function compileDict(def: DictDef): CompiledDict {
  if (!def.version) throw new DictCompileError('사전 버전이 없음');
  const engine = compileEngine(def);
  const movingIds = def.moving.map((m) => m.id).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const moving = new Map<string, MovingLexemeDef>();
  for (const id of movingIds) moving.set(id, def.moving.find((m) => m.id === id) as MovingLexemeDef);
  return {
    version: def.version,
    rulesVersion: def.rulesVersion,
    def,
    movingIds,
    moving,
    engine,
  };
}
