import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Every guard that diffs against a base finds it in one order (#1273): an
 * explicit `--base`; the branch's configured validate base; the CI pull
 * request's base (`origin/$GITHUB_BASE_REF`); `origin/develop-modules`; local
 * `develop-modules`. Each real CLI runs against a temporary history where the
 * expected base points at the commit just below HEAD and every other
 * candidate at an older one, so the base a guard picked shows in its output:
 * - the affected planner prints `Base ref: <ref>`;
 * - the seed-acknowledgement check prints `own commits: above <ref>`;
 * - the constitution guard passes only against the expected base, since the
 *   older commits carry a different constitution with the same version.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const AFFECTED = join(REPO_ROOT, 'tooling/validation/affected.ts');
const CONSTITUTION = join(
  REPO_ROOT,
  'tooling/validation/constitution-version-guard.ts',
);
const CONSTITUTION_PATH = '.specify/memory/constitution.md';

let repo: string;
let bin: string;
/** The commit every candidate other than the expected base points at. */
let older: string;
/** The commit the expected base points at. */
let expected: string;

const git = (...args: string[]) => {
  const { exitCode, stderr, stdout } = Bun.spawnSync(['git', ...args], {
    cwd: repo,
  });
  if (exitCode !== 0) throw new Error(stderr.toString());
  return stdout.toString().trim();
};

const commitFile = ({
  content,
  message,
  path,
}: {
  content: string;
  message: string;
  path: string;
}) => {
  const fullPath = join(repo, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};

interface Candidates {
  configured?: string;
  ci?: string;
  originDevelop?: string;
  develop?: string;
}

/** Points each candidate present at its commit; an absent one has no ref. */
const placeCandidates = ({
  configured,
  ci,
  originDevelop,
  develop,
}: Candidates) => {
  git('update-ref', '-d', 'refs/heads/develop-modules');
  if (configured) {
    git('update-ref', 'refs/heads/spec/9-configured', configured);
    git('config', 'branch.feature/x.validateBase', 'spec/9-configured');
  }
  if (ci) git('update-ref', 'refs/remotes/origin/spec/9-ci', ci);
  if (originDevelop) {
    git('update-ref', 'refs/remotes/origin/develop-modules', originDevelop);
  }
  if (develop) git('update-ref', 'refs/heads/develop-modules', develop);
};

const run = ({
  args,
  githubBaseRef,
}: {
  args: string[];
  githubBaseRef?: string;
}) => {
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH}`,
  };
  if (githubBaseRef) {
    env.CI = 'true';
    env.GITHUB_BASE_REF = githubBaseRef;
  }
  const result = Bun.spawnSync(['bun', ...args], {
    cwd: repo,
    env,
    stderr: 'pipe',
    stdout: 'pipe',
  });
  return { exitCode: result.exitCode, stderr: result.stderr.toString() };
};

/** The base each caller picked, as its own output reports it. */
const picks = ({
  explicit,
  githubBaseRef,
}: {
  explicit?: string;
  githubBaseRef?: string;
}) => {
  const baseArgs = explicit ? ['--base', explicit] : [];
  const affected = run({
    args: [AFFECTED, '--dry-run', ...baseArgs],
    githubBaseRef,
  });
  if (affected.exitCode !== 0) throw new Error(affected.stderr);
  const constitution = run({
    args: [CONSTITUTION, ...baseArgs],
    githubBaseRef,
  });
  return {
    affected: affected.stderr.match(/^Base ref: (.+)$/m)?.[1],
    seedAcknowledgements: affected.stderr.match(
      /own commits: above (.+)$/m,
    )?.[1],
    constitutionPassed: constitution.exitCode === 0,
  };
};

const allPick = ({ ref }: { ref: string }) => ({
  affected: ref,
  seedAcknowledgements: ref,
  constitutionPassed: true,
});

const stubGh = () => {
  const path = join(bin, 'gh');
  writeFileSync(path, '#!/bin/sh\necho "no pull requests found" >&2; exit 1\n');
  chmodSync(path, 0o755);
};

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'base-order-repo-'));
  bin = mkdtempSync(join(tmpdir(), 'base-order-bin-'));
  stubGh();
  git('init', '-q', '-b', 'develop-modules');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  older = commitFile({
    content: '**Version**: 1.0.0\n\nOlder body.\n',
    message: 'chore: older constitution',
    path: CONSTITUTION_PATH,
  });
  expected = commitFile({
    content: '**Version**: 1.0.0\n\nCurrent body.\n',
    message: 'chore: current constitution',
    path: CONSTITUTION_PATH,
  });
  git('checkout', '-q', '-b', 'feature/x');
  commitFile({
    content: 'export const x = 1;\n',
    message: 'feat: a\n\nSeed-Impact: none - test',
    path: 'apps/server/src/modules/core/infrastructure/repositories/drizzle-a.ts',
  });
});

afterEach(() => {
  rmSync(repo, { force: true, recursive: true });
  rmSync(bin, { force: true, recursive: true });
});

// Steps 1 and 2 win with or without the CI environment; step 3 needs it.
describe.each([
  { environment: 'without the CI environment', githubBaseRef: undefined },
  { environment: 'with the CI environment', githubBaseRef: 'spec/9-ci' },
])('the base every guard picks $environment', ({ githubBaseRef }) => {
  it('is an explicit --base first', () => {
    git('update-ref', 'refs/heads/spec/9-explicit', expected);
    placeCandidates({
      configured: older,
      ci: older,
      originDevelop: older,
      develop: older,
    });

    expect(picks({ explicit: 'spec/9-explicit', githubBaseRef })).toEqual(
      allPick({ ref: 'spec/9-explicit' }),
    );
  });

  it("is the branch's configured validate base without --base", () => {
    placeCandidates({
      configured: expected,
      ci: older,
      originDevelop: older,
      develop: older,
    });

    expect(picks({ githubBaseRef })).toEqual(
      allPick({ ref: 'spec/9-configured' }),
    );
  });
});

describe('the base every guard picks with no explicit or configured base', () => {
  it("is the CI pull request's base in CI", () => {
    placeCandidates({ ci: expected, originDevelop: older, develop: older });

    expect(picks({ githubBaseRef: 'spec/9-ci' })).toEqual(
      allPick({ ref: 'origin/spec/9-ci' }),
    );
  });

  it('is origin/develop-modules outside CI, ahead of a local one that differs', () => {
    placeCandidates({ ci: older, originDevelop: expected, develop: older });

    expect(picks({})).toEqual(allPick({ ref: 'origin/develop-modules' }));
  });

  it('is local develop-modules when origin/develop-modules is absent', () => {
    placeCandidates({ ci: older, develop: expected });

    expect(picks({})).toEqual(allPick({ ref: 'develop-modules' }));
  });
});
