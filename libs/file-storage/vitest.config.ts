import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${import.meta.dirname}/src/` }],
  },
  test: {
    // Own module cache per workspace: the shared root default is cleared
    // under parallel runs (#1672). Resolved from this package's root.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/**/*.test.ts'],
          exclude: ['tests/**/*.integration.test.ts'],
        },
      },
      {
        extends: true,
        // Runs against the worktree's RustFS bucket that `db:bootstrap` creates.
        test: {
          name: 'integration',
          include: ['tests/**/*.integration.test.ts'],
        },
      },
    ],
  },
});
