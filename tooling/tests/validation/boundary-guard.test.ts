import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';
import { checkBoundaries } from '../../validation/boundary-guard';

const PROJECT_FILES = {
  'apps/server/package.json': JSON.stringify({
    name: '@church/server',
    exports: { './*': { default: './src/*.ts' } },
  }),
  'apps/server/tsconfig.json': `{
    // comments are allowed in a tsconfig
    "compilerOptions": { "paths": { "@/tests/*": ["./tests/*"], "@/*": ["./src/*"] } }
  }`,
  'apps/web/package.json': JSON.stringify({ name: '@church/web' }),
  'apps/web/tsconfig.json': JSON.stringify({
    compilerOptions: { paths: { '@/*': ['./src/*'] } },
  }),
  'libs/time/package.json': JSON.stringify({
    name: '@lunalabs/time',
    exports: { '.': './src/index.ts', './now': './src/now.ts' },
  }),
  'libs/time/src/index.ts': "export * from './now';\n",
  'libs/time/src/now.ts': 'export const now = () => 0;\n',
  'libs/building-blocks/package.json': JSON.stringify({
    name: '@lunalabs/building-blocks',
    exports: { '.': './src/index.ts', './*': './src/*.ts' },
  }),
  'libs/building-blocks/src/index.ts': 'export class Entity {}\n',
  'packages/db/package.json': JSON.stringify({
    name: '@church/db',
    exports: { '.': './src/index.ts', './schema': './src/schema/index.ts' },
  }),
  'packages/db/src/index.ts':
    "export * from './client';\nexport * from './schema';\n",
  'packages/db/src/client.ts':
    "import * as schema from './schema';\nexport const db = { schema };\n",
  'packages/db/src/schema/index.ts':
    "export * from './core/church';\nexport * from './scheduling/planning';\n",
  'packages/db/src/schema/core/church.ts':
    'export const church = {};\nexport const ministry = {};\n',
  'packages/db/src/schema/scheduling/planning.ts':
    'export const cycle = {};\nexport const eventTemplate = {};\n',
};

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true });
});

function writeTree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'boundary-guard-test-'));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

function check({ files }: { files: Record<string, string> }) {
  const tree = { ...PROJECT_FILES, ...files };
  return checkBoundaries({
    root: writeTree(tree),
    paths: Object.keys(tree),
    // A second paid Module, so paid → paid is held before Kids exists.
    paidModules: ['scheduling', 'kids'],
  });
}

const CORE_ALLOWED =
  'core code may import only server-shared, library, reusable, building-blocks, database';

const PAID_ALLOWED =
  'paid code may import only core, server-shared, library, reusable, building-blocks, database';

const SEPARATE_CORE_ALLOWED =
  'separate-core code may import only core, server-shared, library, reusable, building-blocks, database';

const crossing = (
  importer: string,
  target: string,
  direction: string,
  allowed: string,
) =>
  `${importer}: imports ${target} across a boundary (${direction}); ${allowed}`;

describe('boundary guard folders', () => {
  it.each([
    { path: 'apps/server/src/loose.ts' },
    { path: 'apps/server/src/application/db-church-manager.ts' },
    { path: 'apps/server/src/modules/loose.ts' },
    { path: 'apps/server/src/modules/core/loose.ts' },
    { path: 'apps/server/src/modules/core/utils/church.ts' },
    { path: 'apps/server/src/shared/utils/church.ts' },
    { path: 'apps/web/src/loose.ts' },
    { path: 'apps/web/src/features/loose.ts' },
    { path: 'apps/web/src/features/core/loose.ts' },
    { path: 'packages/db/src/schema/loose.ts' },
    { path: 'packages/db/src/stray/loose.ts' },
    { path: 'packages/stray/src/loose.ts' },
    // A misspelled or unlisted Module or area is not a new one (#1707).
    { path: 'apps/server/src/modules/schedulng/domain/shift.ts' },
    { path: 'apps/server/src/modules/scheduling-old/domain/shift.ts' },
    { path: 'apps/web/src/features/schedulng/board.ts' },
    { path: 'apps/web/src/features/people/person.ts' },
    { path: 'apps/web/src/features/core/peple/person.ts' },
    { path: 'apps/web/src/features/core/scheduling/board.ts' },
    { path: 'packages/db/src/schema/schedulng/planning.ts' },
  ])('fails $path, outside the known folders', ({ path }) => {
    expect(check({ files: { [path]: 'export {};\n' } })).toEqual([
      `${path}: outside the folders the boundary guard knows; file it under a Module, a shared folder or the wiring. A new Module goes in PAID_MODULES, or in SEPARATE_CORE_MODULES if it is part of Core, and a new Core web area in CORE_WEB_AREAS, all in tooling/validation/boundary-guard.ts (docs/agents/tooling.md#boundary-guard)`,
    ]);
  });

  it.each([
    { path: 'apps/server/src/modules/scheduling/domain/shift.ts' },
    { path: 'apps/server/src/modules/billing/domain/bill.ts' },
    { path: 'apps/web/src/features/scheduling/board.ts' },
    { path: 'apps/web/src/features/scheduling/volunteers/home.ts' },
    { path: 'packages/db/src/schema/scheduling/cycle.ts' },
    { path: 'packages/db/src/schema/permissions/access-grants.ts' },
    ...[
      'calendar',
      'church-settings',
      'home',
      'invitations',
      'ministries',
      'notifications',
      'people',
      'public-church',
      'volunteer-transfer',
    ].map((area) => ({ path: `apps/web/src/features/core/${area}/area.ts` })),
  ])('knows $path without being told', ({ path }) => {
    const files = { ...PROJECT_FILES, [path]: 'export {};\n' };
    expect(
      checkBoundaries({ root: writeTree(files), paths: Object.keys(files) }),
    ).toEqual([]);
  });

  it('keeps the grant table from code that knows no Church', () => {
    const path = 'apps/server/src/shared/infrastructure/grants.ts';
    const files = {
      'packages/db/src/schema/permissions/access-grants.ts':
        'export const accessGrant = {};\n',
      'packages/db/src/schema/index.ts':
        "export * from './permissions/access-grants';\n",
      [path]: "import { accessGrant } from '@church/db';\n",
    };
    expect(check({ files })).toEqual([
      expect.stringContaining(
        'across a boundary (server-shared (server-shared) → core (core))',
      ),
    ]);
  });
});

/** One file of each kind, and two of the kinds whose files never mix. */
const SAMPLES = {
  wiring: 'apps/server/src/main/container.ts',
  script: 'apps/server/src/scripts/operator.ts',
  core: 'apps/server/src/modules/core/domain/ministry.ts',
  scheduling: 'apps/server/src/modules/scheduling/domain/shift.ts',
  kids: 'apps/server/src/modules/kids/domain/room.ts',
  serverShared: 'apps/server/src/shared/domain/cursor.ts',
  auth: 'packages/auth/src/auth.ts',
  database: 'packages/db/src/pool.ts',
  library: 'packages/env/src/index.ts',
  reusable: 'libs/mailer/src/send.ts',
  otherReusable: 'libs/time/src/zone.ts',
  buildingBlocks: 'libs/building-blocks/src/entity.ts',
  route: 'apps/web/src/routes/app.tsx',
  webMain: 'apps/web/src/main.tsx',
  appShell: 'apps/web/src/components/app-shell.tsx',
  people: 'apps/web/src/features/core/people/person.ts',
  home: 'apps/web/src/features/core/home/home.ts',
  webScheduling: 'apps/web/src/features/scheduling/board.ts',
  webKids: 'apps/web/src/features/kids/room.ts',
  webShared: 'apps/web/src/shared/utils/label.ts',
} as const;

type Sample = keyof typeof SAMPLES;

const WIRING: Sample[] = ['wiring', 'script'];
const WEB_WIRING: Sample[] = ['route', 'webMain', 'appShell'];
const FEATURES: Sample[] = ['people', 'home', 'webScheduling', 'webKids'];
const WEB: Sample[] = [...WEB_WIRING, ...FEATURES, 'webShared'];
const SERVER: Sample[] = [
  ...WIRING,
  'core',
  'scheduling',
  'kids',
  'serverShared',
  'auth',
  'database',
];

/** What each file may not import; everything else in SAMPLES it may. */
const FORBIDDEN: Record<Sample, Sample[]> = {
  wiring: [],
  script: [],
  route: [],
  webMain: [],
  appShell: [],
  database: [],
  scheduling: [...WIRING, ...WEB, 'kids'],
  kids: [...WIRING, ...WEB, 'scheduling'],
  core: [...WIRING, ...WEB, 'scheduling', 'kids'],
  auth: [...WIRING, ...WEB, 'scheduling', 'kids'],
  serverShared: [...WIRING, ...WEB, 'core', 'auth', 'scheduling', 'kids'],
  library: [...SERVER, ...WEB],
  reusable: [...SERVER, ...WEB, 'library'],
  otherReusable: [...SERVER, ...WEB, 'library'],
  buildingBlocks: [...SERVER, ...WEB, 'library', 'reusable', 'otherReusable'],
  people: [...SERVER, ...WEB_WIRING, 'home', 'webScheduling', 'webKids'],
  home: [...SERVER, ...WEB_WIRING, 'people', 'webScheduling', 'webKids'],
  webScheduling: [...SERVER, ...WEB_WIRING, 'people', 'home', 'webKids'],
  webKids: [...SERVER, ...WEB_WIRING, 'people', 'home', 'webScheduling'],
  webShared: [...SERVER, ...WEB_WIRING, ...FEATURES],
};

const samples = Object.keys(SAMPLES) as Sample[];
const sampleFiles = Object.fromEntries(
  samples.map((sample) => [SAMPLES[sample], 'export const value = 1;\n']),
);

describe('boundary guard directions', () => {
  it.each(samples)('holds what %s may import', (importer) => {
    const path = SAMPLES[importer];
    const targets = samples.filter((target) => target !== importer);
    const source = targets
      .map((target) => {
        const specifier = relative(dirname(path), SAMPLES[target]);
        const local = specifier.startsWith('.') ? specifier : `./${specifier}`;
        return `import '${local.replace(/\.tsx?$/, '')}';\n`;
      })
      .join('');

    const failures = check({ files: { ...sampleFiles, [path]: source } });

    const caught = targets.filter((target) =>
      failures.some((failure) =>
        failure.startsWith(
          `${path}: imports ${SAMPLES[target]} across a boundary`,
        ),
      ),
    );
    expect(caught.toSorted()).toEqual(FORBIDDEN[importer].toSorted());
    expect(failures).toHaveLength(FORBIDDEN[importer].length);
  });

  it('keeps a Core area and a paid Module of the same name apart', () => {
    const area = 'apps/web/src/features/core/people/person.ts';
    const module = 'apps/web/src/features/people/badge.ts';
    const files = {
      ...PROJECT_FILES,
      [area]:
        "import { badge } from '@/features/people/badge';\nexport const person = badge;\n",
      [module]:
        "import { person } from '@/features/core/people/person';\nexport const badge = person;\n",
    };
    const allowed =
      'web-feature code may import only web-shared, library, reusable, building-blocks';
    expect(
      checkBoundaries({
        root: writeTree(files),
        paths: Object.keys(files),
        paidModules: ['scheduling', 'people'],
      }),
    ).toEqual([
      crossing(
        area,
        module,
        'web-core-people (web-feature) → web-people (web-feature)',
        allowed,
      ),
      crossing(
        module,
        area,
        'web-people (web-feature) → web-core-people (web-feature)',
        allowed,
      ),
    ]);
  });

  it('names both sides and what is allowed', () => {
    const importer = 'apps/server/src/modules/core/domain/home.ts';
    expect(
      check({
        files: {
          ...sampleFiles,
          [importer]:
            "import { value } from '@/modules/scheduling/domain/shift';\nexport const used = value;\n",
        },
      }),
    ).toEqual([
      crossing(
        importer,
        SAMPLES.scheduling,
        'core (core) → scheduling (paid)',
        CORE_ALLOWED,
      ),
    ]);
  });
});

describe('boundary guard for Billing', () => {
  const billing =
    'apps/server/src/modules/billing/domain/permissions/billing-permissions.ts';

  // With the repository's own list of paid Modules, not this file's.
  const checkOwn = (files: Record<string, string>) => {
    const tree = { ...PROJECT_FILES, ...sampleFiles, ...files };
    const paths = Object.keys(tree).filter(
      (path) => path !== SAMPLES.kids && path !== SAMPLES.webKids,
    );
    return checkBoundaries({ root: writeTree(tree), paths });
  };
  const importing = (specifier: string) =>
    `import { value } from '${specifier}';\nexport const used = value;\n`;

  it('may import Core', () => {
    expect(
      checkOwn({ [billing]: importing('@/modules/core/domain/ministry') }),
    ).toEqual([]);
  });

  it('never imports Volunteer Scheduling', () => {
    expect(
      checkOwn({ [billing]: importing('@/modules/scheduling/domain/shift') }),
    ).toEqual([
      crossing(
        billing,
        SAMPLES.scheduling,
        'billing (separate-core) → scheduling (paid)',
        SEPARATE_CORE_ALLOWED,
      ),
    ]);
  });

  it.each([
    {
      importer: SAMPLES.core,
      direction: 'core (core) → billing (separate-core)',
      allowed: CORE_ALLOWED,
    },
    {
      importer: SAMPLES.scheduling,
      direction: 'scheduling (paid) → billing (separate-core)',
      allowed: PAID_ALLOWED,
    },
  ])('is never imported: $direction', ({ importer, direction, allowed }) => {
    const specifier =
      '@/modules/billing/domain/permissions/billing-permissions';
    expect(
      checkOwn({
        [billing]: 'export const value = 1;\n',
        [importer]: importing(specifier),
      }),
    ).toEqual([crossing(importer, billing, direction, allowed)]);
  });
});

describe('boundary guard rules', () => {
  it.each([
    { name: 'an npm package', specifier: 'zod' },
    { name: 'its own package by name', specifier: '@lunalabs/building-blocks' },
  ])('fails building blocks importing $name', ({ specifier }) => {
    const importer = 'libs/building-blocks/src/entity.ts';
    expect(
      check({
        files: {
          [importer]: `import { value } from '${specifier}';\nexport const used = value;\n`,
        },
      }),
    ).toEqual([
      `${importer}: imports ${specifier}; building-blocks code may import nothing`,
    ]);
  });

  it('passes building blocks importing a relative file or a Node built-in', () => {
    expect(
      check({
        files: {
          'libs/building-blocks/src/entity.ts':
            "import { randomUUID } from 'node:crypto';\nimport { Entity } from './index';\nexport const used = [Entity, randomUUID];\n",
        },
      }),
    ).toEqual([]);
  });

  it.each([
    { name: 'a package no folder rule covers', specifier: '@church/config' },
    { name: 'a package that is not installed', specifier: '@church/ui/button' },
  ])('fails a libs/ package importing $name', ({ specifier }) => {
    const importer = 'libs/mailer/src/send.ts';
    expect(
      check({
        files: {
          'packages/config/package.json': JSON.stringify({
            name: '@church/config',
          }),
          [importer]: `import { value } from '${specifier}';\nexport const used = value;\n`,
        },
      }),
    ).toEqual([
      `${importer}: imports ${specifier}; reusable code never imports @church/*`,
    ]);
  });

  it('passes a libs/ package importing another libs/ package, building blocks and npm', () => {
    expect(
      check({
        files: {
          'libs/mailer/src/send.ts': `import { z } from 'zod';
import { now } from '@lunalabs/time';
import { Entity } from '@lunalabs/building-blocks';
import { sent } from './sent';
export const send = [z, now, Entity, sent];
`,
          'libs/mailer/src/sent.ts': 'export const sent = 1;\n',
          'packages/env/src/index.ts': `import { now } from '@lunalabs/time';
export const env = now;
`,
        },
      }),
    ).toEqual([]);
  });
});

describe('boundary guard manifests', () => {
  it('fails a libs/ manifest that depends on @church/*, in any dependency list', () => {
    expect(
      check({
        files: {
          'libs/mailer/package.json': JSON.stringify({
            name: '@lunalabs/mailer',
            dependencies: { zod: '^4', '@lunalabs/time': 'workspace:*' },
            devDependencies: { '@church/config': 'workspace:*' },
            peerDependencies: { '@church/db': 'workspace:*' },
          }),
        },
      }),
    ).toEqual([
      'libs/mailer/package.json: devDependencies names @church/config; reusable code never imports @church/*',
      'libs/mailer/package.json: peerDependencies names @church/db; reusable code never imports @church/*',
    ]);
  });

  it('passes a manifest outside libs/ that depends on @church/*', () => {
    expect(
      check({
        files: {
          'packages/env/package.json': JSON.stringify({
            name: '@church/env',
            devDependencies: { '@church/config': 'workspace:*' },
          }),
        },
      }),
    ).toEqual([]);
  });
});

describe('boundary guard barrels', () => {
  it('counts a name imported through a barrel against the file that declares it', () => {
    const importer = 'apps/server/src/modules/core/domain/home.ts';
    expect(
      check({
        files: {
          'apps/server/src/main/ids.ts':
            "export * from '../modules/core/domain/ministry-id';\nexport { shiftId as ShiftId } from '../modules/scheduling/domain/shift-id';\n",
          'apps/server/src/modules/core/domain/ministry-id.ts':
            'export type MinistryId = string;\n',
          'apps/server/src/modules/scheduling/domain/shift-id.ts':
            'export type shiftId = string;\n',
          [importer]:
            "import type { MinistryId, ShiftId } from '@/main/ids';\nexport type Ids = [MinistryId, ShiftId];\n",
        },
      }),
    ).toEqual([
      crossing(
        importer,
        'apps/server/src/modules/scheduling/domain/shift-id.ts',
        'core (core) → scheduling (paid)',
        CORE_ALLOWED,
      ),
    ]);
  });
});

describe('boundary guard tables', () => {
  it("counts a table imported from @church/db against the table's Module", () => {
    const importer =
      'apps/server/src/modules/core/infrastructure/church.repository.ts';
    expect(
      check({
        files: {
          [importer]: `import { church, cycle, db } from '@church/db';
import type { eventTemplate } from '@church/db/schema';
export const read = [church, cycle, db];
export type Template = typeof eventTemplate;
`,
        },
      }),
    ).toEqual([
      crossing(
        importer,
        '@church/db#cycle',
        'core (core) → scheduling (paid)',
        CORE_ALLOWED,
      ),
      crossing(
        importer,
        '@church/db#eventTemplate',
        'core (core) → scheduling (paid)',
        CORE_ALLOWED,
      ),
    ]);
  });
});

describe('boundary guard foreign keys', () => {
  it('passes a Core schema file referencing a Scheduling table', () => {
    expect(
      check({
        files: {
          'packages/db/src/schema/core/church.ts': `import { cycle } from '../scheduling/planning';
export const church = { currentCycleId: cycle };
export const ministry = {};
`,
        },
      }),
    ).toEqual([]);
  });

  it("still counts a repository importing another Module's table", () => {
    const importer =
      'apps/server/src/modules/core/infrastructure/cycle.repository.ts';
    expect(
      check({
        files: {
          'packages/db/src/schema/core/church.ts': `import { cycle } from '../scheduling/planning';
export const church = { currentCycleId: cycle };
export const ministry = {};
`,
          [importer]:
            "import { cycle } from '@church/db/schema';\nexport const read = cycle;\n",
        },
      }),
    ).toEqual([
      crossing(
        importer,
        '@church/db#cycle',
        'core (core) → scheduling (paid)',
        CORE_ALLOWED,
      ),
    ]);
  });
});
