import { describe, expect, it } from 'bun:test';
import { workflow } from './ci-workflow';

// biome-ignore lint/suspicious/noTemplateCurlyInString: a workflow expression, not a template
const PR_BASE = 'origin/${{ github.base_ref }}';

/**
 * Retro 2026-12: the Develop Gate's non-browser work runs as three parallel
 * jobs, one validate:affected lane each, over the same plan a single
 * `validate:affected --daily-gate --skip-e2e` run makes.
 */
const LANE_JOBS = {
  'develop-checks': 'checks',
  'develop-integration': 'integration',
  'develop-unit': 'unit',
} as const;

describe('Develop Gate lane jobs', () => {
  for (const [name, lane] of Object.entries(LANE_JOBS)) {
    const steps = workflow.jobs[name]?.steps ?? [];

    it(`${name} runs the ${lane} lane of the daily-gate plan, once`, () => {
      const affected = steps.filter((step) =>
        step.run?.includes('validate:affected'),
      );

      expect(affected.map((step) => step.run)).toEqual([
        `bun run validate:affected -- --base "${PR_BASE}" --daily-gate --skip-e2e --lane ${lane}`,
      ]);
    });

    it(`${name} runs no tooling tests outside its lane`, () => {
      expect(
        steps.filter((step) => step.run?.includes('test:validation')),
      ).toEqual([]);
    });

    it(`${name} shares the checks job's services and environment`, () => {
      const checks = workflow.jobs['develop-checks'];

      expect(workflow.jobs[name]?.services).toEqual(checks?.services);
      expect(workflow.jobs[name]?.env).toEqual(checks?.env);
    });
  }

  it('leaves no other develop job running the non-browser gate', () => {
    const others = Object.entries(workflow.jobs).filter(
      ([name, job]) =>
        !(name in LANE_JOBS) &&
        job.steps?.some(
          (step) =>
            step.run?.includes('validate:affected') &&
            !step.run.includes('--only-e2e'),
        ),
    );

    expect(others.map(([name]) => name)).toEqual([]);
  });
});
