import { gh } from './gh';

/**
 * `bun run wrapper:ci <sha>` (#1292): waits for CI on a commit and fails when
 * CI fails.
 *
 * - It reads the commit's check runs through GitHub's REST API, every 120
 *   seconds, through the shared `gh` helper, which outlasts GitHub's
 *   secondary rate limit.
 * - It finishes when at least one check is not skipped and none is pending,
 *   then prints each check's result, name and link.
 * - It exits 0 when every check passed (success, neutral or skipped), and 1
 *   when any other result came back: failed, cancelled, timed out, or any
 *   result GitHub adds later.
 * - Reaching the total time limit (60 minutes) is a failure.
 *
 * `CHURCH_CI_POLL_MS` and `CHURCH_CI_TIMEOUT_MS` override the wait between
 * reads and the time limit, so tests can run the whole wait quickly.
 */

const USAGE = 'usage: bun run wrapper:ci <sha>';
const POLL_VARIABLE = 'CHURCH_CI_POLL_MS';
const TIMEOUT_VARIABLE = 'CHURCH_CI_TIMEOUT_MS';
const DEFAULT_POLL_MS = 120_000;
const DEFAULT_TIMEOUT_MS = 60 * 60_000;
/** The most check runs GitHub returns in one page. */
const PAGE_SIZE = 100;
const PASSED = new Set(['success', 'neutral', 'skipped']);
const SHA = /^[0-9a-f]{7,40}$/i;

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

interface MsInput {
  variable: string;
  fallback: number;
}

function msFromEnvironment({ variable, fallback }: MsInput): number {
  const raw = process.env[variable];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    fail({ message: `${variable} must be a positive number of milliseconds` });
  }
  return value;
}

interface ParseInput {
  argv: string[];
}

function parseSha({ argv }: ParseInput): string {
  const [sha, ...rest] = argv;
  if (sha === undefined || !SHA.test(sha) || rest.length > 0) {
    fail({ message: USAGE });
  }
  return sha;
}

interface CheckRun {
  name: string;
  /** `completed`, or a pending state such as `queued` or `in_progress`. */
  status: string;
  /** Set once the check has completed. */
  conclusion: string | null;
  link: string;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toCheckRun(value: unknown): CheckRun {
  if (
    !isObject(value) ||
    typeof value.name !== 'string' ||
    typeof value.status !== 'string'
  ) {
    throw new Error('gh api: a check run lacks its name or status');
  }
  return {
    name: value.name,
    status: value.status,
    conclusion: typeof value.conclusion === 'string' ? value.conclusion : null,
    link: typeof value.html_url === 'string' ? value.html_url : '',
  };
}

interface ShaInput {
  sha: string;
}

/** Every check run of the commit, page by page. */
function readCheckRuns({ sha }: ShaInput): CheckRun[] {
  const runs: CheckRun[] = [];
  for (let page = 1; ; page += 1) {
    const response: unknown = JSON.parse(
      gh({
        args: [
          'api',
          `repos/{owner}/{repo}/commits/${sha}/check-runs?per_page=${PAGE_SIZE}&page=${page}`,
        ],
      }),
    );
    if (!isObject(response) || !Array.isArray(response.check_runs)) {
      throw new Error('gh api: the response has no check_runs');
    }
    runs.push(...response.check_runs.map(toCheckRun));
    const total = Number(response.total_count);
    if (response.check_runs.length < PAGE_SIZE || runs.length >= total) {
      return runs;
    }
  }
}

interface RunsInput {
  runs: CheckRun[];
}

const isPending = ({ status }: CheckRun) => status !== 'completed';

/** At least one check is not skipped, and none is pending. */
function isFinished({ runs }: RunsInput): boolean {
  if (runs.some(isPending)) return false;
  return runs.some(({ conclusion }) => conclusion !== 'skipped');
}

const result = (run: CheckRun) =>
  isPending(run) ? 'pending' : (run.conclusion ?? 'unknown');

function printRuns({ runs }: RunsInput): void {
  for (const run of runs) {
    console.log(`${result(run)}  ${run.name}  ${run.link}`);
  }
}

function main(): void {
  const sha = parseSha({ argv: process.argv.slice(2) });
  const pollMs = msFromEnvironment({
    variable: POLL_VARIABLE,
    fallback: DEFAULT_POLL_MS,
  });
  const timeoutMs = msFromEnvironment({
    variable: TIMEOUT_VARIABLE,
    fallback: DEFAULT_TIMEOUT_MS,
  });
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const runs = readCheckRuns({ sha });
    if (isFinished({ runs })) {
      printRuns({ runs });
      const red = runs.filter(
        ({ conclusion }) => !PASSED.has(conclusion ?? ''),
      );
      if (red.length > 0) {
        const names = red.map(({ name }) => name).join(', ');
        fail({ message: `CI on ${sha} failed: ${names}` });
      }
      console.log(`CI on ${sha} passed`);
      return;
    }
    const left = deadline - performance.now();
    if (left <= 0) {
      printRuns({ runs });
      fail({
        message: `CI on ${sha} did not finish within ${timeoutMs / 1000} s`,
      });
    }
    Bun.sleepSync(Math.min(pollMs, left));
  }
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail({ message });
}
