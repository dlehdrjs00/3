/**
 * 진입점: 해시 라우팅(#/ 홈, #/join/CODE, #/room/ROOMID, #/practice)과 화면 크기(키보드) 대응.
 * 앱 시작: 6단계 새 판 요청 표시('wm:rematchAsk:*')를 지우고, 주인 없는 보류 요청 기록을 확인한다(좌석 복구 계약 v2 R6).
 * 홈·입장 화면은 스스로 확인하므로, 그 밖의 화면(방·연습)으로 시작할 때만 잠시 뒤 한 번 확인한다(되찾은 좌석은 저장만, 자동 이동 없음).
 */
import { closeAllDialogs } from './dialogs.ts';
import { h, replaceChildren } from './dom.ts';
import { mountHome } from './home.ts';
import { listRecords } from './pending.ts';
import { mountPractice } from './practice.ts';
import { mountJoin, mountRoom } from './room.ts';
import { sweepRecords } from './seatreq.ts';
import { clearLegacyRematchAsk } from './storage.ts';
import { appBar } from './ui.ts';

/** 앱 시작 뒤 보류 기록을 확인하기까지(첫 화면의 좌석 복귀가 먼저 연결을 쓰게) */
const STARTUP_SWEEP_DELAY_MS = 2_000;

const app = document.getElementById('app') as HTMLElement;
let unmount: (() => void) | null = null;

function notFound(root: HTMLElement): () => void {
  replaceChildren(
    root,
    h(
      'div',
      { class: 'page' },
      appBar(),
      h('main', { id: 'main', tabindex: '-1', class: 'page-main' }, h('section', { class: 'card notice-card' }, h('h1', null, '없는 주소예요'), h('p', null, '처음 화면에서 다시 시작해 주세요.'), h('a', { class: 'btn primary', href: '#/' }, '처음 화면으로'))),
    ),
  );
  return () => undefined;
}

function route(): void {
  const hash = location.hash || '#/';
  // 앞 화면에서 열린 대화상자·서랍이 다음 화면 위에 남지 않게(C3)
  closeAllDialogs();
  unmount?.();
  unmount = null;
  document.title = '말의 질량 보존 메신저';
  app.className = 'app';
  let m: RegExpExecArray | null;
  try {
    if (hash === '#/' || hash === '#' || hash === '') {
      unmount = mountHome(app);
    } else if ((m = /^#\/join\/([A-Za-z0-9-]{1,16})$/.exec(hash))) {
      unmount = mountJoin(app, m[1]);
    } else if ((m = /^#\/room\/([A-Za-z0-9_-]{8,128})$/.exec(hash))) {
      app.classList.add('in-room');
      unmount = mountRoom(app, m[1]);
    } else if (hash === '#/practice') {
      app.classList.add('in-room');
      unmount = mountPractice(app);
    } else {
      unmount = notFound(app);
    }
  } catch (e) {
    console.error('[화면] 그리기 오류', e);
    replaceChildren(app, h('p', { class: 'boot' }, '화면을 그리지 못했어요. 새로 고침해 주세요.'));
  }
  app.removeAttribute('aria-busy');
  window.scrollTo(0, 0);
}

/** 휴대폰 화면 키보드: visualViewport 높이를 CSS 변수로. 키보드가 올라오면 'kbd' 표시 */
function watchViewport(): void {
  const vv = window.visualViewport;
  const set = (): void => {
    const height = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty('--vvh', `${Math.round(height)}px`);
    // 레이아웃이 키보드만큼 줄어드는 브라우저(interactive-widget=resizes-content)도 있으므로 화면 높이와도 비교한다
    // 작성기 입력칸만 본다(주머니 검색칸에 쓸 때 주머니를 숨기면 안 된다)
    const typing = document.activeElement instanceof HTMLTextAreaElement;
    const kbd = vv ? window.innerHeight - vv.height > 120 || (typing && vv.height < window.screen.height * 0.75) : false;
    document.documentElement.classList.toggle('kbd', kbd);
    if (vv && vv.offsetTop > 0 && document.documentElement.classList.contains('kbd')) window.scrollTo(0, 0);
  };
  set();
  vv?.addEventListener('resize', set);
  vv?.addEventListener('scroll', set);
  window.addEventListener('resize', set);
  document.addEventListener('focusin', set);
  document.addEventListener('focusout', () => window.setTimeout(set, 50));
}

clearLegacyRematchAsk();
window.addEventListener('hashchange', route);
watchViewport();
route();
{
  const start = location.hash || '#/';
  const selfSweeping = start === '#/' || start === '#' || start.startsWith('#/join/');
  if (!selfSweeping && listRecords().length > 0) {
    window.setTimeout(() => void sweepRecords().catch(() => undefined), STARTUP_SWEEP_DELAY_MS);
  }
}
