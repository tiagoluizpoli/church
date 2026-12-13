import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${import.meta.dirname}/src/` }],
  },
  test: {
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
