import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['platform/*/src/**/*.test.ts', 'games/*/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
