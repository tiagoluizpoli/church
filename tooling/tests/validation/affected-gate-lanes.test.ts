import { describe, expect, it } from 'bun:test';
import {
  buildValidationSteps,
  parseArguments,
  selectGateLane,
  TOOLING_TEST_STEP,
} from '../../validation/affected';
import type { LaneStep } from '../../validation/run-lanes';
import { makePlan } from './plan';

const PLAN = makePlan({
  testLayers: ['test:unit', 'test:integration'],
  toolingTestPaths: ['tooling/tests/validation/affected.test.ts'],
  workspaceNames: ['@church/server', '@church/web'],
});

const STEPS = buildValidationSteps({
  onlyE2e: false,
  plan: PLAN,
  skipE2e: true,
  wholeUnitSuites: true,
});

function laneSteps({ lane }: { lane: 'checks' | 'integration' | 'unit' }) {
  return selectGateLane({ lane, steps: STEPS }).lanes.flat();
}

const describeStep = ({ args, command }: LaneStep) =>
  [command, ...args].join(' ');

describe('selectGateLane', () => {
  it('splits a whole run across the three lanes, each step exactly once', () => {
    const whole = [
      ...STEPS.checkLane,
      ...STEPS.unitLane,
      ...STEPS.integrationLane,
    ].map(describeStep);
    const split = [
      ...laneSteps({ lane: 'checks' }),
      ...laneSteps({ lane: 'unit' }),
      ...laneSteps({ lane: 'integration' }),
    ].map(describeStep);

    expect(split.toSorted()).toEqual(whole.toSorted());
    expect(new Set(split).size).toBe(split.length);
  });

  it('runs the tooling tests once, in the checks lane, beside the checks', () => {
    const { lanes } = selectGateLane({ lane: 'checks', steps: STEPS });

    expect(lanes).toEqual([STEPS.checkLane, [TOOLING_TEST_STEP]]);
    expect(laneSteps({ lane: 'unit' }).map(({ label }) => label)).not.toContain(
      TOOLING_TEST_STEP.label,
    );
  });

  it('runs the tooling tests in the checks lane even when the plan selects none', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({}),
      skipE2e: true,
    });

    expect(
      selectGateLane({ lane: 'checks', steps }).lanes.flat(),
    ).toContainEqual(TOOLING_TEST_STEP);
  });

  it('keeps the unit and integration lanes to their own test layer', () => {
    expect(laneSteps({ lane: 'unit' })).toEqual(
      STEPS.unitLane.filter(({ label }) => label === 'test:unit'),
    );
    expect(laneSteps({ lane: 'integration' })).toEqual(STEPS.integrationLane);
  });

  it('reports only its own labels', () => {
    const checks = selectGateLane({ lane: 'checks', steps: STEPS });

    expect(checks.checkedLabels).toContain('lint');
    expect(checks.checkedLabels).toContain('typecheck:tooling');
    expect(checks.checkedLabels).toContain('test:tooling');
    expect(checks.checkedLabels).not.toContain('test:unit');
    expect(checks.checkedLabels).not.toContain('test:integration');
    expect(
      selectGateLane({ lane: 'unit', steps: STEPS }).checkedLabels,
    ).toEqual(['test:unit']);
    expect(
      selectGateLane({ lane: 'integration', steps: STEPS }).checkedLabels,
    ).toEqual(['test:integration']);
  });
});

describe('parseArguments --lane', () => {
  it('defaults to no lane and reads each lane name', () => {
    expect(parseArguments({ args: [] }).lane).toBeUndefined();
    for (const lane of ['checks', 'integration', 'unit'] as const) {
      expect(parseArguments({ args: ['--lane', lane] }).lane).toBe(lane);
    }
  });

  it('rejects a missing or unknown lane', () => {
    for (const args of [['--lane'], ['--lane', 'e2e']]) {
      expect(() => parseArguments({ args })).toThrow(
        '--lane requires one of: checks, integration, unit.',
      );
    }
  });

  it('rejects --lane combined with --only-e2e', () => {
    expect(() =>
      parseArguments({ args: ['--lane', 'unit', '--only-e2e'] }),
    ).toThrow('--lane and --only-e2e are mutually exclusive.');
  });
});
