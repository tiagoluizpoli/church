import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { classifyChanges } from '../../validation/affected';
import { WORKSPACES } from '../../validation/affected-plan';

const REPO_ROOT = join(import.meta.dir, '../../..');

/** Packages with a test script that the plan leaves out on purpose. */
const LEFT_OUT = new Map([
  // Its `test:unit` is only the message compile, which every gate runs first.
  ['@church/i18n', 'no tests'],
]);

// Web's only integration test is a smoke check of the Vitest project itself.
const UNPLANNED_LAYERS = ['@church/web test:integration'];

interface PackageJson {
  name: string;
  scripts?: Record<string, string>;
  workspaces?: { packages: string[] };
}

function readPackageJson(path: string): PackageJson {
  return JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
}

const testedPackages = (
  readPackageJson('package.json').workspaces?.packages ?? []
)
  .flatMap((pattern) => [
    ...new Bun.Glob(`${pattern}/package.json`).scanSync({ cwd: REPO_ROOT }),
  ])
  .map((path) => {
    const { name, scripts = {} } = readPackageJson(path);
    const layers = (['test:unit', 'test:integration'] as const).filter(
      (layer) => layer in scripts,
    );
    return { layers, name, path: `${dirname(path)}/` };
  })
  .filter(({ layers, name }) => layers.length > 0 && !LEFT_OUT.has(name));

describe('workspaces the affected plan can select', () => {
  it('lists every package with a test script', () => {
    const listed = WORKSPACES.map(({ name, path }) => `${name} ${path}`);

    expect(testedPackages.length).toBeGreaterThan(0);
    expect(
      testedPackages
        .map(({ name, path }) => `${name} ${path}`)
        .filter((entry) => !listed.includes(entry)),
    ).toEqual([]);
  });

  it('plans the test layers of a package when its source changes', () => {
    const unplanned = testedPackages.flatMap(({ layers, name, path }) => {
      const plan = classifyChanges({ changedPaths: [`${path}src/index.ts`] });
      return layers
        .filter(
          (layer) =>
            !plan.workspaceNames.includes(name) ||
            !plan.testLayers.includes(layer),
        )
        .map((layer) => `${name} ${layer}`)
        .filter((entry) => !UNPLANNED_LAYERS.includes(entry));
    });

    expect(unplanned).toEqual([]);
  });
});
