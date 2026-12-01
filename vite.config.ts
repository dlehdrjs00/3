import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'es2020', outDir: 'dist', sourcemap: false },
  // 11단계 K1: 진단 Worker(src/ui/diagWorker.ts — new Worker(new URL(…), { type: 'module' }))를 모듈 Worker 로 따로 묶는다
  worker: { format: 'es' },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 60000,
  },
});
