import { readWorkingTree, recordPass } from './gate-pass';
import {
  formatStepTable,
  hasFailure,
  I18N_COMPILE_STEP,
  type LaneStep,
  runStages,
} from './run-lanes';
import { formatLockWait, holdValidateLock } from './validate-lock';

/** Reads the web `dist` the type check just built, so it must follow it. */
export const BUNDLE_BUDGET_STEP: LaneStep = {
  args: ['run', 'validate:bundle-budget'],
  command: 'bun',
  label: 'bundle-budget',
};

/**
 * Unit tests are CPU-bound and integration tests are DB/IO-bound, so the two
 * lanes overlap instead of queueing; E2E needs everything else green first.
 */
export const LINT_TYPECHECK_UNIT_LANE: LaneStep[] = [
  { args: ['run', 'lint'], command: 'bun', label: 'lint' },
  { args: ['run', 'typecheck'], command: 'bun', label: 'typecheck' },
  BUNDLE_BUDGET_STEP,
  { args: ['run', 'test:unit'], command: 'bun', label: 'test:unit' },
];

export const INTEGRATION_LANE: LaneStep[] = [
  {
    args: ['run', 'test:integration'],
    command: 'bun',
    label: 'test:integration',
  },
];

export const VALIDATE_SETUP_STEPS: LaneStep[] = [I18N_COMPILE_STEP];

export const E2E_STEPS: LaneStep[] = [
  { args: ['run', 'test:e2e'], command: 'bun', label: 'test:e2e' },
];

if (import.meta.main) {
  const tree = process.env.CI ? null : readWorkingTree({});
  const lock = await holdValidateLock({ tier: 'validate' });
  let results: Awaited<ReturnType<typeof runStages>>;
  try {
    results = await runStages({
      finalSteps: E2E_STEPS,
      lanes: [LINT_TYPECHECK_UNIT_LANE, INTEGRATION_LANE],
      firstSteps: VALIDATE_SETUP_STEPS,
    });
  } finally {
    lock.release();
  }
  console.log('');
  console.log(formatStepTable({ results }));
  console.log(formatLockWait({ waitedMs: lock.waitedMs }));
  if (hasFailure({ results })) process.exitCode = 1;
  else if (tree) recordPass({ tier: 'validate', tree });
}
