import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import {
  classifyChanges,
  DEPENDENTS,
  WORKSPACES,
} from '../../validation/affected-plan';

const REPO_ROOT = join(import.meta.dir, '../../..');

/** `<package> -> <user>` entries the table holds beyond the `workspace:*` ones. */
const EXTRA = new Map([
  // Kept from before the table was checked: taking one out would select less.
  ['@church/config -> @lunalabs/building-blocks', 'shared tooling config'],
  ['@church/config -> @lunalabs/time', 'shared tooling config'],
  ['@lunalabs/time -> @church/auth', 'reaches it through @church/db'],
]);

/** `workspace:*` entries the table leaves out on purpose. */
const LEFT_OUT = new Map<string, string>();

function workspaceDependencies(path: string): string[] {
  const manifest = JSON.parse(
    readFileSync(join(REPO_ROOT, path, 'package.json'), 'utf8'),
  );
  return Object.entries({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
    ...manifest.optionalDependencies,
  })
    .filter(([, version]) => String(version).startsWith('workspace:'))
    .map(([name]) => name);
}

describe('dependents the affected plan selects', () => {
  it.each([
    ['app-config', ['app-config', 'server', 'web']],
    ['domain-rules', ['db', 'domain-rules', 'server', 'web']],
  ])('includes what uses %s when only its source changes', (name, expected) => {
    const plan = classifyChanges({
      changedPaths: [`packages/${name}/src/index.ts`],
    });

    expect(plan.workspaceNames).toEqual(
      expected.map((workspace) => `@church/${workspace}`),
    );
  });

  it('match the workspace:* entries of every workspace the plan knows', () => {
    const known = WORKSPACES.map(({ name }) => name);
    const declared = WORKSPACES.flatMap(({ name, path }) =>
      workspaceDependencies(path)
        .filter((dependency) => known.includes(dependency))
        .map((dependency) => `${dependency} -> ${name}`),
    );
    const listed = Object.entries(DEPENDENTS).flatMap(([name, users]) =>
      users.map((user) => `${name} -> ${user}`),
    );

    expect(declared.length).toBeGreaterThan(0);
    expect(listed.sort()).toEqual(
      [
        ...declared.filter((entry) => !LEFT_OUT.has(entry)),
        ...EXTRA.keys(),
      ].sort(),
    );
  });
});
