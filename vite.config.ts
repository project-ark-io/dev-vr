import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The real size limit is in e2e/build.e2e.ts.
  build: { target: 'es2023', outDir: 'dist', chunkSizeWarningLimit: 800 },
  test: { include: ['test/**/*.test.ts'] },
});
