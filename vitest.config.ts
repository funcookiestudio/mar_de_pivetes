import { defineConfig } from 'vitest/config';
import { buildDefines } from './buildInfo.config';

export default defineConfig({
  define: buildDefines(),
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
  },
});
