import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist/widget',
    lib: { entry: { 'amenity-map': 'src/index.ts', 'map-platform': 'src/platform/index.ts' }, formats: ['es'], fileName: (_format, name) => `${name}.js`, cssFileName: 'amenity-map' },
    rollupOptions: { external: ['maplibre-gl', 'zod'] },
  },
});
