import { describe, expect, it } from 'bun:test';
import {
  buildValidationSteps,
  classifyChanges,
  explainPlan,
} from '../../validation/affected';
import type { LaneStep } from '../../validation/run-lanes';

interface StepsForInput {
  changedPaths: string[];
  deletedPaths?: string[];
}

function noDockerStepsFor({ changedPaths, deletedPaths }: StepsForInput) {
  const plan = classifyChanges({ changedPaths, deletedPaths });
  return buildValidationSteps({
    onlyE2e: false,
    plan,
    skipE2e: false,
    tier: 'no-docker',
  });
}

function labelsOf(steps: { label: string }[]): string[] {
  return steps.map(({ label }) => label);
}

describe('the no-docker tier', () => {
  it('plans no integration or browser-journey step for a server change', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['apps/server/src/index.ts'],
    });

    expect(steps.integrationLane).toEqual([]);
    expect(steps.e2eSteps).toEqual([]);
    expect(labelsOf(steps.unitLane)).not.toContain('test:integration');
    expect(labelsOf(steps.unitLane)).not.toContain('test:e2e');
  });

  it('plans no full E2E suite when shared E2E infrastructure changes', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['apps/web/playwright.config.ts'],
    });

    expect(steps.e2eSteps).toEqual([]);
  });

  it('keeps lint, the guards, typecheck and whole-workspace unit tests', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['libs/building-blocks/package.json'],
    });

    expect(labelsOf(steps.checkLane)).toEqual([
      'lint',
      'test-placement',
      'i18n-parity',
      'named-parameters',
      'server-types',
      'web-types',
      'journey-map',
      'presentation-text',
      'date-time-seam',
      'bun-version',
      'constitution-version',
      'list-order',
      'english-identifiers',
      'migration-rollback',
      'no-migration',
      'boundaries',
      'access-reads',
      'module-writes',
      'openapi-unchanged',
      'typecheck',
    ]);
    expect(steps.unitLane).toEqual([
      {
        args: [
          'turbo',
          'test:unit',
          '--concurrency=2',
          '--filter',
          '@church/server',
          '--filter',
          '@lunalabs/building-blocks',
          '--filter',
          '@lunalabs/document-rendering',
          '--filter',
          '@lunalabs/email',
          '--filter',
          '@lunalabs/notifications',
          '--filter',
          '@lunalabs/permissions',
          '--only',
          '--',
        ],
        command: 'bunx',
        label: 'test:unit',
      },
    ]);
  });

  it('plans no unit step for a docs-only change', () => {
    const steps = noDockerStepsFor({ changedPaths: ['docs/adr/0004.md'] });

    expect(steps.unitLane).toEqual([]);
  });
});

function unitStepsOf(steps: { unitLane: LaneStep[] }): LaneStep[] {
  return steps.unitLane.filter(({ label }) => label === 'test:unit');
}

function relatedStep(workspaceName: string, paths: string[]): LaneStep {
  return {
    args: ['tooling/validation/vitest-related.ts', workspaceName, ...paths],
    command: 'bun',
    label: 'test:unit',
  };
}

function wholeSuiteStep(workspaceNames: string[]): LaneStep {
  return {
    args: [
      'turbo',
      'test:unit',
      '--concurrency=2',
      ...workspaceNames.flatMap((workspaceName) => ['--filter', workspaceName]),
      '--only',
      '--',
    ],
    command: 'bunx',
    label: 'test:unit',
  };
}

describe('no-docker unit tests picked by import graph', () => {
  it('runs the tests related to a plain source change, with exactly its changed files', () => {
    const steps = noDockerStepsFor({
      changedPaths: [
        'apps/server/src/modules/core/domain/services/resend-throttle.ts',
        'apps/server/src/modules/scheduling/domain/services/shift-splitter.ts',
      ],
    });

    expect(unitStepsOf(steps)).toEqual([
      relatedStep('@church/server', [
        'src/modules/core/domain/services/resend-throttle.ts',
        'src/modules/scheduling/domain/services/shift-splitter.ts',
      ]),
    ]);
  });

  it('runs the related tests of a shared package and of its dependents', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['libs/building-blocks/src/entity.ts'],
    });

    expect(unitStepsOf(steps)).toEqual([
      // No unit tests and no related-test support: the whole (empty) suite.
      wholeSuiteStep(['@lunalabs/document-rendering']),
      relatedStep('@church/server', [
        '../../libs/building-blocks/src/entity.ts',
      ]),
      relatedStep('@lunalabs/building-blocks', ['src/entity.ts']),
      relatedStep('@lunalabs/email', ['../building-blocks/src/entity.ts']),
      relatedStep('@lunalabs/notifications', [
        '../building-blocks/src/entity.ts',
      ]),
      relatedStep('@lunalabs/permissions', [
        '../building-blocks/src/entity.ts',
      ]),
    ]);
  });

  it('runs the related tests of a package that has unit tests, not its whole suite', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['libs/time/src/clock.ts'],
    });

    expect(unitStepsOf(steps)).toContainEqual(
      relatedStep('@lunalabs/time', ['src/clock.ts']),
    );
  });

  it('runs the whole suite of a dependent package without unit tests', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['libs/time/src/clock.ts'],
    });

    expect(unitStepsOf(steps)).toContainEqual(
      wholeSuiteStep(['@church/auth', '@church/db', '@church/domain-rules']),
    );
  });

  it('selects a changed unit test file', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['apps/web/tests/lib/auth-error-message.unit.test.ts'],
    });

    expect(unitStepsOf(steps)).toEqual([
      relatedStep('@church/web', ['tests/lib/auth-error-message.unit.test.ts']),
    ]);
  });

  it.each([
    ['vitest config', 'apps/server/vitest.config.ts'],
    ['test setup file', 'apps/server/tests/setup/integration-worker-count.ts'],
    ['env file', 'apps/server/.env.schema'],
    ['workspace package.json', 'apps/server/package.json'],
    ['tsconfig', 'apps/server/tsconfig.json'],
    ['test fixture', 'apps/server/tests/fixtures/sample.ts'],
  ])('runs the whole unit suite when a %s changes', (_trigger, changedPath) => {
    const steps = noDockerStepsFor({
      changedPaths: [
        'apps/server/src/modules/core/domain/services/resend-throttle.ts',
        changedPath,
      ],
    });

    expect(unitStepsOf(steps)).toEqual([wholeSuiteStep(['@church/server'])]);
  });

  it.each([
    ['root package.json', 'package.json'],
    ['lockfile', 'bun.lock'],
  ])('runs every whole unit suite when the %s changes', (_trigger, changedPath) => {
    const steps = noDockerStepsFor({ changedPaths: [changedPath] });

    expect(unitStepsOf(steps)).toEqual([
      wholeSuiteStep([
        '@church/app-config',
        '@church/auth',
        '@church/config',
        '@church/db',
        '@church/domain-rules',
        '@church/env',
        '@church/server',
        '@church/web',
        '@lunalabs/building-blocks',
        '@lunalabs/document-rendering',
        '@lunalabs/email',
        '@lunalabs/file-storage',
        '@lunalabs/notifications',
        '@lunalabs/permissions',
        '@lunalabs/time',
        '@lunalabs/timed-work',
      ]),
    ]);
  });

  it('runs the whole unit suite of a workspace that lost a file', () => {
    const steps = noDockerStepsFor({
      changedPaths: ['libs/building-blocks/src/gone.ts'],
      deletedPaths: ['libs/building-blocks/src/gone.ts'],
    });

    expect(unitStepsOf(steps)).toEqual([
      wholeSuiteStep([
        '@church/server',
        '@lunalabs/building-blocks',
        '@lunalabs/document-rendering',
        '@lunalabs/email',
        '@lunalabs/notifications',
        '@lunalabs/permissions',
      ]),
    ]);
  });
});

describe('the no-docker run summary', () => {
  const plan = classifyChanges({
    changedPaths: [
      'apps/server/src/index.ts',
      'apps/web/src/shared/utils/active-church-switch.ts',
    ],
  });

  it('shows integration tests and browser journeys as not run by this tier', () => {
    const explanation = explainPlan({
      baseRef: undefined,
      plan,
      tier: 'no-docker',
    });

    expect(explanation).toContain(
      '  - test:integration (not run by validate:no-docker)',
    );
    expect(explanation).toContain(
      'Browser journeys selected (not run by validate:no-docker):',
    );
  });

  it('leaves the affected tier summary unchanged', () => {
    const explanation = explainPlan({ baseRef: undefined, plan });

    expect(explanation).toContain('  - test:integration\n');
    expect(explanation).toContain('Browser journeys selected:');
    expect(explanation).not.toContain('not run by');
  });
});
