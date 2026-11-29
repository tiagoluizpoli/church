import { spawnSync } from 'node:child_process';

/**
 * The shared `gh` call of the `wrapper:` commands (#1291). GitHub's secondary
 * rate limit and its 5xx answers pass, so a call that meets one is retried
 * with exponential backoff: waits of 2 s, 4 s, 8 s… capped at about 10
 * minutes in total, after which it fails with the last error. Any other
 * failure fails at once.
 *
 * `CHURCH_GH_RETRY_BASE_MS` overrides the first wait (2000 ms); the total
 * budget stays 300 first waits, so tests can run the whole schedule quickly.
 */

const BASE_VARIABLE = 'CHURCH_GH_RETRY_BASE_MS';
const DEFAULT_BASE_MS = 2000;
const BUDGET_IN_BASE_WAITS = 300;
const RETRYABLE = /secondary rate limit|abuse detection|HTTP 5\d\d/i;

function baseWaitMs(): number {
  const raw = process.env[BASE_VARIABLE];
  if (raw === undefined) return DEFAULT_BASE_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(
      `${BASE_VARIABLE} must be a positive number of milliseconds`,
    );
  }
  return value;
}

interface GhInput {
  args: string[];
}

/** Runs `gh <args>` and returns its stdout, retrying as described above. */
export function gh({ args }: GhInput): string {
  const base = baseWaitMs();
  let budget = base * BUDGET_IN_BASE_WAITS;
  let wait = base;
  for (;;) {
    const result = spawnSync('gh', args, { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status === 0) return result.stdout;
    const error = result.stderr.trim();
    if (!RETRYABLE.test(error) || budget <= 0) {
      throw new Error(`gh ${args[0] ?? ''} ${args[1] ?? ''} failed: ${error}`);
    }
    const pause = Math.min(wait, budget);
    Bun.sleepSync(pause);
    budget -= pause;
    wait *= 2;
  }
}

interface GraphqlInput {
  query: string;
  /** `-f` string fields; `{owner}` and `{repo}` placeholders need `fields`. */
  rawFields?: Record<string, string>;
  /** `-F` typed fields: numbers, booleans and `{owner}`/`{repo}` placeholders. */
  fields?: Record<string, string | number>;
}

/** A GraphQL call through `gh api graphql`; returns the response's `data`. */
export function graphql({
  query,
  rawFields = {},
  fields = {},
}: GraphqlInput): unknown {
  const args = ['api', 'graphql', '-f', `query=${query}`];
  for (const [key, value] of Object.entries(fields)) {
    args.push('-F', `${key}=${value}`);
  }
  for (const [key, value] of Object.entries(rawFields)) {
    args.push('-f', `${key}=${value}`);
  }
  const response: unknown = JSON.parse(gh({ args }));
  if (
    typeof response !== 'object' ||
    response === null ||
    !('data' in response)
  ) {
    throw new Error('gh api graphql: the response has no data');
  }
  return response.data;
}
