import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/tests\//, replacement: `${import.meta.dirname}/tests/` },
      { find: /^@\//, replacement: `${import.meta.dirname}/src/` },
    ],
  },
  test: {
    // Own module cache per workspace: the shared root default is cleared
    // under parallel runs (#1672). Resolved from this package's root.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    environment: 'node',
    // Runs the Typst binary `bun run typst:install` puts in `.tools/bin`.
    include: ['tests/**/*.integration.test.ts'],
  },
});
