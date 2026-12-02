/**
 * 미디어 쿼리 구독 — 좁은 화면과 넓은 화면에서 DOM 순서 자체를 바꿔(초점 순서 = 보이는 순서) 배치하려고 쓴다.
 *
 * [8차 d7anchor — R8-D7-NODRAG-ASYMMETRIC-CHROMIUM-SHIFT] 한 번의 창 크기 변화 = 한 번의 배치 렌더.
 * 휴대폰 회전(412×839 → 863×360)은 넓은(≥768px)·낮은(높이 ≤480px) 쿼리를 함께 바꾸고, 브라우저는 change 사건을 쿼리마다
 * 차례로 낸다. 사건마다 그 쿼리만 갱신하면 사건 사이(마이크로태스크)에 렌더가 따로 돌아 '넓지만 아직 낮지 않은' 중간 배치가
 * DOM 에 잠깐 생긴다. 그 중간 렌더에서 keepFocus 가 다시 만든 이동 버튼에 초점을 되살리며 focus() 를 부르면 Chromium 은 그
 * 자리에서 레이아웃을 강제로 계산하고(초점이 없으면 이 강제 계산이 없다), 스크롤 앵커링이 중간 배치를 기준으로 문서를 옮겼다 —
 * 초점이 있을 때만 읽던 자리가 그 버튼 쪽으로 이동(탐침 Chromium 158: 초점 2212→986→1290, 초점 없음 2212→1370→2212).
 * 초점 요소에 overflow-anchor: none 을 주는 규칙(:focus, 이동 버튼, :focus-within)으로는 바뀌지 않았다 — 앵커가 초점 요소가 아니라
 * 중간 배치의 강제 레이아웃이 원인이다. 그래서 어느 쿼리가 바뀌든 지금 구독 중인 쿼리를 모두 다시 읽어 같은 차례에 갱신한다
 * (matches 는 읽는 때 다시 평가되므로 첫 사건 때 이미 모두 새 값이다). 같은 값이면 Preact 가 다시 그리지 않는다.
 * 문서 전체 스크롤 앵커링(html·body overflow-anchor)은 건드리지 않는다.
 */
import { useEffect, useState } from 'preact/hooks';

export const WIDE_QUERY = '(min-width: 768px)';

/** 쿼리 하나가 바뀌면 구독 중인 읽기 함수를 모두 부른다(같은 차례 — 한 렌더로 묶인다) */
export class MediaHub {
  private readonly readers = new Set<() => void>();
  /** 읽기 함수를 등록하고 해지 함수를 돌려준다 */
  add(read: () => void): () => void {
    this.readers.add(read);
    return () => {
      this.readers.delete(read);
    };
  }
  /** 어느 쿼리든 change 사건이 오면: 등록된 쿼리를 모두 지금 값으로 다시 읽는다 */
  readonly refreshAll = (): void => {
    for (const read of [...this.readers]) read();
  };
  get size(): number {
    return this.readers.size;
  }
}

const hub = new MediaHub();

export function useMedia(query: string, fallback = false): boolean {
  const get = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback);
  const [match, setMatch] = useState<boolean>(get);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    const off = hub.add(on);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', hub.refreshAll);
      return () => {
        off();
        mq.removeEventListener('change', hub.refreshAll);
      };
    }
    mq.addListener(hub.refreshAll);
    return () => {
      off();
      mq.removeListener(hub.refreshAll);
    };
  }, [query]);
  return match;
}
