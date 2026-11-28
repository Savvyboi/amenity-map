import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'pages' ? false : 'public',
  optimizeDeps: { entries: ['index.html'] },
  server: { watch: { ignored: ['**/integrations/**', '**/artifacts/**'] } },
  build: { outDir: 'dist/preview' },
}));
