import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'bun:test';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');

const vitestConfigPaths = (): string[] =>
  Bun.spawnSync(['git', 'ls-files', '*/vitest.config.ts'], { cwd: REPO_ROOT })
    .stdout.toString()
    .split('\n')
    .filter(Boolean);

// Vitest resolves a relative `fsModuleCachePath` against the project root; its
// default is one folder at the repository root, which parallel runs clear
// under each other (#1672).
describe('Vitest module cache isolation', () => {
  for (const configPath of vitestConfigPaths()) {
    it(`${configPath} keeps its module cache inside its own workspace`, async () => {
      const workspace = join(REPO_ROOT, dirname(configPath));
      const { default: config } = await import(join(REPO_ROOT, configPath));
      const cachePath = config.test?.fsModuleCachePath;

      expect(cachePath).toBeString();
      expect(resolve(workspace, cachePath)).toBe(
        join(workspace, 'node_modules/.vitest-cache'),
      );
    });
  }
});
