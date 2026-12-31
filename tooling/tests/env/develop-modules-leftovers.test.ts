import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';

/**
 * #1971 (#1534, Landing): develop is the integration branch again, so a tracked
 * file names `develop-modules` only for a reason listed here. An entry that
 * stops naming it leaves the list.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');

const HISTORY = 'history, left as written';
const AFTER_THE_LANDING =
  'after the landing: goes with the `modules` deploy target';

const ALLOWED: Record<string, string> = {
  '.github/workflows/ci.yml': AFTER_THE_LANDING,
  '.github/workflows/deploy-development.yml': AFTER_THE_LANDING,
  'apps/server/seeds/deployment/reset-environment.ts': AFTER_THE_LANDING,
  'docs/adr/0004-test-strategy-and-ci-gate-policy.md': HISTORY,
  'docs/agents/tooling.md': AFTER_THE_LANDING,
  'docs/modules-behaviour-changes.md': HISTORY,
  'docs/operations/backups.md': AFTER_THE_LANDING,
  'docs/operations/deployments.md': AFTER_THE_LANDING,
  'docs/operations/environment-reset.md': AFTER_THE_LANDING,
  'lefthook.yml': AFTER_THE_LANDING,
  'tooling/deployment/backup.ts': AFTER_THE_LANDING,
  'tooling/deployment/deploy.ts': AFTER_THE_LANDING,
  'tooling/tests/deployment/deploy-development-workflow.test.ts':
    AFTER_THE_LANDING,
  'tooling/tests/env/ci-setup-phases.test.ts': AFTER_THE_LANDING,
  'tooling/tests/env/develop-modules-leftovers.test.ts': 'this check',
  'tooling/tests/validation/commit-time-tooling.test.ts': AFTER_THE_LANDING,
};

describe('develop-modules leftovers', () => {
  it('is named only by the files allowed to', () => {
    const named = execFileSync(
      'git',
      ['grep', '--files-with-matches', 'develop-modules'],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    )
      .trim()
      .split('\n');

    expect(named.sort()).toEqual(Object.keys(ALLOWED).sort());
  });
});
