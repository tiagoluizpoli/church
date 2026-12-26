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
 * Keeps `@ucast/*` in the one file that turns permission conditions into SQL,
 * across Biome upgrades (spec #1543): runs the real GritQL rule, beside the
 * repository's own per-folder settings, against fixture files laid out at
 * repo-shaped paths.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const RULE_PATH = join(REPO_ROOT, 'tooling/biome/no-ucast-import.grit');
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
    "import { FieldCondition } from '@ucast/core';\nexport const x = FieldCondition;\n",
  'double-quotes':
    'import { FieldCondition } from "@ucast/core";\nexport const x = FieldCondition;\n',
  namespace: "import * as ucast from '@ucast/core';\nexport const x = ucast;\n",
  default: "import ucast from '@ucast/core';\nexport const x = ucast;\n",
  'side-effect': "import '@ucast/core';\n",
  'import-type':
    "import type { Condition } from '@ucast/core';\nexport type X = Condition;\n",
  'inline-type':
    "import { type Condition } from '@ucast/core';\nexport type X = Condition;\n",
  'type-query':
    "export type X = import('@ucast/core').Condition;\nexport const x = 1;\n",
  reexport: "export { buildOr } from '@ucast/core';\n",
  'reexport-type': "export type { Condition } from '@ucast/core';\n",
  'reexport-all': "export * from '@ucast/core';\n",
  subpath:
    "import { createDrizzleInterpreter } from '@ucast/sql/drizzle-orm/v0.x';\nexport const x = createDrizzleInterpreter;\n",
  'other-package':
    "import { guard } from '@ucast/mongo2js';\nexport const x = guard;\n",
  dynamic: "export const x = () => import('@ucast/core');\n",
  'dynamic-template': 'export const x = () => import(`@ucast/core`);\n',
  require: "export const x = require('@ucast/core');\n",
  'import-require': "import x = require('@ucast/core');\nexport { x };\n",
  mock: "vi.mock('@ucast/core');\n",
};

const ALLOWED: Record<string, string> = {
  library:
    "import { PermissionCatalog } from '@lunalabs/permissions';\nexport const x = PermissionCatalog;\n",
  lookalike: "import { x as y } from '@ucastle/core';\nexport const x = y;\n",
  mention:
    "// The conditions live in @ucast/core.\nexport const x = 'uses @ucast/core';\n",
};

const BANNED_ROOTS = [
  'apps/server/src/modules/core/api',
  'apps/server/src/modules/core/application',
  'apps/server/src/modules/core/domain',
  'apps/server/src/modules/core/infrastructure',
  'apps/server/src/modules/core/infrastructure/repositories',
  'apps/server/src/modules/scheduling/domain',
  'apps/server/src/modules/scheduling/infrastructure/repositories',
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
  'libs/permissions/src',
  'libs/permissions/tests',
  'libs/time/src',
  'packages/auth/src',
  'packages/db/src/schema/core',
  'tooling/validation',
];
const ONLY_FILE =
  'apps/server/src/modules/core/infrastructure/repositories/permission-filter.ts';
/** Near the allowed file, and not it. */
const NEIGHBOURS = [
  'apps/server/src/modules/core/infrastructure/repositories/permission-filter.types.ts',
  'apps/server/src/modules/core/infrastructure/repositories/my-permission-filter.ts',
  'apps/server/src/modules/scheduling/infrastructure/repositories/permission-filter.ts',
  'apps/server/tests/modules/core/infrastructure/repositories/permission-filter.test.ts',
];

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
// The same source in both, so the allowed file passes for its path alone.
const planted = VIOLATIONS.named ?? '';
fixtures[ONLY_FILE] = planted;
for (const path of NEIGHBOURS) {
  fixtures[path] = planted;
  expected.push(path);
}

let workDir = '';
let flagged: string[] = [];

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), 'no-ucast-import-'));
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

describe('no ucast import lint rule', () => {
  it('flags every form of import outside the one file, and nothing else', () => {
    expect(flagged).toEqual(expected.sort());
  });

  it('is registered in biome.json', () => {
    expect(config.plugins).toContain('./tooling/biome/no-ucast-import.grit');
  });
});
