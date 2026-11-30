import { render } from 'preact';
import { App } from './app';
import { setClient } from './client';
import { FixtureClient } from './fixture-client';
import { LiveClient } from './net';
import './styles.css';

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const fixture = params.get('fixture');
  if (fixture) {
    // 개발용: 서버 없이 고정 뷰로 렌더 (픽스처 데이터는 이때만 내려받는 별도 묶음)
    const fx = await import('./fixtures/index');
    if (fx.isFixtureName(fixture)) {
      setClient(new FixtureClient(fixture, fx.buildFixture(fixture, Date.now())));
    } else {
      const c = new FixtureClient(fixture, { view: null });
      setClient(c);
      c.toast(`알 수 없는 픽스처 '${fixture}'. 사용 가능: ${fx.FIXTURE_NAMES.join(', ')}`, 'error');
    }
    document.documentElement.dataset.fixture = fixture;
  } else {
    const c = new LiveClient();
    setClient(c);
    // 저장된 자리가 있으면 바로 복귀를 시도한다 (실패하면 홈의 '이어서 하기'가 남는다)
    if (c.store.get().savedSession) void c.resumeSaved();
  }
  const root = document.getElementById('app');
  if (root) render(<App />, root);
}

void boot();
