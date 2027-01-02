import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { workflow as ci, ROOT } from '../env/ci-workflow';

/**
 * #881: the wiring the deploy command relies on — which push deploys, which
 * check it waits for, and how deployments to the environment serialize.
 * #1567: develop-modules deploys the same way to the modules target, until
 * the #1534 landing removes it.
 */

interface DeployJob {
  name?: string;
  outputs?: Record<string, string>;
  needs?: string[];
  if?: string;
  concurrency?: { group: string; 'cancel-in-progress': boolean };
  environment?: { name: string; url: string };
  steps: Array<{ name?: string; run?: string; env?: Record<string, string> }>;
}

interface DeployWorkflow {
  on: { push: { branches: string[] } } & Record<string, unknown>;
  jobs: { checks: DeployJob; deploy: DeployJob };
}

const deploy = Bun.YAML.parse(
  readFileSync(
    resolve(ROOT, '.github/workflows/deploy-development.yml'),
    'utf8',
  ),
) as DeployWorkflow;

const ciTriggers = (ci as unknown as { on: { push: { branches: string[] } } })
  .on;

const DEPLOYED_BRANCHES = [
  'develop',
  'develop-modules',
  'feat/pilot-church-seed',
];

// A GitHub Actions expression.
const EXPRESSION = (path: string) => `$${'{{'} ${path} }}`;
const TARGET = EXPRESSION('needs.checks.outputs.environment');

function runs(job: DeployJob): string {
  return job.steps.map((step) => step.run ?? '').join('\n');
}

describe('deploy-development workflow', () => {
  it('deploys only pushes to develop, develop-modules and the pilot branch', () => {
    expect(Object.keys(deploy.on)).toEqual(['push']);
    expect(deploy.on.push.branches).toEqual(DEPLOYED_BRANCHES);
  });

  it('maps develop to development, develop-modules to modules and the pilot branch to pilot', () => {
    expect(deploy.jobs.checks.outputs?.environment).toBe(
      EXPRESSION(
        "github.ref_name == 'develop-modules' && 'modules' || github.ref_name == 'feat/pilot-church-seed' && 'pilot' || 'development'",
      ),
    );
  });

  it('waits for a check that CI actually runs on a push of each branch', () => {
    const commands = runs(deploy.jobs.checks);
    const waited = commands.match(/--check="([^"]+)"/)?.[1];
    const fastGate = ci.jobs['fast-gate'];

    expect(waited).toBe(fastGate?.name);
    expect(commands).toContain('--branch="$GITHUB_REF_NAME"');
    expect(fastGate?.if).toBe("github.event_name == 'push'");
    expect(ciTriggers.push.branches).toEqual(DEPLOYED_BRANCHES);
  });

  it('deploys after the checks select the revision and the images exist', () => {
    const { deploy: job } = deploy.jobs;

    expect(job.needs).toEqual(['checks', 'images']);
    expect(job.if).toBe("needs.checks.outputs.deploy == 'true'");
    expect(job.environment?.name).toBe(TARGET);
  });

  it('serializes each target without cancelling a running deployment', () => {
    // deploy-development for develop, deploy-modules for develop-modules.
    expect(deploy.jobs.deploy.concurrency).toEqual({
      group: `deploy-${TARGET}`,
      'cancel-in-progress': false,
    });
  });

  it('rolls out the built digests to the target, with its Mailpit overlay', () => {
    const job = deploy.jobs.deploy;
    const commands = runs(job);
    const rollout = job.steps.find((step) =>
      step.run?.includes('deploy:rollout'),
    );
    const compose = job.steps.find((step) =>
      step.run?.includes('docker compose'),
    );

    // development keeps its own Mailpit; modules and pilot share their host's.
    expect(compose?.env?.OVERLAY).toBe(
      EXPRESSION(
        "needs.checks.outputs.environment == 'development' && 'compose.mailpit.yml' || 'compose.shared-mailpit.yml'",
      ),
    );
    expect(compose?.run).toContain('-f "deployment/$OVERLAY"');
    expect(rollout?.env?.TARGET).toBe(TARGET);
    expect(rollout?.run).toContain('--environment="$TARGET"');
    expect(rollout?.env?.SERVER_IMAGE).toBe(
      EXPRESSION('needs.images.outputs.server'),
    );
    expect(rollout?.env?.WEB_IMAGE).toBe(
      EXPRESSION('needs.images.outputs.web'),
    );
    expect(commands).not.toMatch(/seed|provision/);
  });
});
