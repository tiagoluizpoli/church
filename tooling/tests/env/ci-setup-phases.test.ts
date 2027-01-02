import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';
import {
  ROOT,
  type WorkflowJob,
  type WorkflowStep,
  workflow,
} from './ci-workflow';

interface CompositeAction {
  runs: { steps: WorkflowStep[] };
}

const SETUP_ACTION = './.github/actions/setup-church-ci';
const SHARED_SETUP_LIMIT_MINUTES = 2;
const PLAN_OR_DATABASE_LIMIT_MINUTES = 1;
// One bound for the whole composite action (its steps cannot carry their own
// timeout); 5 minutes leaves the jobs room for tests (#594).
const SHARED_SETUP_ACTION_LIMIT_MINUTES = 5;
const COMPOSITE_STEP_KEYS = new Set([
  'name',
  'id',
  'if',
  'run',
  'shell',
  'uses',
  'with',
  'env',
  'working-directory',
  'continue-on-error',
]);
const TEST_JOBS = [
  'develop-checks',
  'develop-integration',
  'develop-unit',
  'develop-browser',
  'release-gate',
  'release-integration',
  'fast-gate',
];

/** Every worker the required Develop Gate aggregate waits for. */
const DEVELOP_WORKERS = [
  'develop-checks',
  'develop-integration',
  'develop-unit',
  'develop-browser',
];

const setupAction = Bun.YAML.parse(
  readFileSync(
    resolve(ROOT, '.github/actions/setup-church-ci/action.yml'),
    'utf8',
  ),
) as CompositeAction;

interface StepInput {
  job: WorkflowJob;
  id: string;
}

function stepWithId({ job, id }: StepInput): WorkflowStep | undefined {
  return job.steps.find((step) => step.id === id);
}

const SETUP_LABELS: Record<string, string> = {
  setup: 'shared setup',
  plan: 'affected planning',
  migrate: 'database migration',
  'integration-database': 'integration database',
  toolchain: 'toolchain',
  'dependency-cache': 'dependency cache',
  dependencies: 'dependency installation',
  typst: 'typst installation',
  'failure-bundles': 'failure-bundle setup',
};

interface RunInput {
  run: string;
}

/** The step ids a report step reads outcomes of, in the order it lists them. */
function referencedSteps({ run }: RunInput): string[] {
  return [...run.matchAll(/steps\.([a-z-]+)\.outcome/g)].map(
    (match) => match[1] ?? '',
  );
}

interface FailingAtInput {
  setupSteps: string[];
  failed: string;
}

/** GitHub's outcomes for a run that failed at one step: those before it
 * succeeded and those after it never started. */
function outcomesFailingAt({ setupSteps, failed }: FailingAtInput) {
  const failedIndex = setupSteps.indexOf(failed);
  return Object.fromEntries(
    setupSteps.map((id, index) => [
      id,
      index < failedIndex
        ? 'success'
        : index === failedIndex
          ? 'failure'
          : 'skipped',
    ]),
  );
}

interface SimulateInput extends RunInput {
  outcomes: Record<string, string>;
}

function simulate({ run, outcomes }: SimulateInput) {
  const command = run.replace(
    /\$\{\{ steps\.([a-z-]+)\.outcome \}\}/g,
    (_, id: string) => outcomes[id] ?? '',
  );
  const result = Bun.spawnSync(['bash', '-c', command], {
    cwd: ROOT,
    env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
    stderr: 'pipe',
    stdout: 'pipe',
  });
  return { exitCode: result.exitCode, stdout: result.stdout.toString() };
}

describe('CI setup phase bounds and reporting', () => {
  for (const name of TEST_JOBS) {
    const job = workflow.jobs[name] as WorkflowJob;

    describe(name, () => {
      it('bounds checkout and shared setup without changing the job ceiling', () => {
        expect(stepWithId({ job, id: 'checkout' })?.['timeout-minutes']).toBe(
          SHARED_SETUP_LIMIT_MINUTES,
        );
        expect(stepWithId({ job, id: 'setup' })?.uses).toBe(SETUP_ACTION);
        expect(stepWithId({ job, id: 'setup' })?.['timeout-minutes']).toBe(
          SHARED_SETUP_ACTION_LIMIT_MINUTES,
        );
        expect(job['timeout-minutes']).toBe(
          name === 'fast-gate'
            ? 28
            : [
                  'release-gate',
                  'develop-checks',
                  'develop-integration',
                  'develop-unit',
                  'develop-browser',
                ].includes(name)
              ? 20
              : 10,
        );
      });

      it('reports through the shared script and keeps the failure nonzero', () => {
        const report = stepWithId({ job, id: 'report-failure-phase' });

        expect(report).toMatchObject({ if: 'failure() || cancelled()' });
        expect(report?.run).toStartWith(
          'bash tooling/ci/report-failure-phase.sh',
        );
        expect(report?.run).not.toContain('phase=');
      });

      it('reports a controlled failure of each setup step as setup, with no test step started', () => {
        const run = stepWithId({ job, id: 'report-failure-phase' })?.run ?? '';
        const setupSteps = referencedSteps({ run });

        expect(setupSteps).toContain('setup');
        for (const failed of setupSteps) {
          const result = simulate({
            run,
            outcomes: outcomesFailingAt({ setupSteps, failed }),
          });

          expect(result.exitCode).toBe(1);
          expect(result.stdout).toContain(
            `setup/infrastructure — ${SETUP_LABELS[failed]}`,
          );
          expect(result.stdout).not.toContain('test-command');
        }
      });

      it('reports a failed test command when every setup step succeeded', () => {
        const run = stepWithId({ job, id: 'report-failure-phase' })?.run ?? '';
        const outcomes = Object.fromEntries(
          referencedSteps({ run }).map((id) => [id, 'success']),
        );

        const result = simulate({ run, outcomes });

        expect(result.exitCode).toBe(1);
        expect(result.stdout).toContain('CI failure phase: test-command');
      });
    });
  }

  it('uses only GitHub-supported composite step keys and reports the failed setup phase', () => {
    for (const step of setupAction.runs.steps) {
      const unsupportedKeys = Object.keys(step).filter(
        (key) => !COMPOSITE_STEP_KEYS.has(key),
      );

      expect(unsupportedKeys).toEqual([]);
    }

    const report = setupAction.runs.steps.find(
      (step) => step.id === 'report-setup-failure',
    );
    expect(report).toMatchObject({ if: 'failure() || cancelled()' });
    expect(report?.run).toContain('report-failure-phase.sh --setup-only');
  });

  it('reports a controlled failure of each shared setup step as setup', () => {
    const run =
      setupAction.runs.steps.find((step) => step.id === 'report-setup-failure')
        ?.run ?? '';
    const setupSteps = referencedSteps({ run });

    expect(setupSteps).toEqual([
      'toolchain',
      'dependency-cache',
      'dependencies',
      'typst',
      'failure-bundles',
      'migrate',
    ]);
    for (const failed of setupSteps) {
      const result = simulate({
        run,
        outcomes: outcomesFailingAt({ setupSteps, failed }),
      });

      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(
        `setup/infrastructure — ${SETUP_LABELS[failed]}`,
      );
      expect(result.stdout).not.toContain('test-command');
    }
  });

  it('bounds planning and database migrations before browser tests', () => {
    const browser = workflow.jobs['develop-browser'] as WorkflowJob;

    expect(stepWithId({ job: browser, id: 'plan' })?.['timeout-minutes']).toBe(
      PLAN_OR_DATABASE_LIMIT_MINUTES,
    );
    expect(
      stepWithId({ job: browser, id: 'migrate' })?.['timeout-minutes'],
    ).toBe(PLAN_OR_DATABASE_LIMIT_MINUTES);
  });

  it('keeps no-journey skips and the required aggregate failure/cancellation gate', () => {
    const browser = workflow.jobs['develop-browser'] as WorkflowJob;
    const aggregate = workflow.jobs['develop-gate'] as WorkflowJob;
    const migrations = stepWithId({ job: browser, id: 'migrate' });
    const journeys = browser.steps.find((step) =>
      step.name?.startsWith('Browser journeys'),
    );
    const requireWorkers = aggregate.steps.find((step) =>
      step.name?.startsWith('Require every worker'),
    );

    expect(migrations?.if).toBe("steps.plan.outputs.needs_e2e == 'true'");
    expect(journeys?.if).toBe("steps.plan.outputs.needs_e2e == 'true'");
    expect(aggregate.name).toBe('Develop Gate (Fast + Affected)');
    expect(aggregate.if).toContain('always()');
    expect(aggregate.needs).toEqual(DEVELOP_WORKERS);
    for (const worker of DEVELOP_WORKERS) {
      expect(requireWorkers?.run).toContain(
        `[ "\${{ needs.${worker}.result }}" != "success" ]`,
      );
    }
  });
});

describe('pull request triggers and bases (#1558)', () => {
  const DEVELOP_BASES =
    "(github.base_ref == 'develop' || github.base_ref == 'develop-modules' || startsWith(github.base_ref, 'spec/'))";

  // A ticket's draft PR into its spec branch runs the Develop Gate as the
  // ticket's full check (retro 2026-12-22, point 4).
  it('runs on pull requests into master, develop, develop-modules and spec branches', () => {
    expect(workflow.on.pull_request?.branches).toEqual([
      'master',
      'develop',
      'develop-modules',
      'spec/**',
    ]);
  });

  // #1567: a develop-modules push runs the Fast Gate its deploy waits for.
  it('pushes run on develop, develop-modules and the pilot branch only', () => {
    expect(workflow.on.push?.branches).toEqual([
      'develop',
      'develop-modules',
      'feat/pilot-church-seed',
    ]);
  });

  it('runs the develop jobs for a develop, develop-modules or spec base', () => {
    for (const worker of DEVELOP_WORKERS) {
      expect(workflow.jobs[worker]?.if).toBe(
        `github.event_name == 'pull_request' && ${DEVELOP_BASES}`,
      );
    }
    expect(workflow.jobs['develop-gate']?.if).toBe(
      `always() && github.event_name == 'pull_request' && ${DEVELOP_BASES}`,
    );
    expect(workflow.jobs['develop-gate']?.name).toBe(
      'Develop Gate (Fast + Affected)',
    );
  });

  it('keeps the release and push jobs on their own conditions', () => {
    const releaseBase =
      "github.event_name == 'pull_request' && github.base_ref == 'master'";

    expect(workflow.jobs['release-gate']?.if).toBe(releaseBase);
    expect(workflow.jobs['release-integration']?.if).toBe(releaseBase);
    expect(workflow.jobs['fast-gate']?.if).toBe("github.event_name == 'push'");
  });
});
