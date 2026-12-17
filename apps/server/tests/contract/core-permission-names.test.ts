import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';

const CORE = join(import.meta.dirname, '../../src/modules/core');

/** Every other Module that declares a permission, as `scheduling` in `scheduling:…`. */
const otherModules = new Set(
  [...permissionCatalog.permissions.keys()]
    .map((name) => name.split(':')[0])
    .filter((module) => module !== 'core'),
);

it('Core names no permission of another Module', () => {
  const named = new RegExp(`\\b(?:${[...otherModules].join('|')}):[a-z]`);
  const files = readdirSync(CORE, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts'))
    .map((path) => ({ path, text: readFileSync(join(CORE, path), 'utf8') }));

  expect([...otherModules].sort()).toEqual(['billing', 'scheduling']);
  expect(files.length).toBeGreaterThan(0);
  expect(
    files.filter(({ text }) => named.test(text)).map(({ path }) => path),
  ).toEqual([]);
});
