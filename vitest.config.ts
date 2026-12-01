import { defineConfig } from 'vitest/config';
// 실행 기록 리포터: 실행마다 test-results/vitest/<UTC 시각>_<커밋>[-dirty]/에 summary.json·failures.json을 새로 남긴다
// (docs/acceptance/test-records.md). CLI에서 --reporter를 주면 이 목록을 대신하므로 그때는 함께 준다.
import ArchiveReporter from './scripts/vitest-archive-reporter.mjs';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'packages/**/*.test.ts', 'apps/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // 재시도로 실패를 가리지 않는다. 간헐 실패는 처음 실패 그대로 failures.json에 남긴다.
    retry: 0,
    // failures.json에 실패한 테스트의 줄·열을 남긴다
    includeTaskLocation: true,
    reporters: ['default', new ArchiveReporter()],
  },
});
