import { resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';

/**
 * GitHub Actions exports CI and GITHUB_* (GITHUB_BASE_REF moves every guard's
 * base to `origin/<base>`). A tooling test that does not set them must behave
 * the same locally and in CI (#1278), so the bunfig preload removes them.
 */

const REPO_ROOT = resolve(import.meta.dir, '../..');

describe('tooling tests under an inherited CI environment', () => {
  it('see CI and GITHUB_* unset unless they set them', () => {
    const result = Bun.spawnSync(
      ['bun', 'test', './tooling/tests/fixtures/ci-env-unset.fixture.ts'],
      {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          CI: 'true',
          GITHUB_ACTIONS: 'true',
          GITHUB_BASE_REF: 'develop',
        },
        stderr: 'pipe',
        stdout: 'pipe',
      },
    );

    expect({
      exitCode: result.exitCode,
      output: result.stderr.toString(),
    }).toMatchObject({ exitCode: 0 });
  }, 60_000);
});
