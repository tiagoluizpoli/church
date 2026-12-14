import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/tests\//, replacement: `${import.meta.dirname}/tests/` },
      { find: /^@\//, replacement: `${import.meta.dirname}/src/` },
    ],
  },
  test: {
    environment: 'node',
    // Runs the Typst binary `bun run typst:install` puts in `.tools/bin`.
    include: ['tests/**/*.integration.test.ts'],
  },
});
