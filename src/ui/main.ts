/** 진입점 */
import './styles.css';
import { App } from './app';
import { installDebug } from './debug';

function boot(): void {
  const root = document.getElementById('app');
  if (!root) return;
  // iOS Safari: 더블탭 확대는 CSS touch-action: manipulation 으로 막는다(빠른 연속 탭은 그대로 클릭).
  // 핀치 확대는 접근성을 위해 막지 않는다. 무대 뒤 캔버스만 touch-action: none(드래그 전용).
  const app = new App(root);
  installDebug(app);
  app.goTitle({ focus: false });
}

boot();
