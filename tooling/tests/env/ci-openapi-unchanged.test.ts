import { describe, expect, it } from 'bun:test';
import {
  buildValidationSteps,
  selectGateLane,
} from '../../validation/affected';
import { makePlan } from '../validation/plan';
import { workflow } from './ci-workflow';

// biome-ignore lint/suspicious/noTemplateCurlyInString: a workflow expression, not a template
const PR_BASE = '--base "origin/${{ github.base_ref }}"';

/**
 * #1652: PRs into develop-modules keep the OpenAPI document byte-identical.
 * The Develop Gate runs the check in its checks job, validate:affected's
 * checks lane;
 * the check skips itself when GITHUB_BASE_REF names a branch other than
 * develop-modules or a spec branch.
 */
describe('CI OpenAPI-unchanged check', () => {
  const job = workflow.jobs['develop-checks'];
  const steps = job?.steps ?? [];

  it('develop-checks gates pull requests into develop-modules and spec branches', () => {
    expect(job?.if).toContain("github.base_ref == 'develop-modules'");
    expect(job?.if).toContain("startsWith(github.base_ref, 'spec/')");
    expect(workflow.on.pull_request?.branches).toContain('develop-modules');
    expect(workflow.on.pull_request?.branches).toContain('spec/**');
  });

  it('checks out full history, so the merge base with develop-modules exists', () => {
    const checkout = steps.find((step) => step.id === 'checkout');

    expect(String(checkout?.with?.['fetch-depth'])).toBe('0');
  });

  it("runs validate:affected's checks lane, which plans the check", () => {
    const affected = steps.find((step) =>
      step.run?.includes('validate:affected'),
    );
    const { lanes } = selectGateLane({
      lane: 'checks',
      steps: buildValidationSteps({
        onlyE2e: false,
        plan: makePlan({}),
        skipE2e: true,
      }),
    });

    expect(affected?.run).toContain(PR_BASE);
    expect(affected?.run).toContain('--lane checks');
    expect(lanes.flat().map(({ label }) => label)).toContain(
      'openapi-unchanged',
    );
  });
});
