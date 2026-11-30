import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const serverPort = Number(process.env.CAGE_PORT ?? 8787);

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  resolve: {
    alias: {
      '@cage/game': fileURLToPath(new URL('../../packages/game-cage/src/index.ts', import.meta.url)),
      '@cage/room-core': fileURLToPath(new URL('../../packages/room-core/src/index.ts', import.meta.url)),
      react: 'preact/compat',
      'react-dom': 'preact/compat',
    },
  },
  server: {
    port: Number(process.env.CAGE_CLIENT_PORT ?? 5173),
    host: true,
    proxy: { '/ws': { target: `ws://localhost:${serverPort}`, ws: true } },
  },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, target: 'es2020' },
});
