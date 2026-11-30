import type { ArtifactId, ChapterState, EvidenceItem } from './contract.ts';
import { ARTIFACTS } from './content/artifacts.ts';

/**
 * 현재 장에 존재하는 모든 증거(정적 형태·재질 + 동적 흔적 + 출토 맥락)를 모은다.
 * 정적 증거 ID 는 유물 정의의 안정 ID, 흔적·맥락 ID 는 인스턴스 ID 이다.
 * 되감기로 사라진 흔적은 여기 나오지 않으므로 인용할 수 없다.
 */
export function collectEvidence(chapter: ChapterState): EvidenceItem[] {
  const out: EvidenceItem[] = [];
  for (const id of Object.keys(chapter.artifacts) as ArtifactId[]) {
    const art = chapter.artifacts[id];
    if (!art) continue;
    const def = ARTIFACTS[id];
    for (const s of def.staticEvidence) {
      out.push({
        id: s.id,
        artifactId: id,
        partId: s.partId,
        kind: s.kind,
        key: s.key,
        label: s.label,
        chapterId: chapter.id,
      });
    }
    for (const t of art.traces) {
      out.push({
        id: t.id,
        artifactId: id,
        partId: t.partId,
        kind: 'trace',
        key: t.key,
        label: t.label,
        location: t.location,
        createdTick: t.createdTick,
        layerVersion: t.layerVersion,
        chapterId: t.chapterId,
      });
    }
    for (const c of art.contexts) {
      out.push({
        id: c.id,
        artifactId: id,
        partId: c.partId,
        kind: 'context',
        key: c.key,
        label: c.label,
        createdTick: c.createdTick,
        chapterId: c.chapterId,
      });
    }
  }
  return out;
}

/** 한 부위를 조사했을 때 드러나는 증거 */
export function evidenceOnPart(chapter: ChapterState, artifactId: ArtifactId, partId: string): EvidenceItem[] {
  return collectEvidence(chapter).filter((e) => e.artifactId === artifactId && e.partId === partId);
}
