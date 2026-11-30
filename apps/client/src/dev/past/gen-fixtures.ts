/**
 * 과거 화면 정적 픽스처 생성기 (노드 전용). [담당: 과거·로비 UI 작업자]
 * 실행: npx tsx apps/client/src/dev/past/gen-fixtures.ts
 * 실제 엔진으로 시나리오를 돌려 PastView 를 fixtures.gen.ts 에 고정한다.
 * (하네스의 기본 모드는 이 정적 파일만 읽으므로 엔진이 작업 중이어도 화면을 볼 수 있다)
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildScenarios, pastViewOf } from './scenario.ts';

const scenarios = buildScenarios();
const entries = Object.entries(scenarios).map(([key, { title, state }], i) => {
  const view = pastViewOf(state, 10 + i);
  return `  ${JSON.stringify(key)}: { title: ${JSON.stringify(title)}, view: ${JSON.stringify(view)} },`;
});

const src = `/* 자동 생성 파일 — gen-fixtures.ts 로 다시 만든다. 직접 고치지 말 것. */
import type { PastView } from '@cage/game';

export const FIXTURES: Record<string, { title: string; view: PastView }> = {
${entries.join('\n')}
};
`;

const out = fileURLToPath(new URL('./fixtures.gen.ts', import.meta.url));
writeFileSync(out, src);
console.log(`픽스처 ${entries.length}개 → ${out}`);
