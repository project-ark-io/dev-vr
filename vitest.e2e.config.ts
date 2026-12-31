import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['e2e/**/*.e2e.ts'],
    globalSetup: 'e2e/support/server.ts',
    // Each step has its own 5 second limit. Without graphics hardware, many steps add up.
    testTimeout: 60_000,
    hookTimeout: 30_000,
    // A page reload can take more than the usual second on a slow computer.
    expect: { poll: { timeout: 5000 } },
  },
});
