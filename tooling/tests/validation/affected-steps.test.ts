import { describe, expect, it } from 'bun:test';
import { buildValidationSteps } from '../../validation/affected';
import { makePlan } from './plan';

// Existing file, so the deleted-file filter keeps it.
const LINT_PATH = 'package.json';

const TEST_PLACEMENT_STEP = {
  args: ['run', 'validate:test-placement'],
  command: 'bun',
  label: 'test-placement',
};

const I18N_PARITY_STEP = {
  args: ['run', 'validate:i18n-parity'],
  command: 'bun',
  label: 'i18n-parity',
};

const NAMED_PARAMETERS_STEP = {
  args: ['run', 'validate:named-parameters'],
  command: 'bun',
  label: 'named-parameters',
};

const SERVER_TYPES_STEP = {
  args: ['run', 'validate:server-types'],
  command: 'bun',
  label: 'server-types',
};

const WEB_TYPES_STEP = {
  args: ['run', 'validate:web-types'],
  command: 'bun',
  label: 'web-types',
};

const JOURNEY_MAP_STEP = {
  args: ['run', 'validate:journey-map'],
  command: 'bun',
  label: 'journey-map',
};

const PRESENTATION_TEXT_STEP = {
  args: ['run', 'validate:presentation-text'],
  command: 'bun',
  label: 'presentation-text',
};

const DATE_TIME_SEAM_STEP = {
  args: ['run', 'validate:date-time-seam'],
  command: 'bun',
  label: 'date-time-seam',
};

const BUN_VERSION_STEP = {
  args: ['run', 'validate:bun-version'],
  command: 'bun',
  label: 'bun-version',
};

const CONSTITUTION_VERSION_STEP = {
  args: ['run', 'validate:constitution-version'],
  command: 'bun',
  label: 'constitution-version',
};

const LIST_ORDER_STEP = {
  args: ['run', 'validate:list-order'],
  command: 'bun',
  label: 'list-order',
};

const ENGLISH_IDENTIFIERS_STEP = {
  args: ['run', 'validate:english-identifiers'],
  command: 'bun',
  label: 'english-identifiers',
};

const MIGRATION_ROLLBACK_STEP = {
  args: ['run', 'validate:migration-rollback'],
  command: 'bun',
  label: 'migration-rollback',
};

const NO_MIGRATION_STEP = {
  args: ['run', 'validate:no-migration'],
  command: 'bun',
  label: 'no-migration',
};

const BOUNDARIES_STEP = {
  args: ['run', 'validate:boundaries'],
  command: 'bun',
  label: 'boundaries',
};

const ACCESS_READS_STEP = {
  args: ['run', 'validate:access-reads'],
  command: 'bun',
  label: 'access-reads',
};

const MODULE_WRITES_STEP = {
  args: ['run', 'validate:module-writes'],
  command: 'bun',
  label: 'module-writes',
};

const TOOLING_TYPECHECK_STEP = {
  args: ['run', 'typecheck:tooling'],
  command: 'bun',
  label: 'typecheck:tooling',
};

describe('buildValidationSteps', () => {
  it('skips the test-placement guard for an E2E-only run', () => {
    const { checkLane } = buildValidationSteps({
      onlyE2e: true,
      plan: makePlan({}),
      skipE2e: false,
    });

    expect(checkLane).not.toContainEqual(TEST_PLACEMENT_STEP);
  });

  it('plans only the guards for an empty plan', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({}),
      skipE2e: false,
    });

    expect(steps.checkLane).toEqual([
      TEST_PLACEMENT_STEP,
      I18N_PARITY_STEP,
      NAMED_PARAMETERS_STEP,
      SERVER_TYPES_STEP,
      WEB_TYPES_STEP,
      JOURNEY_MAP_STEP,
      PRESENTATION_TEXT_STEP,
      DATE_TIME_SEAM_STEP,
      BUN_VERSION_STEP,
      CONSTITUTION_VERSION_STEP,
      LIST_ORDER_STEP,
      ENGLISH_IDENTIFIERS_STEP,
      MIGRATION_ROLLBACK_STEP,
      NO_MIGRATION_STEP,
      BOUNDARIES_STEP,
      ACCESS_READS_STEP,
      MODULE_WRITES_STEP,
    ]);
    expect(steps.checkedLabels).toContain('test-placement');
    expect(steps.checkedLabels).toContain('i18n-parity');
    expect(steps.checkedLabels).toContain('named-parameters');
    expect(steps.checkedLabels).toContain('server-types');
    expect(steps.checkedLabels).toContain('web-types');
    expect(steps.checkedLabels).toContain('journey-map');
    expect(steps.checkedLabels).toContain('presentation-text');
    expect(steps.checkedLabels).toContain('date-time-seam');
    expect(steps.checkedLabels).toContain('bun-version');
    expect(steps.checkedLabels).toContain('constitution-version');
    expect(steps.checkedLabels).toContain('list-order');
    expect(steps.checkedLabels).toContain('english-identifiers');
    expect(steps.checkedLabels).toContain('migration-rollback');
    expect(steps.checkedLabels).toContain('no-migration');
    expect(steps.integrationLane).toEqual([]);
    expect(steps.unitLane).toEqual([]);
    expect(steps.e2eSteps).toEqual([]);
  });

  it('typechecks the tooling after the guards when a tooling file changed', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        toolingTestPaths: ['tooling/validation/list-order-guard.ts'],
      }),
      skipE2e: false,
    });

    expect(steps.checkLane.at(-1)).toEqual(TOOLING_TYPECHECK_STEP);
    expect(steps.checkedLabels).toContain('typecheck:tooling');
  });

  it('does not typecheck the tooling when no tooling file changed', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ workspaceNames: ['@lunalabs/building-blocks'] }),
      skipE2e: false,
    });

    expect(steps.checkLane).not.toContainEqual(TOOLING_TYPECHECK_STEP);
    expect(steps.checkedLabels).not.toContain('typecheck:tooling');
  });

  it('runs the journey-map guard for a Playwright-test-only change', () => {
    const { checkLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        e2eSpecPaths: ['tests/identity/new-journey.spec.ts'],
        lintPaths: ['apps/web/tests/identity/new-journey.spec.ts'],
      }),
      skipE2e: false,
    });

    expect(checkLane).toContainEqual(JOURNEY_MAP_STEP);
  });

  // Existing files under long spellings: together too long for one command line.
  const manyPaths = Array.from(
    { length: 3000 },
    (_, index) => `./${'./'.repeat(index % 50)}${LINT_PATH}`,
  );

  it('lints the whole project when the paths do not fit a command line', () => {
    const { checkLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ lintPaths: manyPaths }),
      skipE2e: false,
    });

    expect(checkLane.find(({ label }) => label === 'lint')?.args).toEqual([
      'run',
      'lint:files',
      '--',
      '.',
    ]);
  });

  it('runs a whole suite when its test files do not fit a command line', () => {
    const { integrationLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        testLayers: ['test:integration'],
        testTargets: manyPaths.map((testPath) => ({
          testLayer: 'test:integration' as const,
          testPath,
          workspaceName: '@church/server',
        })),
        workspaceNames: ['@church/server'],
      }),
      skipE2e: false,
    });

    expect(integrationLane.map(({ args }) => args.slice(-2))).toEqual([
      ['--only', '--'],
    ]);
  });

  it('plans lint and typecheck in the first lane', () => {
    const { checkLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        lintPaths: [LINT_PATH, 'does/not/exist.ts'],
        workspaceNames: ['@church/web', '@lunalabs/building-blocks'],
      }),
      skipE2e: false,
    });

    expect(checkLane).toEqual([
      {
        args: ['run', 'lint:files', '--', LINT_PATH],
        command: 'bun',
        label: 'lint',
      },
      TEST_PLACEMENT_STEP,
      I18N_PARITY_STEP,
      NAMED_PARAMETERS_STEP,
      SERVER_TYPES_STEP,
      WEB_TYPES_STEP,
      JOURNEY_MAP_STEP,
      PRESENTATION_TEXT_STEP,
      DATE_TIME_SEAM_STEP,
      BUN_VERSION_STEP,
      CONSTITUTION_VERSION_STEP,
      LIST_ORDER_STEP,
      ENGLISH_IDENTIFIERS_STEP,
      MIGRATION_ROLLBACK_STEP,
      NO_MIGRATION_STEP,
      BOUNDARIES_STEP,
      ACCESS_READS_STEP,
      MODULE_WRITES_STEP,
      {
        args: [
          'turbo',
          'typecheck',
          '--concurrency=2',
          '--filter',
          '@church/web',
          '--filter',
          '@lunalabs/building-blocks',
        ],
        command: 'bunx',
        label: 'typecheck',
      },
      {
        args: ['run', 'validate:bundle-budget'],
        command: 'bun',
        label: 'bundle-budget',
      },
    ]);
  });

  it('splits unit tests into remaining workspaces plus one step per targeted workspace', () => {
    const { integrationLane, unitLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        testLayers: ['test:unit'],
        testTargets: [
          {
            testLayer: 'test:unit',
            testPath: 'src/a.test.ts',
            workspaceName: '@church/web',
          },
          {
            testLayer: 'test:unit',
            testPath: 'src/b.test.ts',
            workspaceName: '@church/web',
          },
        ],
        workspaceNames: ['@church/web', '@church/server'],
      }),
      skipE2e: false,
      wholeUnitSuites: true,
    });

    expect(integrationLane).toEqual([]);
    expect(unitLane).toEqual([
      {
        args: [
          'turbo',
          'test:unit',
          '--concurrency=2',
          '--filter',
          '@church/server',
          '--only',
          '--',
        ],
        command: 'bunx',
        label: 'test:unit',
      },
      {
        args: [
          'turbo',
          'test:unit',
          '--concurrency=2',
          '--filter',
          '@church/web',
          '--only',
          '--',
          'src/a.test.ts',
          'src/b.test.ts',
        ],
        command: 'bunx',
        label: 'test:unit',
      },
    ]);
  });

  it('puts integration tests in the second lane with concurrency above 1', () => {
    const { integrationLane, unitLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        testLayers: ['test:integration'],
        workspaceNames: ['@church/server'],
      }),
      skipE2e: false,
    });

    expect(unitLane).toEqual([]);
    expect(integrationLane).toEqual([
      {
        args: [
          'turbo',
          'test:integration',
          '--concurrency=3',
          '--filter',
          '@church/server',
          '--only',
          '--',
        ],
        command: 'bunx',
        label: 'test:integration',
      },
    ]);
  });

  it('wraps a libs/ integration suite from the root: purpose, managed runner, root env', () => {
    const { integrationLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({
        testLayers: ['test:integration'],
        testTargets: [
          {
            testLayer: 'test:integration',
            testPath: 'tests/s3.integration.test.ts',
            workspaceName: '@lunalabs/file-storage',
          },
        ],
        workspaceNames: ['@church/server', '@lunalabs/file-storage'],
      }),
      skipE2e: false,
    });

    expect(integrationLane).toEqual([
      {
        args: [
          'turbo',
          'test:integration',
          '--concurrency=3',
          '--filter',
          '@church/server',
          '--only',
          '--',
        ],
        command: 'bunx',
        label: 'test:integration',
      },
      {
        args: [
          'CHURCH_EXEC_PURPOSE=integration',
          'bun',
          'tooling/diagnostics/run-managed.ts',
          'test:integration',
          '--step',
          '@lunalabs/file-storage',
          '--',
          'bunx',
          'varlock',
          'run',
          '--path',
          '.',
          '--',
          'bunx',
          'turbo',
          'test:integration',
          '--concurrency=3',
          '--filter',
          '@lunalabs/file-storage',
          '--only',
          '--',
          'tests/s3.integration.test.ts',
        ],
        command: 'env',
        label: 'test:integration',
      },
    ]);
  });

  it('plans the full E2E suite', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ e2eSpecPaths: ['x.spec.ts'], requiresFullE2e: true }),
      skipE2e: false,
    });

    expect(steps.e2eLabel).toBe('test:e2e (full suite)');
    expect(steps.e2eSteps).toEqual([
      { args: ['run', 'test:e2e'], command: 'bun', label: 'test:e2e' },
    ]);
  });

  it('plans affected journeys', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ e2eSpecPaths: ['a.spec.ts', 'b.spec.ts'] }),
      skipE2e: false,
    });

    expect(steps.e2eLabel).toBe('test:e2e (affected journeys)');
    expect(steps.e2eSteps).toEqual([
      {
        args: ['run', 'test:e2e', '--', 'a.spec.ts', 'b.spec.ts'],
        command: 'bun',
        label: 'test:e2e',
      },
    ]);
  });

  it('plans no E2E with skipE2e', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ requiresFullE2e: true }),
      skipE2e: true,
    });

    expect(steps.e2eSteps).toEqual([]);
  });

  it('adds the tooling test step when toolingTestPaths is non-empty', () => {
    const { checkedLabels, unitLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({ toolingTestPaths: ['tooling/validation/affected.ts'] }),
      skipE2e: false,
    });

    expect(unitLane).toContainEqual({
      args: ['run', 'test:validation'],
      command: 'bun',
      label: 'test:tooling',
    });
    expect(checkedLabels).toContain('test:tooling');
  });

  it('skips the tooling test step when onlyE2e', () => {
    const { unitLane } = buildValidationSteps({
      onlyE2e: true,
      plan: makePlan({ toolingTestPaths: ['tooling/validation/affected.ts'] }),
      skipE2e: false,
    });

    expect(unitLane).not.toContainEqual({
      args: ['run', 'test:validation'],
      command: 'bun',
      label: 'test:tooling',
    });
  });

  it('plans only E2E with onlyE2e', () => {
    const steps = buildValidationSteps({
      onlyE2e: true,
      plan: makePlan({
        lintPaths: [LINT_PATH],
        testLayers: ['test:unit', 'test:integration'],
        requiresFullE2e: true,
        workspaceNames: ['@church/web'],
      }),
      skipE2e: false,
    });

    expect(steps.checkLane).toEqual([]);
    expect(steps.integrationLane).toEqual([]);
    expect(steps.unitLane).toEqual([]);
    expect(steps.checkedLabels).toEqual([]);
    expect(steps.e2eSteps).toHaveLength(1);
  });
});
