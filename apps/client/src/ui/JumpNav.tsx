/**
 * 화면 안 빠른 이동 — 좁은 화면(휴대폰 세로·가로)에서 긴 한 열 화면의 중요한 조작으로 한 번에 내려간다. [담당: ux-tutorial]
 * 링크를 누르면 그 패널로 스크롤하고 초점도 옮겨, 키보드로 이어서 Tab 하면 그 패널 안의 첫 조작으로 간다.
 * 주소(해시)는 바꾸지 않는다(뒤로 가기 기록을 쌓지 않음).
 */
export interface JumpItem {
  /** 대상 요소 id */
  target: string;
  label: string;
  sym: string;
}

function jump(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

export function JumpNav(props: { items: JumpItem[]; label?: string; testid?: string }) {
  const items = props.items;
  if (!items.length) return null;
  return (
    <nav class="jump-nav" aria-label={props.label ?? '화면 안 빠른 이동'} data-testid={props.testid}>
      <span class="jump-k" aria-hidden="true">
        바로 가기
      </span>
      <ul>
        {items.map((it) => (
          <li key={it.target}>
            <a
              class="jump-link"
              href={`#${it.target}`}
              onClick={(e) => {
                e.preventDefault();
                jump(it.target);
              }}
            >
              <span class="jump-sym" aria-hidden="true">
                {it.sym}
              </span>
              {it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
