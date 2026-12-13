import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';
import {
  BOUNDARY_BASELINE_PATH,
  BOUNDARY_MAP_PATH,
  type BoundaryBaseline,
  type BoundaryMap,
  checkBoundaries,
} from '../../validation/boundary-guard';

const MAP: BoundaryMap = {
  sources: [
    'apps/server/src/**',
    'apps/web/src/**',
    'packages/*/src/**',
    'libs/*/src/**',
  ],
  kinds: {
    'composition-root': { description: 'wiring', mayImport: ['*'] },
    database: { description: 'db plumbing', mayImport: ['*'] },
    paid: {
      description: 'paid Module',
      mayImport: [
        'core',
        'supporting',
        'library',
        'reusable',
        'building-blocks',
        'database',
      ],
    },
    core: {
      description: 'Core',
      mayImport: [
        'supporting',
        'library',
        'reusable',
        'building-blocks',
        'database',
      ],
    },
    supporting: {
      description: 'Supporting Module',
      mayImport: [
        'supporting',
        'library',
        'reusable',
        'building-blocks',
        'database',
      ],
    },
    library: {
      description: 'library',
      mayImport: ['library', 'reusable', 'building-blocks'],
    },
    reusable: {
      description: 'reusable package',
      mayImport: ['reusable', 'building-blocks'],
      neverImports: ['@church/'],
    },
    'building-blocks': { description: 'building blocks', mayImport: [] },
    'web-feature': {
      description: 'web feature',
      mayImport: ['web-shared', 'library', 'reusable', 'building-blocks'],
    },
    'web-shared': {
      description: 'shared web code',
      mayImport: ['web-shared', 'library', 'reusable', 'building-blocks'],
    },
  },
  owners: {
    'composition-root': 'composition-root',
    database: 'database',
    core: 'core',
    scheduling: 'paid',
    kids: 'paid',
    notifications: 'supporting',
    email: 'supporting',
    env: 'library',
    time: 'reusable',
    mailer: 'reusable',
    'building-blocks': 'building-blocks',
    'web-root': 'composition-root',
    'web-shared': 'web-shared',
    'web-people': 'web-feature',
    'web-scheduling': 'web-feature',
  },
  manifests: { 'libs/*/package.json': 'reusable' },
  notCrossings: [
    {
      between: 'packages/db/src/schema/**',
      reason: 'foreign keys between tables',
    },
  ],
  entries: {
    'apps/server/src/main/**': 'composition-root',
    'apps/server/src/core/**': 'core',
    'apps/server/src/scheduling/**': 'scheduling',
    'apps/server/src/kids/**': 'kids',
    'apps/server/src/notifications/**': 'notifications',
    'apps/server/src/email/**': 'email',
    'packages/env/src/**': 'env',
    'libs/time/src/**': 'time',
    'libs/mailer/src/**': 'mailer',
    'libs/building-blocks/src/**': 'building-blocks',
    'packages/db/src/*.ts': 'database',
    'packages/db/src/schema/index.ts': 'database',
    'packages/db/src/schema/core/**': 'core',
    'packages/db/src/schema/scheduling/**': 'scheduling',
    'apps/web/src/routes/**': 'web-root',
    'apps/web/src/components/**': 'web-shared',
    'apps/web/src/features/people/**': 'web-people',
    'apps/web/src/features/scheduling/**': 'web-scheduling',
  },
};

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

interface CheckInput {
  files: Record<string, string>;
  map?: BoundaryMap;
  baseline?: BoundaryBaseline;
  baseBaseline?: BoundaryBaseline | null;
}

function check({ files, map = MAP, baseline, baseBaseline }: CheckInput) {
  const tree = { ...PROJECT_FILES, ...files };
  const crossings = baseline ?? { crossings: {} };
  return checkBoundaries({
    root: writeTree(tree),
    paths: Object.keys(tree),
    map,
    baseline: crossings,
    baseBaseline: baseBaseline === undefined ? crossings : baseBaseline,
  });
}

describe('boundary guard map', () => {
  it('passes mapped files that import within their Module', () => {
    expect(
      check({
        files: {
          'apps/server/src/core/church.ts':
            "import { ministry } from './ministry';\nexport const church = ministry;\n",
          'apps/server/src/core/ministry.ts': 'export const ministry = 1;\n',
        },
      }),
    ).toEqual([]);
  });

  it('fails a source file that matches no entry', () => {
    expect(
      check({ files: { 'apps/server/src/stray/loose.ts': 'export {};\n' } }),
    ).toEqual([
      `apps/server/src/stray/loose.ts: matches no entry of ${BOUNDARY_MAP_PATH}; add it to a Module or zone`,
    ]);
  });

  it('fails a source file that matches two entries', () => {
    const map = {
      ...MAP,
      entries: { ...MAP.entries, 'apps/server/src/*/cycle*.ts': 'scheduling' },
    };
    expect(
      check({
        map,
        files: { 'apps/server/src/core/cycle-label.ts': 'export {};\n' },
      }),
    ).toEqual([
      `apps/server/src/core/cycle-label.ts: matches 2 entries of ${BOUNDARY_MAP_PATH} (apps/server/src/core/** → core, apps/server/src/*/cycle*.ts → scheduling); keep one`,
    ]);
  });

  it('fails an entry whose owner is not declared, and an owner of no kind', () => {
    const map = {
      ...MAP,
      owners: { ...MAP.owners, billing: 'premium' },
      entries: { ...MAP.entries, 'apps/server/src/kids/**': 'kidz' },
    };
    expect(check({ map, files: {} })).toEqual([
      `${BOUNDARY_MAP_PATH}: owner "billing" has kind "premium", which kinds does not declare`,
      `${BOUNDARY_MAP_PATH}: entry "apps/server/src/kids/**" names owner "kidz", which owners does not declare`,
    ]);
  });
});

const crossing = (
  importer: string,
  target: string,
  direction: string,
  allowed: string,
) =>
  `${importer}: imports ${target} across a boundary (${direction}); ${allowed}`;

describe('boundary guard rules', () => {
  it.each([
    {
      name: 'a paid Module importing another',
      importer: 'apps/server/src/kids/room.ts',
      specifier: '@/scheduling/shift',
      target: 'apps/server/src/scheduling/shift.ts',
      direction: 'kids (paid) → scheduling (paid)',
      allowed:
        'paid code may import only core, supporting, library, reusable, building-blocks, database',
    },
    {
      name: 'Core importing a paid Module',
      importer: 'apps/server/src/core/home.ts',
      specifier: '../scheduling/shift',
      target: 'apps/server/src/scheduling/shift.ts',
      direction: 'core (core) → scheduling (paid)',
      allowed:
        'core code may import only supporting, library, reusable, building-blocks, database',
    },
    {
      name: 'a Supporting Module importing Core',
      importer: 'apps/server/src/notifications/sink.ts',
      specifier: '@/core/ministry',
      target: 'apps/server/src/core/ministry.ts',
      direction: 'notifications (supporting) → core (core)',
      allowed:
        'supporting code may import only supporting, library, reusable, building-blocks, database',
    },
    {
      name: 'a Supporting Module importing a paid Module',
      importer: 'apps/server/src/notifications/sink.ts',
      specifier: '@/scheduling/shift',
      target: 'apps/server/src/scheduling/shift.ts',
      direction: 'notifications (supporting) → scheduling (paid)',
      allowed:
        'supporting code may import only supporting, library, reusable, building-blocks, database',
    },
    {
      name: 'a Supporting Module importing the composition root',
      importer: 'apps/server/src/notifications/sink.ts',
      specifier: '@/main/container',
      target: 'apps/server/src/main/container.ts',
      direction:
        'notifications (supporting) → composition-root (composition-root)',
      allowed:
        'supporting code may import only supporting, library, reusable, building-blocks, database',
    },
    {
      name: 'a library importing a Module',
      importer: 'packages/env/src/index.ts',
      specifier: '@church/server/core/ministry',
      target: 'apps/server/src/core/ministry.ts',
      direction: 'env (library) → core (core)',
      allowed:
        'library code may import only library, reusable, building-blocks',
    },
    {
      name: 'a libs/ package importing a Module',
      importer: 'libs/time/src/now.ts',
      specifier: '@church/server/core/ministry',
      target: 'apps/server/src/core/ministry.ts',
      direction: 'time (reusable) → core (core)',
      allowed: 'reusable code may import only reusable, building-blocks',
    },
    {
      name: 'a libs/ package importing a library',
      importer: 'libs/mailer/src/send.ts',
      specifier: '@church/env',
      target: 'packages/env/src/index.ts',
      direction: 'mailer (reusable) → env (library)',
      allowed: 'reusable code may import only reusable, building-blocks',
    },
    {
      name: 'building blocks importing a library',
      importer: 'libs/building-blocks/src/entity.ts',
      specifier: '@lunalabs/time/now',
      target: 'libs/time/src/now.ts',
      direction: 'building-blocks (building-blocks) → time (reusable)',
      allowed: 'building-blocks code may import nothing',
    },
  ])('fails $name', ({ importer, specifier, target, direction, allowed }) => {
    expect(
      check({
        files: {
          'apps/server/src/scheduling/shift.ts': 'export const shift = 1;\n',
          'apps/server/src/core/ministry.ts': 'export const ministry = 1;\n',
          'apps/server/src/main/container.ts': 'export const container = 1;\n',
          'packages/env/package.json': JSON.stringify({
            name: '@church/env',
            exports: { '.': './src/index.ts' },
          }),
          'packages/env/src/index.ts': 'export const value = 1;\n',
          [importer]: `import { value } from '${specifier}';\nexport const used = value;\n`,
        },
      }),
    ).toEqual([crossing(importer, target, direction, allowed)]);
  });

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
    { name: 'a package the map does not cover', specifier: '@church/config' },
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

  it('passes imports along the allowed directions and the composition root importing anything', () => {
    expect(
      check({
        files: {
          'apps/server/src/scheduling/shift.ts': `import { ministry } from '@/core/ministry';
import { sink } from '@/notifications/sink';
import { now } from '@lunalabs/time';
import { Entity } from '@lunalabs/building-blocks/entity';
import { db } from '@church/db';
export const shift = [ministry, sink, now, Entity, db];
`,
          'apps/server/src/core/ministry.ts': `import { sink } from '../notifications/sink';
export const ministry = sink;
`,
          'apps/server/src/notifications/sink.ts': `import { send } from '@/email/send';
export const sink = send;
`,
          'apps/server/src/email/send.ts': 'export const send = 1;\n',
          'libs/building-blocks/src/entity.ts': 'export class Entity {}\n',
          'apps/server/src/main/container.ts': `import { shift } from '@/scheduling/shift';
import { room } from '@/kids/room';
import { ministry } from '@/core/ministry';
export const container = [shift, room, ministry];
`,
          'apps/server/src/kids/room.ts': 'export const room = 1;\n',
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

describe('boundary guard web rules', () => {
  const webFiles = {
    'apps/web/src/features/scheduling/query-keys.ts':
      'export const keys = 1;\n',
    'apps/web/src/features/people/people-page.tsx':
      'export const PeoplePage = () => null;\n',
    'apps/web/src/components/row-actions.tsx':
      'export const RowActions = () => null;\n',
  };

  it.each([
    {
      name: 'a web feature importing another feature',
      importer: 'apps/web/src/features/people/use-person.ts',
      specifier: '@/features/scheduling/query-keys',
      target: 'apps/web/src/features/scheduling/query-keys.ts',
      direction: 'web-people (web-feature) → web-scheduling (web-feature)',
      allowed:
        'web-feature code may import only web-shared, library, reusable, building-blocks',
    },
    {
      name: 'shared web code importing a feature',
      importer: 'apps/web/src/components/person-chip.tsx',
      specifier: '../features/people/people-page',
      target: 'apps/web/src/features/people/people-page.tsx',
      direction: 'web-shared (web-shared) → web-people (web-feature)',
      allowed:
        'web-shared code may import only web-shared, library, reusable, building-blocks',
    },
    {
      name: 'a web feature importing a route',
      importer: 'apps/web/src/features/people/use-person.ts',
      specifier: '@/routes/app',
      target: 'apps/web/src/routes/app.tsx',
      direction: 'web-people (web-feature) → web-root (composition-root)',
      allowed:
        'web-feature code may import only web-shared, library, reusable, building-blocks',
    },
  ])('fails $name', ({ importer, specifier, target, direction, allowed }) => {
    expect(
      check({
        files: {
          ...webFiles,
          'apps/web/src/routes/app.tsx': 'export const Route = 1;\n',
          [importer]: `import { value } from '${specifier}';\nexport const used = value;\n`,
        },
      }),
    ).toEqual([crossing(importer, target, direction, allowed)]);
  });

  it('passes a route importing features and features importing shared code', () => {
    expect(
      check({
        files: {
          ...webFiles,
          'apps/web/src/features/people/person-row.tsx': `import { RowActions } from '@/components/row-actions';
import { now } from '@lunalabs/time';
export const PersonRow = [RowActions, now];
`,
          'apps/web/src/routes/app.tsx': `import { PeoplePage } from '@/features/people/people-page';
import { keys } from '../features/scheduling/query-keys';
import { RowActions } from '@/components/row-actions';
export const Route = [PeoplePage, keys, RowActions];
`,
        },
      }),
    ).toEqual([]);
  });
});

describe('boundary guard barrels', () => {
  it('counts a name imported through a barrel against the file that declares it', () => {
    const importer = 'apps/server/src/core/home.ts';
    expect(
      check({
        files: {
          'apps/server/src/main/ids.ts':
            "export * from '../core/ministry-id';\nexport { shiftId as ShiftId } from '../scheduling/shift-id';\n",
          'apps/server/src/core/ministry-id.ts':
            'export type MinistryId = string;\n',
          'apps/server/src/scheduling/shift-id.ts':
            'export type shiftId = string;\n',
          [importer]:
            "import type { MinistryId, ShiftId } from '../main/ids';\nexport type Ids = [MinistryId, ShiftId];\n",
        },
      }),
    ).toEqual([
      crossing(
        importer,
        'apps/server/src/scheduling/shift-id.ts',
        'core (core) → scheduling (paid)',
        'core code may import only supporting, library, reusable, building-blocks, database',
      ),
    ]);
  });
});

describe('boundary guard tables', () => {
  it("counts a table imported from @church/db against the table's Module", () => {
    const importer = 'apps/server/src/core/church.repository.ts';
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
        'core code may import only supporting, library, reusable, building-blocks, database',
      ),
      crossing(
        importer,
        '@church/db#eventTemplate',
        'core (core) → scheduling (paid)',
        'core code may import only supporting, library, reusable, building-blocks, database',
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
    const importer = 'apps/server/src/core/cycle.repository.ts';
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
        'core code may import only supporting, library, reusable, building-blocks, database',
      ),
    ]);
  });
});

describe('boundary guard baseline', () => {
  const HOME = 'apps/server/src/core/home.ts';
  const SHIFT = 'apps/server/src/scheduling/shift.ts';
  const CARD = 'apps/server/src/core/card.ts';
  const homeFiles = {
    [SHIFT]: 'export const shift = 1;\n',
    [HOME]:
      "import { shift } from '@/scheduling/shift';\nexport const home = shift;\n",
  };
  const listed: BoundaryBaseline = { crossings: { [HOME]: [SHIFT] } };

  it('passes a crossing the baseline lists', () => {
    expect(check({ files: homeFiles, baseline: listed })).toEqual([]);
  });

  it('passes a file this branch touched whose crossing is listed', () => {
    expect(
      check({
        files: {
          ...homeFiles,
          [HOME]: `import { shift } from '@/scheduling/shift';
import { ministry } from './ministry';
export const home = [shift, ministry];
`,
          'apps/server/src/core/ministry.ts': 'export const ministry = 1;\n',
        },
        baseline: listed,
      }),
    ).toEqual([]);
  });

  it('fails a new crossing beside listed ones', () => {
    expect(
      check({
        files: {
          ...homeFiles,
          [CARD]:
            "import { shift } from '../scheduling/shift';\nexport const card = shift;\n",
        },
        baseline: listed,
      }),
    ).toEqual([
      crossing(
        CARD,
        SHIFT,
        'core (core) → scheduling (paid)',
        'core code may import only supporting, library, reusable, building-blocks, database',
      ),
    ]);
  });

  it('fails a stale entry: a listed crossing that no longer exists', () => {
    expect(
      check({
        files: { ...homeFiles, [CARD]: 'export const card = 1;\n' },
        baseline: { crossings: { [HOME]: [SHIFT], [CARD]: [SHIFT] } },
      }),
    ).toEqual([
      `${BOUNDARY_BASELINE_PATH}: ${CARD} → ${SHIFT} is no longer a crossing; remove the entry`,
    ]);
  });

  it('fails an entry added since the merge base, even for a real crossing', () => {
    expect(
      check({
        files: homeFiles,
        baseline: listed,
        baseBaseline: { crossings: {} },
      }),
    ).toEqual([
      `${BOUNDARY_BASELINE_PATH}: ${HOME} → ${SHIFT} was added since the merge base; the baseline only shrinks, so remove the crossing instead`,
    ]);
  });

  it('accepts any entry when the merge base has no baseline yet', () => {
    expect(
      check({ files: homeFiles, baseline: listed, baseBaseline: null }),
    ).toEqual([]);
  });
});
