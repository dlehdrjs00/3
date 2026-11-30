import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@cage/room-core': fileURLToPath(new URL('./packages/room-core/src/index.ts', import.meta.url)),
      '@cage/game': fileURLToPath(new URL('./packages/game-cage/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
  },
});
