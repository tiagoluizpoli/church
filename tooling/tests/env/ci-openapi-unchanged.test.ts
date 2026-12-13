import { describe, expect, it } from 'bun:test';
import { buildValidationSteps } from '../../validation/affected';
import { makePlan } from '../validation/plan';
import { workflow } from './ci-workflow';

// biome-ignore lint/suspicious/noTemplateCurlyInString: a workflow expression, not a template
const PR_BASE = '--base "origin/${{ github.base_ref }}"';

/**
 * #1652: PRs into develop-modules keep the OpenAPI document byte-identical.
 * The Develop Gate runs the check through validate:affected's check lane;
 * the check skips itself when GITHUB_BASE_REF names another branch.
 */
describe('CI OpenAPI-unchanged check', () => {
  const job = workflow.jobs['develop-fast'];
  const steps = job?.steps ?? [];

  it('develop-fast gates pull requests into develop-modules', () => {
    expect(job?.if).toContain("github.base_ref == 'develop-modules'");
    expect(workflow.on.pull_request?.branches).toContain('develop-modules');
  });

  it('checks out full history, so the merge base with develop-modules exists', () => {
    const checkout = steps.find((step) => step.id === 'checkout');

    expect(String(checkout?.with?.['fetch-depth'])).toBe('0');
  });

  it("runs validate:affected's check lane, which plans the check", () => {
    const affected = steps.find((step) =>
      step.run?.includes('validate:affected'),
    );
    const { checkLane } = buildValidationSteps({
      onlyE2e: false,
      plan: makePlan({}),
      skipE2e: true,
    });

    expect(affected?.run).toContain(PR_BASE);
    expect(affected?.run).not.toContain('--only-e2e');
    expect(checkLane.map(({ label }) => label)).toContain('openapi-unchanged');
  });
});
