import { expect, it } from 'bun:test';

// Run by ci-env-isolation.test.ts with CI, GITHUB_ACTIONS and GITHUB_BASE_REF
// exported: a tooling test that never sets them must see them unset.
it('sees no CI or GITHUB_* variable in process.env', () => {
  expect(
    Object.keys(process.env).filter(
      (name) => name === 'CI' || name.startsWith('GITHUB_'),
    ),
  ).toEqual([]);
});

it('starts children without CI or GITHUB_* variables', () => {
  const names = Bun.spawnSync(['env'])
    .stdout.toString()
    .split('\n')
    .map((line) => line.slice(0, line.indexOf('=')));
  expect(
    names.filter((name) => name === 'CI' || name.startsWith('GITHUB_')),
  ).toEqual([]);
});
