import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'client',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: 'client/index.html', garage: 'client/garage.html' } },
  },
  server: {
    host: '127.0.0.1',
    port: 5180,
    proxy: { '/ws': { target: `ws://127.0.0.1:${process.env.PORT ?? 8795}`, ws: true }, '/rooms': `http://127.0.0.1:${process.env.PORT ?? 8795}` },
  },
  test: { root: '.', include: ['test/**/*.test.ts'] },
});
