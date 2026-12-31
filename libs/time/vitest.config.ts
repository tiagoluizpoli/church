import { defineConfig } from 'vitest/config';

// `test:unit` pins TZ to a non-UTC zone (Pacific/Auckland: far from UTC, with
// DST) so a seam that leans on the process clock fails here, not in production.
export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${import.meta.dirname}/src/` }],
  },
  test: {
    // Own module cache per workspace: the shared root default is cleared
    // under parallel runs (#1672). Resolved from this package's root.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
  },
});
