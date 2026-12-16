import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { INTEGRATION_WORKER_COUNT } from './tests/setup/integration-worker-count';

// Unit execution needs no database or local values (#203): modules that read
// the Zod server env at import get fixed placeholders, never a value file.
// Nothing listens at these addresses; a unit test that reaches one fails.
const UNIT_ENV = {
  DATABASE_URL:
    'postgresql://unit:unit@127.0.0.1:9/church_unit_has_no_database',
  BETTER_AUTH_SECRET: 'unit-test-placeholder-secret-0123456789',
  BETTER_AUTH_URL: 'http://127.0.0.1:9',
  CORS_ORIGIN: 'http://127.0.0.1:9',
  S3_ENDPOINT: 'http://127.0.0.1:9',
  S3_BUCKET: 'church-unit-has-no-storage',
  S3_ACCESS_KEY_ID: 'unit',
  S3_SECRET_ACCESS_KEY: 'unit',
  STORAGE_PUBLIC_URL: 'http://127.0.0.1:9/church-unit-has-no-storage',
  // The debug-only routes' controller tests exercise them.
  ENABLE_DEBUG_ENDPOINTS: 'true',
};

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@\/tests\//,
        replacement: `${resolve(import.meta.dirname, 'tests')}/`,
      },
      {
        find: /^@\/seeds\//,
        replacement: `${resolve(import.meta.dirname, 'seeds')}/`,
      },
      {
        find: /^@\//,
        replacement: `${resolve(import.meta.dirname, 'src')}/`,
      },
    ],
  },
  test: {
    // Own module cache per workspace: the shared root default is cleared
    // under parallel runs (#1672). Resolved from this package's root.
    fsModuleCachePath: 'node_modules/.vitest-cache',
    coverage: {
      provider: 'v8',
      include: [
        'src/domain/**/*.ts',
        'src/application/**/*.ts',
        'src/infrastructure/repositories/**/*.ts',
        'src/api/dtos/**/*.ts',
      ],
      exclude: [
        'src/domain/**/index.ts',
        'src/domain/**/types.ts',
        'src/domain/contracts/application/**',
        'src/domain/contracts/infrastructure/*.repository.ts',
        'src/domain/contracts/infrastructure/transaction-context.ts',
        'src/domain/contracts/infrastructure/unit-of-work.ts',
        'src/domain/contracts/infrastructure/notification-service.ts',
        'src/infrastructure/repositories/types.ts',
      ],
      thresholds: {
        'src/domain/**': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        'src/application/**': {
          statements: 95,
          branches: 90,
          functions: 95,
          lines: 95,
        },
        'src/infrastructure/repositories/**': {
          statements: 90,
          branches: 85,
          functions: 90,
          lines: 90,
        },
        'src/api/dtos/**': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
      },
    },
    globals: true,
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    // A short undo window, as in the e2e environment (#1440).
    env: { NODE_ENV: 'test', UNDO_WINDOW_SECONDS: '1' },
    // Load the compiled catalog with Node, not Vite's transform (spike #395).
    server: { deps: { external: [/packages\/i18n\/src\/paraglide\//] } },
    // Inherited by every project below.
    setupFiles: ['./tests/setup/clock.ts', './tests/setup/locale.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          env: UNIT_ENV,
          // No database, so files run in parallel; capped at 2 like apps/web (OOM kills uncapped).
          fileParallelism: true,
          maxWorkers: 2,
          include: [
            'tests/api/**/*.test.ts',
            'tests/application/db-active-church-resolver.test.ts',
            'tests/application/db-active-church-selection-manager.test.ts',
            'tests/application/db-authority-manager.test.ts',
            'tests/application/db-scheduling-authority.test.ts',
            'tests/application/church-notifications.test.ts',
            'tests/application/core-notification-kinds.drainer.test.ts',
            'tests/application/db-church-identity-snapshotter.test.ts',
            'tests/application/db-church-settings-manager.test.ts',
            'tests/application/db-cycle-manager.test.ts',
            'tests/application/db-event-template-manager.test.ts',
            'tests/application/db-ministry-invitation-manager.test.ts',
            'tests/application/db-redemption-manager.test.ts',
            'tests/application/db-volunteer-transfer-manager.test.ts',
            'tests/application/invitation-verification-code-manager.test.ts',
            'tests/application/notification-kind-registry.test.ts',
            'tests/application/db-ministry-role-manager.test.ts',
            'tests/application/db-sector-manager.test.ts',
            'tests/application/db-ministry-membership-manager.test.ts',
            // Three of the five phase-manager suites #701 moved from integration
            // (planning-phase3 and scheduling-phase4 now run in tests/behavior).
            'tests/application/db-volunteer-home-manager.test.ts',
            'tests/application/db-volunteer-manager.volunteer-availability.test.ts',
            'tests/application/db-assignment-manager.assign.test.ts',
            'tests/application/db-assignment-manager.live-changes.test.ts',
            'tests/contract/**/*.test.ts',
            'tests/domain/**/*.test.ts',
            'tests/dtos/**/*.test.ts',
            'tests/infrastructure/**/*.test.ts',
            'tests/main/**/*.test.ts',
            'tests/seeds/**/*.unit.test.ts',
            'tests/setup/**/*.test.ts',
            'tests/test-support/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          // One cloned database per worker (integration-database.global.ts); capped at 2 like unit (OOM kills uncapped).
          fileParallelism: true,
          maxWorkers: INTEGRATION_WORKER_COUNT,
          globalSetup: ['./tests/setup/integration-database.global.ts'],
          setupFiles: [
            './tests/setup/clock.ts',
            './tests/setup/locale.ts',
            './tests/setup/integration-database.ts',
          ],
          include: [
            'tests/application/db-church-programme-manager.integration.test.ts',
            'tests/application/db-cycle-manager.integration.test.ts',
            'tests/application/db-elapsed-cycle-resolver.integration.test.ts',
            'tests/application/db-planning-event-manager.integration.test.ts',
            'tests/application/db-public-event-manager.integration.test.ts',
            'tests/application/scheduling-ministry-membership-change.integration.test.ts',
            'tests/behavior/**/*.test.ts',
            'tests/http/**/*.test.ts',
            'tests/integration/**/*.test.ts',
            'tests/seeds/**/*.integration.test.ts',
            // These lists are explicit, not globs: a new tests/ directory runs
            // only once it is named here.
            'tests/tenancy/truncation-root.test.ts',
            'tests/tenancy/provision-church.test.ts',
            'tests/tenancy/init-system.test.ts',
            'tests/tenancy/ensure-platform-operator.test.ts',
            'tests/tenancy/operator.test.ts',
          ],
        },
      },
    ],
  },
});
