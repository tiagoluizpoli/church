import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Runs the real `commit-msg` command from `lefthook.yml`, and pins which
 * lint scripts only read and which ones fix.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
/** Real commitlint takes over 5 s to start on a loaded machine. */
const COMMITLINT_TIMEOUT_MS = 60_000;
const FAIL_FAST_MS = 5000;

interface LefthookJob {
  name?: string;
  run: string;
  glob?: string | string[];
}

interface LefthookConfig {
  // The first pre-commit job is the fixing Biome job.
  'pre-commit': { jobs: [LefthookJob, ...LefthookJob[]] };
  'pre-push': { jobs: LefthookJob[] };
  'commit-msg': { commands: { commitlint: LefthookJob } };
}

const lefthook = Bun.YAML.parse(
  readFileSync(join(REPO_ROOT, 'lefthook.yml'), 'utf8'),
) as LefthookConfig;
const { scripts } = JSON.parse(
  readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'),
) as { scripts: Record<string, string> };

let sandbox: string;

beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), 'commit-tooling-'));
});

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

interface CommitMsgInput {
  message: string;
  cwd: string;
  timeout?: number;
}

function runCommitMsg(input: CommitMsgInput) {
  const messageFile = join(sandbox, 'COMMIT_EDITMSG');
  writeFileSync(messageFile, `${input.message}\n`);
  const command = lefthook['commit-msg'].commands.commitlint.run.replaceAll(
    '{1}',
    messageFile,
  );
  const result = spawnSync('sh', ['-c', command], {
    cwd: input.cwd,
    encoding: 'utf8',
    timeout: input.timeout ?? COMMITLINT_TIMEOUT_MS,
  });

  return { status: result.status, output: result.stdout + result.stderr };
}

describe('commit-msg hook', () => {
  it(
    'accepts a conventional message',
    () => {
      const result = runCommitMsg({
        message: 'chore(root): tidy the hooks',
        cwd: REPO_ROOT,
      });

      expect(result.status).toBe(0);
    },
    COMMITLINT_TIMEOUT_MS,
  );

  it(
    'refuses an unknown type, naming the rule',
    () => {
      const result = runCommitMsg({
        message: 'wip(root): tidy the hooks',
        cwd: REPO_ROOT,
      });

      expect(result.status).toBe(1);
      expect(result.output).toContain('type-enum');
    },
    COMMITLINT_TIMEOUT_MS,
  );

  it('fails at once without node_modules, naming the bootstrap', () => {
    const result = runCommitMsg({
      message: 'chore(root): tidy the hooks',
      cwd: sandbox,
      timeout: FAIL_FAST_MS,
    });

    expect(result.status).toBe(1);
    expect(result.output).toContain('run `bun run worktree:bootstrap`');
  });
});

const ZERO_SHA = '0'.repeat(40);
const SOME_SHA = 'a'.repeat(40);

/** Runs the real pre-push job with git's ref lines on stdin and a fake `bun` that records its arguments. */
function runPrePush(refLines: string[], { bunExit = 0 } = {}) {
  const [job] = lefthook['pre-push'].jobs;
  const fakeBun = join(sandbox, 'bun');
  writeFileSync(fakeBun, `#!/bin/sh\necho "bun $*"\nexit ${bunExit}\n`, {
    mode: 0o755,
  });
  const result = spawnSync('sh', ['-c', job?.run ?? ''], {
    cwd: sandbox,
    encoding: 'utf8',
    input: refLines.map((line) => `${line}\n`).join(''),
    env: { ...process.env, PATH: `${sandbox}:${process.env.PATH}` },
  });

  return { status: result.status, output: result.stdout + result.stderr };
}

describe('pre-push hook', () => {
  it('reads the pushed refs from stdin', () => {
    expect(lefthook['pre-push'].jobs[0]).toHaveProperty('use_stdin', true);
  });

  it('validates a push that sends code', () => {
    const result = runPrePush([
      `refs/heads/feat ${SOME_SHA} refs/heads/feat ${ZERO_SHA}`,
    ]);

    expect(result).toEqual({
      status: 0,
      output: 'bun run validate:no-docker\n',
    });
  });

  it('validates a push that mixes a deletion with code', () => {
    const result = runPrePush([
      `(delete) ${ZERO_SHA} refs/heads/old ${SOME_SHA}`,
      `refs/heads/feat ${SOME_SHA} refs/heads/feat ${SOME_SHA}`,
    ]);

    expect(result.output).toBe('bun run validate:no-docker\n');
  });

  it('skips validation when every pushed ref is a deletion', () => {
    const result = runPrePush([
      `(delete) ${ZERO_SHA} refs/heads/old ${SOME_SHA}`,
      `(delete) ${ZERO_SHA} refs/heads/older ${SOME_SHA}`,
    ]);

    expect(result).toEqual({
      status: 0,
      output: 'Only branch deletions: nothing to validate.\n',
    });
  });

  it('validates when git sends no ref lines', () => {
    expect(runPrePush([]).output).toBe('bun run validate:no-docker\n');
  });
});

const SPEC_BASE = 'spec/9-billing';
const TICKET = 'spec/9-t2-prices';
const FULL_CHECK = 'bun run validate:no-docker\n';
const TICKET_CHECK = `Ticket branch into ${SPEC_BASE}: lint and typecheck only. The PR's Develop Gate is the full check.
bun run validate:affected -- --base origin/${SPEC_BASE} --lane push
`;

function git(...args: string[]) {
  const result = spawnSync('git', args, { cwd: sandbox, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
}

function markTicket({ base = SPEC_BASE, branch = TICKET } = {}) {
  git('config', `branch.${branch}.ticketBase`, base);
}

/** An origin spec branch whose CI file has the given pull request branches. */
function addSpecBranch({ branch = SPEC_BASE, ciBranches = "'spec/**'" } = {}) {
  const workflows = join(sandbox, '.github/workflows');
  mkdirSync(workflows, { recursive: true });
  writeFileSync(join(workflows, 'ci.yml'), `branches: [${ciBranches}]\n`);
  git('add', '.github');
  git(
    ...['-c', 'user.name=t', '-c', 'user.email=t@example.com'],
    ...['commit', '--quiet', '--allow-empty', '-m', branch],
  );
  git('update-ref', `refs/remotes/origin/${branch}`, 'HEAD');
}

const pushOf = (branch: string) =>
  `refs/heads/${branch} ${SOME_SHA} refs/heads/${branch} ${ZERO_SHA}`;

describe('pre-push hook on ticket branches', () => {
  beforeEach(() => {
    git('init', '--quiet');
    addSpecBranch();
  });

  it('runs only lint and typecheck when every ref is a ticket branch', () => {
    markTicket();
    markTicket({ branch: 'feat/1784-billing-profile' });

    expect(
      runPrePush([pushOf(TICKET), pushOf('feat/1784-billing-profile')]),
    ).toEqual({ status: 0, output: TICKET_CHECK });
  });

  it('runs only lint and typecheck for a ticket straight into develop-modules', () => {
    addSpecBranch({ branch: 'develop-modules', ciBranches: 'develop-modules' });
    markTicket({ base: 'develop-modules', branch: 'fix/1983-hook' });

    expect(runPrePush([pushOf('fix/1983-hook')]).output).toBe(
      TICKET_CHECK.replaceAll(SPEC_BASE, 'develop-modules'),
    );
  });

  it('validates when CI does not run on PRs into develop-modules', () => {
    addSpecBranch({ branch: 'develop-modules', ciBranches: 'develop' });
    markTicket({ base: 'develop-modules', branch: 'fix/1983-hook' });

    expect(runPrePush([pushOf('fix/1983-hook')]).output).toBe(FULL_CHECK);
  });

  it('fails the push when the ticket check fails', () => {
    markTicket();

    expect(runPrePush([pushOf(TICKET)], { bunExit: 1 }).status).toBe(1);
  });

  it('fails the push when the whole check fails', () => {
    expect(runPrePush([pushOf('feat')], { bunExit: 1 }).status).toBe(1);
  });

  it('validates a ticket pushed together with its spec branch, in either order', () => {
    markTicket();
    const refs = [pushOf(TICKET), pushOf(SPEC_BASE)];

    expect(runPrePush(refs).output).toBe(FULL_CHECK);
    expect(runPrePush(refs.toReversed()).output).toBe(FULL_CHECK);
  });

  it('validates tickets of two spec branches pushed together', () => {
    addSpecBranch({ branch: 'spec/8-other' });
    markTicket();
    markTicket({ base: 'spec/8-other', branch: 'spec/8-t1-other' });

    expect(runPrePush([pushOf(TICKET), pushOf('spec/8-t1-other')]).output).toBe(
      FULL_CHECK,
    );
  });

  it('validates a ticket-like name without the marker', () => {
    expect(runPrePush([pushOf(TICKET)]).output).toBe(FULL_CHECK);
  });

  it.each([
    SPEC_BASE,
    'spec/9-review-fixes',
    'develop',
    'master',
    'chore/tidy-hooks',
    'develop-modules',
  ])('validates %s even with the marker', (branch) => {
    markTicket({ branch });

    expect(runPrePush([pushOf(branch)]).output).toBe(FULL_CHECK);
  });

  it('judges the branch pushed to, not the local name', () => {
    markTicket();
    const intoSpec = `refs/heads/${TICKET} ${SOME_SHA} refs/heads/${SPEC_BASE} ${SOME_SHA}`;
    const asTag = `refs/heads/${TICKET} ${SOME_SHA} refs/tags/${TICKET} ${ZERO_SHA}`;

    expect(runPrePush([intoSpec]).output).toBe(FULL_CHECK);
    expect(runPrePush([asTag]).output).toBe(FULL_CHECK);
  });

  it.each([
    'develop',
    'origin/spec/9-billing',
    'spec/',
    'spec/9-gone',
  ])('validates when the marker names %s', (base) => {
    markTicket({ base });

    expect(runPrePush([pushOf(TICKET)]).output).toBe(FULL_CHECK);
  });

  it('validates when CI does not run on PRs into the spec branch', () => {
    addSpecBranch({ ciBranches: 'develop' });
    markTicket();

    expect(runPrePush([pushOf(TICKET)]).output).toBe(FULL_CHECK);
  });

  it('validates when git cannot read the marker', () => {
    markTicket();
    writeFileSync(join(sandbox, '.git/config'), '[broken');

    expect(runPrePush([pushOf(TICKET)]).output).toContain(FULL_CHECK);
  });

  it('still skips a push of deletions only', () => {
    markTicket();

    expect(
      runPrePush([`(delete) ${ZERO_SHA} refs/heads/${TICKET} ${SOME_SHA}`])
        .output,
    ).toBe('Only branch deletions: nothing to validate.\n');
  });
});

describe('pre-commit checks', () => {
  const jobs = new Map(
    lefthook['pre-commit'].jobs.map((job) => [job.name, job]),
  );

  // Type errors are caught at pre-push (validate:no-docker runs typecheck), keeping commits fast.
  it('leaves type checking to pre-push', () => {
    expect(jobs.has('typecheck')).toBe(false);
    expect(lefthook['pre-push'].jobs.map((job) => job.name)).toEqual([
      'no-docker-validation',
    ]);
  });

  it('refuses unformatted CSS without rewriting it, naming the fix', () => {
    expect(Object.entries(jobs.get('css') ?? {})).toEqual([
      ['name', 'css'],
      ['glob', '*.css'],
      ['run', 'bun run lint:files -- {staged_files}'],
      [
        'fail_text',
        'Unformatted or invalid CSS: run `bun run lint:fix`, then stage the result.',
      ],
    ]);
  });

  it('checks spec registration when a spec or either list is staged', () => {
    expect(jobs.get('spec-registration')).toEqual({
      name: 'spec-registration',
      glob: [
        'apps/web/tests/**.spec.ts',
        'apps/web/tests/fixtures/e2e-lanes.ts',
        'tooling/validation/journey-map.ts',
      ],
      run: 'bun run validate:e2e-lanes && bun run validate:journey-map',
    });
  });
});

describe('lint scripts', () => {
  it('lint only reads', () => {
    expect(scripts['lint:files']).toBe(
      'biome check --no-errors-on-unmatched --files-ignore-unknown=true',
    );
    expect(scripts.lint).toStartWith('bun run lint:files -- . && ');
    expect(scripts.lint).not.toContain('lint:fix');
    expect(scripts.lint).not.toContain('--write');
  });

  it('lint runs the read-only check, then each guard', () => {
    expect(scripts.lint?.split(' && ')).toEqual([
      'bun run lint:files -- .',
      'bun run validate:workspace-scope',
      'bun run validate:test-placement',
      'bun run validate:i18n-parity',
      'bun run validate:named-parameters',
      'bun run validate:server-types',
      'bun run validate:web-types',
      'bun run validate:journey-map',
      'bun run validate:e2e-lanes',
      'bun run validate:presentation-text',
      'bun run validate:date-time-seam',
      'bun run validate:bun-version',
      'bun run validate:constitution-version',
      'bun run validate:list-order',
      'bun run validate:english-identifiers',
      'bun run validate:migration-rollback',
      'bun run validate:no-migration',
      'bun run validate:boundaries',
      'bun run validate:access-reads',
      'bun run validate:module-writes',
    ]);
  });

  it('keeps the fixing Biome job to script and JSON files', () => {
    const [biome] = lefthook['pre-commit'].jobs;
    expect(biome.glob).toBe('*.{js,ts,cjs,mjs,d.cts,d.mts,jsx,tsx,json,jsonc}');
  });

  it('lint:fix and the pre-commit Biome job fix', () => {
    expect(scripts['lint:fix:files']).toContain('biome check --write ');
    const [biome] = lefthook['pre-commit'].jobs;
    expect(biome.run).toBe(
      'bun run lint:fix:files -- --diagnostic-level=warn {staged_files}',
    );
    expect(Object.entries(biome)).toContainEqual(['stage_fixed', true]);
  });
});

describe('typecheck script', () => {
  it('typechecks the tooling after the workspaces (#1270)', () => {
    expect(scripts.typecheck).toBe(
      'turbo typecheck && bun run typecheck:tooling',
    );
    expect(scripts['typecheck:tooling']).toBe('tsc -b tooling');
  });
});
