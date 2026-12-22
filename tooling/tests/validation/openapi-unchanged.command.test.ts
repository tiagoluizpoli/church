import { join, resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const CHECK = join(REPO_ROOT, 'tooling/validation/openapi-unchanged.ts');

describe('validate:openapi-unchanged', () => {
  it('skips a pull request into a branch other than develop-modules or a spec branch, generating nothing', () => {
    const { exitCode, stdout } = Bun.spawnSync(['bun', CHECK], {
      env: { ...process.env, GITHUB_BASE_REF: 'develop' },
    });

    expect(exitCode).toBe(0);
    expect(stdout.toString()).toContain(
      'openapi-unchanged: skipped, a pull request into develop may change the API.',
    );
  });
});
