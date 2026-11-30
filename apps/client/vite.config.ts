import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

/** 방 서버(apps/server) WebSocket 프록시: 개발·미리보기 모두 '/ws' → ws://localhost:8787 */
const wsProxy = {
  '/ws': { target: 'ws://localhost:8787', ws: true, changeOrigin: true },
};

export default defineConfig({
  plugins: [preact({ reactAliasesEnabled: false, prerender: { enabled: false } })],
  server: { port: 5173, strictPort: false, proxy: wsProxy },
  preview: { port: 4173, proxy: wsProxy },
  build: { outDir: 'dist', sourcemap: false, emptyOutDir: true, target: 'es2020' },
});
