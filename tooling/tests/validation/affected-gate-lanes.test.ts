import { describe, expect, it } from 'bun:test';
import {
  buildValidationSteps,
  type GateLane,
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

function laneSteps({ lane }: { lane: GateLane }) {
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

describe('selectGateLane push', () => {
  it('keeps a ticket push to lint and typecheck of the changed packages', () => {
    const steps = buildValidationSteps({
      onlyE2e: false,
      plan: { ...PLAN, lintPaths: ['package.json'] },
      skipE2e: false,
    });
    const { checkedLabels, lanes } = selectGateLane({ lane: 'push', steps });

    expect(checkedLabels).toEqual(['lint', 'typecheck', 'typecheck:tooling']);
    expect(lanes.flat().map(describeStep)).toEqual([
      'bun run lint:files -- package.json',
      'bunx turbo typecheck --concurrency=2 --filter @church/server --filter @church/web',
      'bun run typecheck:tooling',
    ]);
  });
});

describe('selectGateLane push under low memory', () => {
  it.each([
    [7699, ['typecheck:tooling']],
    [7700, ['typecheck', 'typecheck:tooling']],
  ])('with %i MB available runs %j', (availableMb, labels) => {
    const { lanes } = selectGateLane({
      availableMb,
      lane: 'push',
      steps: STEPS,
    });

    expect(lanes.flat().map(({ label }) => label)).toEqual(labels);
  });

  it('leaves the CI lanes alone', () => {
    const { lanes } = selectGateLane({
      availableMb: 1,
      lane: 'checks',
      steps: STEPS,
    });

    expect(lanes[0]).toEqual(STEPS.checkLane);
  });
});

describe('parseArguments --lane', () => {
  it('defaults to no lane and reads each lane name', () => {
    expect(parseArguments({ args: [] }).lane).toBeUndefined();
    for (const lane of ['checks', 'integration', 'push', 'unit'] as const) {
      expect(parseArguments({ args: ['--lane', lane] }).lane).toBe(lane);
    }
  });

  it('rejects a missing or unknown lane', () => {
    for (const args of [['--lane'], ['--lane', 'e2e']]) {
      expect(() => parseArguments({ args })).toThrow(
        '--lane requires one of: checks, integration, push, unit.',
      );
    }
  });

  it('rejects --lane combined with --only-e2e', () => {
    expect(() =>
      parseArguments({ args: ['--lane', 'unit', '--only-e2e'] }),
    ).toThrow('--lane and --only-e2e are mutually exclusive.');
  });
});
