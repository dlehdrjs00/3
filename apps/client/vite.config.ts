/**
 * 클라이언트 빌드·개발 서버 설정.
 * - 루트 package.json 스크립트가 저장소 루트에서 `--config apps/client/vite.config.ts`로 부른다.
 * - 분석기·사전·원장 코드를 packages/ 에서 상대 경로로 가져오므로 fs.allow 를 저장소 루트로 연다.
 * - 개발 중 '/ws' 는 서버(8787)로 프록시한다. 배포(npm start)에서는 서버가 dist 를 직접 제공한다.
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const clientRoot = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(clientRoot, '../..');

export default defineConfig({
  root: clientRoot,
  base: '/',
  publicDir: false,
  build: {
    outDir: resolve(clientRoot, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: true,
    fs: { allow: [repoRoot] },
    proxy: {
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
  preview: {
    host: true,
  },
});
