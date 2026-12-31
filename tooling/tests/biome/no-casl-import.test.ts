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
 * Keeps CASL inside @lunalabs/permissions across Biome upgrades (spec #1543):
 * runs the real GritQL rule, beside the repository's own per-folder settings,
 * which override a plain restricted-import entry, against fixture files laid
 * out at repo-shaped paths.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const RULE_PATH = join(REPO_ROOT, 'tooling/biome/no-casl-import.grit');
const BIOME_BIN = join(REPO_ROOT, 'node_modules/.bin/biome');

interface BiomeConfig {
  plugins: string[];
  overrides: unknown[];
}

const config = JSON.parse(
  readFileSync(join(REPO_ROOT, 'biome.json'), 'utf8'),
) as BiomeConfig;

const VIOLATIONS: Record<string, string> = {
  named:
    "import { createMongoAbility } from '@casl/ability';\nexport const x = createMongoAbility;\n",
  'double-quotes':
    'import { createMongoAbility } from "@casl/ability";\nexport const x = createMongoAbility;\n',
  namespace: "import * as casl from '@casl/ability';\nexport const x = casl;\n",
  default: "import casl from '@casl/ability';\nexport const x = casl;\n",
  'side-effect': "import '@casl/ability';\n",
  'import-type':
    "import type { MongoAbility } from '@casl/ability';\nexport type X = MongoAbility;\n",
  'inline-type':
    "import { type MongoAbility } from '@casl/ability';\nexport type X = MongoAbility;\n",
  'type-query':
    "export type X = import('@casl/ability').MongoAbility;\nexport const x = 1;\n",
  reexport: "export { subject } from '@casl/ability';\n",
  'reexport-type': "export type { MongoAbility } from '@casl/ability';\n",
  'reexport-all': "export * from '@casl/ability';\n",
  subpath:
    "import { rulesToQuery } from '@casl/ability/extra';\nexport const x = rulesToQuery;\n",
  'other-package':
    "import { Can } from '@casl/react';\nexport const x = Can;\n",
  dynamic: "export const x = () => import('@casl/ability');\n",
  'dynamic-template': 'export const x = () => import(`@casl/ability`);\n',
  require: "export const x = require('@casl/ability');\n",
  'import-require': "import x = require('@casl/ability');\nexport { x };\n",
  mock: "vi.mock('@casl/ability');\n",
};

const ALLOWED: Record<string, string> = {
  library:
    "import { PermissionCatalog } from '@lunalabs/permissions';\nexport const x = PermissionCatalog;\n",
  lookalike:
    "import { x as y } from '@caslike/ability';\nexport const x = y;\n",
  mention:
    "// CASL lives in @casl/ability.\nexport const x = 'uses @casl/ability';\n",
};

const BANNED_ROOTS = [
  'apps/server/src/modules/core/api',
  'apps/server/src/modules/core/application',
  'apps/server/src/modules/core/domain',
  'apps/server/src/modules/core/infrastructure',
  'apps/server/src/modules/scheduling/domain',
  'apps/server/src/modules/billing/domain/permissions',
  'apps/server/src/shared/domain',
  'apps/server/src/main/di',
  'apps/server/src/scripts',
  'apps/server/seeds',
  'apps/server/tests/main',
  'apps/web/src/features/core/people',
  'apps/web/src/shared',
  'apps/web/tests',
  'apps/desktop/src',
  'libs/notifications/src',
  'libs/permissions/tests',
  'libs/time/src',
  'packages/auth/src',
  'packages/db/src/schema/core',
  'tooling/validation',
];
const LIBRARY = 'libs/permissions/src';

const fixtures: Record<string, string> = {};
const expected: string[] = [];
for (const root of BANNED_ROOTS) {
  for (const [name, source] of Object.entries(VIOLATIONS)) {
    const path = `${root}/${name}.ts`;
    fixtures[path] = source;
    expected.push(path);
  }
  for (const [name, source] of Object.entries(ALLOWED)) {
    fixtures[`${root}/${name}.ts`] = source;
  }
}
for (const [name, source] of Object.entries(VIOLATIONS)) {
  fixtures[`${LIBRARY}/${name}.ts`] = source;
}

let workDir = '';
let flagged: string[] = [];

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), 'no-casl-import-'));
  writeFileSync(
    join(workDir, 'biome.json'),
    JSON.stringify({
      plugins: [RULE_PATH],
      formatter: { enabled: false },
      assist: { enabled: false },
      linter: { enabled: true, rules: { recommended: false } },
      overrides: config.overrides,
    }),
  );
  for (const [path, source] of Object.entries(fixtures)) {
    mkdirSync(dirname(join(workDir, path)), { recursive: true });
    writeFileSync(join(workDir, path), source);
  }
  const result = Bun.spawnSync(
    [BIOME_BIN, 'lint', '--max-diagnostics=5000', '.'],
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

describe('no CASL import lint rule', () => {
  it('flags every form of import outside the library, and nothing else', () => {
    expect(flagged).toEqual(expected.sort());
  });

  it('is registered in biome.json', () => {
    expect(config.plugins).toContain('./tooling/biome/no-casl-import.grit');
  });
});
