import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

/**
 * Keeps the web's `crypto.randomUUID` ban armed across Biome upgrades
 * (docs/agents/frontend.md): runs the real GritQL rule from biome.json
 * against fixture files laid out at repo-shaped paths.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const RULE_PATH = join(REPO_ROOT, 'tooling/biome/no-random-uuid.grit');
const BIOME_BIN = join(REPO_ROOT, 'node_modules/.bin/biome');

interface BiomeConfig {
  plugins: string[];
}

const config = JSON.parse(
  readFileSync(join(REPO_ROOT, 'biome.json'), 'utf8'),
) as BiomeConfig;

const VIOLATIONS: Record<string, string> = {
  call: 'export const x = crypto.randomUUID();\n',
  'global-this': 'export const x = globalThis.crypto.randomUUID();\n',
  window: 'export const x = window.crypto.randomUUID();\n',
  optional: 'export const x = crypto?.randomUUID();\n',
  reference: 'export const make = crypto.randomUUID;\n',
  'type-check': "export const ok = typeof crypto.randomUUID === 'function';\n",
  destructure:
    'const { randomUUID } = crypto;\nexport const x = randomUUID();\n',
  'destructure-renamed':
    'const { randomUUID: uuid } = crypto;\nexport const x = uuid();\n',
};

const ALLOWED: Record<string, string> = {
  'random-id':
    "import { randomId } from '@/shared/utils/id';\nexport const x = randomId();\n",
  'get-random-values':
    'export const x = crypto.getRandomValues(new Uint8Array(4));\n',
  'string-mention': "export const x = 'crypto.randomUUID';\n",
};

const WEB_ROOTS = ['apps/web/src/features/x', 'apps/web/src/shared/utils'];
const OUTSIDE_ROOTS = [
  'apps/web/tests/features/x',
  'apps/server/src/modules/core/domain',
  'packages/db/src',
];

const fixtures: Record<string, string> = {};
const expected: string[] = [];
for (const root of WEB_ROOTS) {
  for (const [name, source] of Object.entries(VIOLATIONS)) {
    const path = `${root}/${name}.ts`;
    fixtures[path] = source;
    expected.push(path);
  }
  for (const [name, source] of Object.entries(ALLOWED)) {
    fixtures[`${root}/${name}.ts`] = source;
  }
}
for (const root of OUTSIDE_ROOTS) {
  for (const [name, source] of Object.entries(VIOLATIONS)) {
    fixtures[`${root}/${name}.ts`] = source;
  }
}
fixtures['apps/web/src/shared/utils/id.ts'] =
  'export const x = crypto.randomUUID();\n';

let workDir = '';
let flagged: string[] = [];

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), 'no-random-uuid-'));
  writeFileSync(
    join(workDir, 'biome.json'),
    JSON.stringify({
      plugins: [RULE_PATH],
      formatter: { enabled: false },
      assist: { enabled: false },
      linter: { enabled: true, rules: { recommended: false } },
    }),
  );
  for (const [path, source] of Object.entries(fixtures)) {
    mkdirSync(dirname(join(workDir, path)), { recursive: true });
    writeFileSync(join(workDir, path), source);
  }
  const result = Bun.spawnSync(
    [BIOME_BIN, 'lint', '--max-diagnostics=2000', 'apps', 'packages'],
    { cwd: workDir },
  );
  const output = `${result.stdout.toString()}${result.stderr.toString()}`;
  flagged = [
    ...new Set(
      [...output.matchAll(/^(\S+):\d+:\d+ plugin /gm)].map(
        (match) => match[1] ?? '',
      ),
    ),
  ].sort();
});

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe('no randomUUID lint rule', () => {
  it('flags every crypto.randomUUID use in apps/web/src outside shared/utils/id.ts, and nothing else', () => {
    expect(flagged).toEqual(expected.sort());
  });

  it('is registered in biome.json', () => {
    expect(config.plugins).toContain('./tooling/biome/no-random-uuid.grit');
  });
});
