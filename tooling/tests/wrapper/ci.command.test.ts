import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Drives the real `wrapper:ci` script with `gh` replaced on PATH by a fake
 * that answers each check-runs read from a recorded list of answers, one per
 * call, repeating the last, and logs every call. The script runs on a fake
 * clock that only its own sleeps move, so a slow machine never spends the
 * time limit.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const CI = resolve(REPO_ROOT, 'tooling/wrapper/ci.ts');
const SHA = '0123456789abcdef0123456789abcdef01234567';
const checkRunsPage = (page: number) =>
  `repos/{owner}/{repo}/commits/${SHA}/check-runs?per_page=100&page=${page}`;
const CHECK_RUNS = checkRunsPage(1);
const RATE_LIMITED =
  'gh: You have exceeded a secondary rate limit. Please wait a few minutes before you try again. (HTTP 403)';

let sandbox: string;
let bin: string;

/** One answer of the fake: a JSON body on stdout, or an error on stderr. */
interface Answer {
  data?: unknown;
  stderr?: string;
}

interface CheckInput {
  name: string;
  status?: string;
  conclusion?: string | null;
}

const link = (name: string) =>
  `https://github.com/acme/church/actions/runs/1/job/${name}`;

/** One REST check run, as `GET …/commits/{sha}/check-runs` lists it. */
function check({ name, status = 'completed', conclusion = null }: CheckInput) {
  // biome-ignore lint/style/useNamingConvention: GitHub's response field
  return { name, status, conclusion, html_url: link(name) };
}

type Run = ReturnType<typeof check>;

interface PageInput {
  runs: Run[];
  /** Every check run of the commit, across pages. */
  total?: number;
}

/** One page of the check-runs listing. */
function page({ runs, total = runs.length }: PageInput): Answer {
  // biome-ignore lint/style/useNamingConvention: GitHub's response fields
  return { data: { total_count: total, check_runs: runs } };
}

function checkRuns(...runs: Run[]): Answer {
  return page({ runs });
}

function serve(answers: Answer[]): void {
  writeFileSync(join(sandbox, 'answers.json'), JSON.stringify(answers));
}

const FAKE_CLOCK = `
let now = 0;
performance.now = () => now;
Bun.sleepSync = (ms) => {
  now += ms;
};
`;

interface RunOptions {
  pollMs?: number;
  timeoutMs?: number;
}

function run(
  args: string[],
  { pollMs = 1, timeoutMs = 1000 }: RunOptions = {},
) {
  const clock = join(sandbox, 'fake-clock.ts');
  writeFileSync(clock, FAKE_CLOCK);
  return spawnSync(process.execPath, ['--preload', clock, CI, ...args], {
    cwd: sandbox,
    encoding: 'utf8',
    env: {
      CHURCH_CI_POLL_MS: String(pollMs),
      CHURCH_CI_TIMEOUT_MS: String(timeoutMs),
      CHURCH_GH_RETRY_BASE_MS: '1',
      FAKE_GH_DIR: sandbox,
      HOME: sandbox,
      PATH: bin,
    },
  });
}

/** Each logged call's arguments, space-joined. */
function ghCalls(): string[] {
  const log = join(sandbox, 'gh.log');
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').trimEnd().split('\n');
}

const FAKE_GH = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const dir = process.env.FAKE_GH_DIR;
const args = process.argv.slice(2);
appendFileSync(dir + '/gh.log', args.join(' ') + '\\n');
const answers = JSON.parse(readFileSync(dir + '/answers.json', 'utf8'));
const countFile = dir + '/count';
const count = existsSync(countFile) ? Number(readFileSync(countFile, 'utf8')) : 0;
writeFileSync(countFile, String(count + 1));
const answer = answers[Math.min(count, answers.length - 1)];
if (args[0] !== 'api' || answer === undefined) {
  console.error('fake gh: no answer');
  process.exit(1);
}
if (answer.stderr !== undefined) {
  console.error(answer.stderr);
  process.exit(1);
}
console.log(JSON.stringify(answer.data));
`;

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-ci-')));
  bin = join(sandbox, 'bin');
  mkdirSync(bin);
  const fakeGh = join(bin, 'gh');
  writeFileSync(fakeGh, `#!${process.execPath}\n${FAKE_GH}`);
  chmodSync(fakeGh, 0o755);
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('wrapper:ci', () => {
  it('exits non-zero when a check failed, printing every check with its link', () => {
    serve([
      checkRuns(
        check({ name: 'lint', conclusion: 'success' }),
        check({ name: 'test', conclusion: 'failure' }),
      ),
    ]);

    const result = run([SHA]);

    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      [
        `success  lint  ${link('lint')}`,
        `failure  test  ${link('test')}`,
        '',
      ].join('\n'),
    );
    expect(result.stderr).toBe(`✖ CI on ${SHA} failed: test\n`);
    expect(ghCalls()).toEqual([`api ${CHECK_RUNS}`]);
  });

  it('exits 0 once every check passed, printing each with its link', () => {
    serve([
      checkRuns(
        check({ name: 'lint', conclusion: 'success' }),
        check({ name: 'deploy', conclusion: 'skipped' }),
        check({ name: 'audit', conclusion: 'neutral' }),
      ),
    ]);

    const result = run([SHA]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        `success  lint  ${link('lint')}`,
        `skipped  deploy  ${link('deploy')}`,
        `neutral  audit  ${link('audit')}`,
        `CI on ${SHA} passed`,
        '',
      ].join('\n'),
    );
  });

  it('keeps waiting while a check is pending', () => {
    serve([
      checkRuns(
        check({ name: 'lint', conclusion: 'success' }),
        check({ name: 'test', status: 'in_progress' }),
      ),
      checkRuns(
        check({ name: 'lint', conclusion: 'success' }),
        check({ name: 'test', status: 'queued' }),
      ),
      checkRuns(
        check({ name: 'lint', conclusion: 'success' }),
        check({ name: 'test', conclusion: 'success' }),
      ),
    ]);

    const result = run([SHA]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(ghCalls()).toEqual([
      `api ${CHECK_RUNS}`,
      `api ${CHECK_RUNS}`,
      `api ${CHECK_RUNS}`,
    ]);
  });

  it('keeps waiting while there are no checks, or only skipped ones', () => {
    serve([
      checkRuns(),
      checkRuns(check({ name: 'deploy', conclusion: 'skipped' })),
      checkRuns(
        check({ name: 'deploy', conclusion: 'skipped' }),
        check({ name: 'test', conclusion: 'success' }),
      ),
    ]);

    const result = run([SHA]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(ghCalls()).toHaveLength(3);
  });

  it('exits non-zero on a cancelled or timed-out check', () => {
    serve([
      checkRuns(
        check({ name: 'lint', conclusion: 'cancelled' }),
        check({ name: 'e2e', conclusion: 'timed_out' }),
        check({ name: 'test', conclusion: 'success' }),
      ),
    ]);

    const result = run([SHA]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(`✖ CI on ${SHA} failed: lint, e2e\n`);
  });

  it('fails once the time limit is reached, printing the checks it waited on', () => {
    serve([checkRuns(check({ name: 'test', status: 'in_progress' }))]);

    const result = run([SHA], { pollMs: 10_000, timeoutMs: 30_000 });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe(`pending  test  ${link('test')}\n`);
    expect(result.stderr).toBe(`✖ CI on ${SHA} did not finish within 30 s\n`);
    // Read at 0, 10, 20 and 30 s.
    expect(ghCalls()).toHaveLength(4);
  });

  it('still waits when gh answers once with a secondary rate limit', () => {
    serve([
      { stderr: RATE_LIMITED },
      checkRuns(check({ name: 'test', conclusion: 'success' })),
    ]);

    const result = run([SHA]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(ghCalls()).toEqual([`api ${CHECK_RUNS}`, `api ${CHECK_RUNS}`]);
  });

  it('reads every page of check runs', () => {
    const many = Array.from({ length: 100 }, (_, index) =>
      check({ name: `job-${index}`, conclusion: 'success' }),
    );
    serve([
      page({ runs: many, total: 101 }),
      page({
        runs: [check({ name: 'last', conclusion: 'failure' })],
        total: 101,
      }),
    ]);

    const result = run([SHA]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe(`✖ CI on ${SHA} failed: last\n`);
    expect(ghCalls()).toEqual([`api ${CHECK_RUNS}`, `api ${checkRunsPage(2)}`]);
  });

  it('prints the usage without a commit', () => {
    const result = run([]);

    expect(result.status).toBe(1);
    expect(result.stderr).toBe('✖ usage: bun run wrapper:ci <sha>\n');
    expect(ghCalls()).toEqual([]);
  });
});
