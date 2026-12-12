import {
  type ExecFileSyncOptionsWithStringEncoding,
  execFileSync,
} from 'node:child_process';

/**
 * Guards that compare HEAD with a base commit fail closed when the clone
 * lacks it (#1233): a missing base never reads as "no changes". A shallow CI
 * checkout is the usual cause, hence the fix every message names.
 */
export const MISSING_BASE_FIX =
  'fetch full history: `fetch-depth: 0` on actions/checkout, or `git fetch --unshallow origin` locally';

const QUIET: ExecFileSyncOptionsWithStringEncoding = {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
};

interface RefInput {
  cwd?: string;
  ref: string;
}

function readCommit({ cwd, ref }: RefInput): string | undefined {
  try {
    return execFileSync(
      'git',
      ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`],
      { ...QUIET, cwd },
    ).trim();
  } catch {
    return undefined;
  }
}

/** Whether `ref` names a commit this clone has (a well-formed SHA alone is not enough). */
export function isCommit({ cwd, ref }: RefInput): boolean {
  return readCommit({ cwd, ref }) !== undefined;
}

/** The base commit's SHA; throws, naming the fix, when the clone lacks it. */
export function requireBaseCommit({ cwd, ref }: RefInput): string {
  const commit = readCommit({ cwd, ref });
  if (commit === undefined) {
    throw new Error(
      `Base "${ref}" is not a commit in this clone; ${MISSING_BASE_FIX}.`,
    );
  }
  return commit;
}

/** The merge base of `ref` and HEAD; throws, naming the fix, when there is none. */
export function requireMergeBase({ cwd, ref }: RefInput): string {
  requireBaseCommit({ cwd, ref });
  try {
    return execFileSync('git', ['merge-base', ref, 'HEAD'], {
      ...QUIET,
      cwd,
    }).trim();
  } catch {
    throw new Error(
      `Base "${ref}" shares no history with HEAD in this clone (shallow?); ${MISSING_BASE_FIX}.`,
    );
  }
}

/** Per-branch git config naming the branch a ticket merges into. */
export const VALIDATE_BASE_CONFIG = 'validateBase';

/**
 * The integration branch every PR merges into, the fallbacks after the CI base:
 * `origin/develop-modules` first, since CI compares
 * with it. Changed back to develop at the modules landing (#1534).
 */
const INTEGRATION_BASES = [
  'origin/develop-modules',
  'develop-modules',
] as const;

interface ResolveBaseInput {
  cwd?: string;
  /** A `--base` argument, which wins over every other source. */
  explicit?: string;
}

function readGit({ args, cwd }: { args: string[]; cwd?: string }) {
  try {
    return execFileSync('git', args, { ...QUIET, cwd }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The one base every guard that diffs against a base compares with (#1273),
 * in this order:
 * 1. an explicit `--base`;
 * 2. the branch's configured validate base
 *    (`git config branch.<branch>.validateBase <ref>`);
 * 3. the CI pull request's base, `origin/$GITHUB_BASE_REF`;
 * 4. `origin/develop-modules`;
 * 5. local `develop-modules`.
 *
 * Steps 1-3 name a base on purpose, so one that is not a commit in this
 * clone fails closed, naming the fix, instead of falling through to develop-modules
 * (#1233). So does a clone with none of them.
 */
export function resolveBase({ cwd, explicit }: ResolveBaseInput = {}): string {
  if (explicit !== undefined) {
    requireBaseCommit({ cwd, ref: explicit });
    return explicit;
  }

  const branch = readGit({ args: ['symbolic-ref', '--short', 'HEAD'], cwd });
  const configKey = `branch.${branch}.${VALIDATE_BASE_CONFIG}`;
  const configured = branch
    ? readGit({ args: ['config', '--get', configKey], cwd })
    : undefined;
  if (configured !== undefined) {
    // A silent develop fallback would bring back the whole-spec diff.
    if (!isCommit({ cwd, ref: configured })) {
      throw new Error(
        `Base "${configured}" is not a commit in this clone: git config ${configKey} names "${configured}", which does not resolve; fix it or pass --base, or ${MISSING_BASE_FIX}.`,
      );
    }
    return configured;
  }

  const githubBaseRef = process.env.GITHUB_BASE_REF;
  if (githubBaseRef) {
    const ciBase = `origin/${githubBaseRef}`;
    requireBaseCommit({ cwd, ref: ciBase });
    return ciBase;
  }

  const fallback = INTEGRATION_BASES.find((ref) => isCommit({ cwd, ref }));
  if (fallback === undefined) {
    throw new Error(
      `No base ref found: set git config branch.<branch>.${VALIDATE_BASE_CONFIG} or pass --base, or ${MISSING_BASE_FIX}.`,
    );
  }
  return fallback;
}
