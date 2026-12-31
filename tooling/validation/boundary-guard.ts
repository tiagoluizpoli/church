import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ImportResolver, type ResolvedImport } from './boundary-imports';

const REPO_ROOT = resolve(import.meta.dir, '../..');

/** The files the guard checks; each must sit in a folder of folderRules. */
const SOURCE_PATTERN =
  /^(?:apps\/(?:server|web)|(?:packages|libs)\/[^/]+)\/src\/.*\.[cm]?[jt]sx?$/;

interface Kind {
  /** Kinds this kind may import; `*` is anything. Its own owner always may. */
  mayImport: string[];
  /**
   * Package scopes this kind never imports, even a package no folder rule
   * covers: a `libs/` package must stay copyable into another repository.
   */
  neverImports?: string[];
}

const UNIVERSAL = ['library', 'reusable', 'building-blocks'];

/** ADR-0022: paid → Core → shared and libraries; docs/agents/tooling.md. */
const KINDS = {
  'composition-root': { mayImport: ['*'] },
  // Assembles every Module's tables; a table counts against its own Module.
  database: { mayImport: ['*'] },
  paid: { mayImport: ['core', 'server-shared', ...UNIVERSAL, 'database'] },
  // Part of Core, so never paid, but nothing else in Core may import it.
  'separate-core': {
    mayImport: ['core', 'server-shared', ...UNIVERSAL, 'database'],
  },
  core: { mayImport: ['server-shared', ...UNIVERSAL, 'database'] },
  'server-shared': { mayImport: ['server-shared', ...UNIVERSAL, 'database'] },
  library: { mayImport: UNIVERSAL },
  reusable: {
    mayImport: ['reusable', 'building-blocks'],
    neverImports: ['@church/'],
  },
  'building-blocks': { mayImport: [] },
  'web-feature': { mayImport: ['web-shared', ...UNIVERSAL] },
  'web-shared': { mayImport: ['web-shared', ...UNIVERSAL] },
} satisfies Record<string, Kind>;

interface FolderRule {
  folder: RegExp;
  kind: keyof typeof KINDS;
  /** Who owns the files: files of one owner may import each other. */
  owner: string;
}

const LAYERS = '(?:api|application|domain|infrastructure)';

/** Every paid Module, by its folder name; a new one is added here on purpose. */
const PAID_MODULES = ['scheduling'];

/** Core's Modules with a folder of their own: Billing, which owns the Finance role. */
const SEPARATE_CORE_MODULES = ['billing'];
const SEPARATE_CORE = SEPARATE_CORE_MODULES.join('|');

/** Every folder under the web's `features/core/` (ADR-0024). */
const CORE_WEB_AREAS = [
  'account',
  'calendar',
  'church-settings',
  'home',
  'invitations',
  'ministries',
  'notifications',
  'people',
  'public-church',
  'volunteer-transfer',
];

interface FolderRulesInput {
  paidModules: string[];
}

/** First match wins. `$1` in an owner is the folder's own name. */
const folderRules = ({ paidModules }: FolderRulesInput): FolderRule[] => [
  {
    folder: /^apps\/server\/src\/(?:main|scripts)\//,
    kind: 'composition-root',
    owner: 'composition-root',
  },
  {
    folder: new RegExp(`^apps/server/src/modules/core/${LAYERS}/`),
    kind: 'core',
    owner: 'core',
  },
  {
    folder: new RegExp(
      `^apps/server/src/modules/(${paidModules.join('|')})/${LAYERS}/`,
    ),
    kind: 'paid',
    owner: '$1',
  },
  {
    folder: new RegExp(
      `^apps/server/src/modules/(${SEPARATE_CORE})/${LAYERS}/`,
    ),
    kind: 'separate-core',
    owner: '$1',
  },
  {
    folder: new RegExp(`^apps/server/src/shared/${LAYERS}/`),
    kind: 'server-shared',
    owner: 'server-shared',
  },
  {
    folder: /^packages\/auth\/src\//,
    kind: 'core',
    owner: 'core',
  },
  {
    folder:
      /^packages\/db\/src\/schema\/(?:core|notifications|email|permissions|timed-work)\//,
    kind: 'core',
    owner: 'core',
  },
  {
    folder: new RegExp(`^packages/db/src/schema/(${paidModules.join('|')})/`),
    kind: 'paid',
    owner: '$1',
  },
  {
    folder: new RegExp(`^packages/db/src/schema/(${SEPARATE_CORE})/`),
    kind: 'separate-core',
    owner: '$1',
  },
  {
    folder:
      /^packages\/db\/src\/(?:schema\/index\.ts$|(?:schemas|scripts)\/|[^/]+$)/,
    kind: 'database',
    owner: 'database',
  },
  {
    folder: /^packages\/(app-config|domain-rules|env|i18n)\/src\//,
    kind: 'library',
    owner: '$1',
  },
  {
    folder: /^libs\/building-blocks\/src\//,
    kind: 'building-blocks',
    owner: 'building-blocks',
  },
  { folder: /^libs\/([^/]+)\/src\//, kind: 'reusable', owner: '$1' },
  {
    folder:
      /^apps\/web\/src\/(?:main\.tsx$|routeTree\.gen\.ts$|routes\/|components\/app-shell[.-])/,
    kind: 'composition-root',
    owner: 'web-root',
  },
  {
    folder: new RegExp(
      `^apps/web/src/features/core/(${CORE_WEB_AREAS.join('|')})/`,
    ),
    kind: 'web-feature',
    owner: 'web-core-$1',
  },
  {
    folder: new RegExp(
      `^apps/web/src/features/(${[...paidModules, ...SEPARATE_CORE_MODULES].join('|')})/`,
    ),
    kind: 'web-feature',
    owner: 'web-$1',
  },
  {
    folder:
      /^apps\/web\/src\/(?:(?:components|hooks|infrastructure|lib|shared|utils)\/|(?:default-locale-strategy|entry-stylesheet\.d|locale-init)\.ts$)/,
    kind: 'web-shared',
    owner: 'web-shared',
  },
];

/**
 * The one standing allowance: an import between two schema files is a foreign
 * key, which keeps the data consistent (#1537). Any other file importing
 * another Module's table still crosses.
 */
const FOREIGN_KEY_FOLDER = 'packages/db/src/schema/';

const MANIFEST_PATTERN = /^libs\/[^/]+\/package\.json$/;

interface Owner {
  kind: keyof typeof KINDS;
  owner: string;
}

interface OwnerOfInput {
  path: string;
  rules: FolderRule[];
}

function ownerOf({ path, rules }: OwnerOfInput): Owner | null {
  for (const { folder, kind, owner } of rules) {
    const match = folder.exec(path);
    if (match) return { kind, owner: owner.replace('$1', match[1] ?? '') };
  }
  return null;
}

export interface CheckBoundariesInput {
  /** The directory the paths are relative to. */
  root: string;
  /** Candidate paths; the guard picks the source files and manifests. */
  paths: string[];
  /** The paid Modules' folder names; the repository's own by default. */
  paidModules?: string[];
}

const DEPENDENCY_LISTS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

/** No dependency list of a `libs/` manifest names a scope its kind never imports. */
function checkManifests({ root, paths }: CheckBoundariesInput): string[] {
  const { neverImports } = KINDS.reusable;
  return paths
    .filter((path) => MANIFEST_PATTERN.test(path))
    .flatMap((path) => {
      const manifest = JSON.parse(
        readFileSync(join(root, path), 'utf8'),
      ) as Partial<
        Record<(typeof DEPENDENCY_LISTS)[number], Record<string, string>>
      >;
      return DEPENDENCY_LISTS.flatMap((list) =>
        Object.keys(manifest[list] ?? {}).flatMap((name) => {
          const scope = neverImports.find((prefix) => name.startsWith(prefix));
          return scope === undefined
            ? []
            : [
                `${path}: ${list} names ${name}; reusable code never imports ${scope}*`,
              ];
        }),
      );
    });
}

const describeTarget = ({ path, table }: ResolvedImport) =>
  table === undefined ? path : `@church/db#${table}`;

function allowedText({ mayImport }: Kind): string {
  return mayImport.length === 0
    ? 'may import nothing'
    : `may import only ${mayImport.join(', ')}`;
}

interface FindCrossingInput {
  path: string;
  importer: Owner;
  imported: ResolvedImport;
  rules: FolderRule[];
}

/** Why `path` may not import `imported`; null when it may. */
function findCrossing({
  path,
  importer,
  imported,
  rules,
}: FindCrossingInput): string | null {
  const { kind: kindName, owner } = importer;
  const kind: Kind = KINDS[kindName];
  const { specifier } = imported;
  const target = ownerOf({ path: imported.path, rules });
  const isForeignKey =
    path.startsWith(FOREIGN_KEY_FOLDER) &&
    imported.path.startsWith(FOREIGN_KEY_FOLDER);
  if (
    target &&
    !isForeignKey &&
    target.owner !== owner &&
    !kind.mayImport.includes(target.kind)
  ) {
    return `${path}: imports ${describeTarget(imported)} across a boundary (${owner} (${kindName}) → ${target.owner} (${target.kind})); ${kindName} code ${allowedText(kind)}`;
  }
  const scope = kind.neverImports?.find((prefix) =>
    specifier.startsWith(prefix),
  );
  if (scope !== undefined) {
    return `${path}: imports ${specifier}; ${kindName} code never imports ${scope}*`;
  }
  // A kind that imports nothing takes no package, npm or workspace; Node
  // built-ins are the platform, not a package.
  const isPackage =
    !specifier.startsWith('.') && !specifier.startsWith('node:');
  return kind.mayImport.length === 0 && isPackage
    ? `${path}: imports ${specifier}; ${kindName} code ${allowedText(kind)}`
    : null;
}

/** Every source file sits in a known folder, and its folder decides what it may import. */
export function checkBoundaries({
  root,
  paths,
  paidModules = PAID_MODULES,
}: CheckBoundariesInput): string[] {
  const rules = folderRules({ paidModules });
  const misfiled: string[] = [];
  const crossings = new Set<string>();
  const resolver = new ImportResolver({ root });
  for (const path of paths.filter((path) => SOURCE_PATTERN.test(path))) {
    const importer = ownerOf({ path, rules });
    if (!importer) {
      misfiled.push(
        `${path}: outside the folders the boundary guard knows; file it under a Module, a shared folder or the wiring. A new Module goes in PAID_MODULES, or in SEPARATE_CORE_MODULES if it is part of Core, and a new Core web area in CORE_WEB_AREAS, all in tooling/validation/boundary-guard.ts (docs/agents/tooling.md#boundary-guard)`,
      );
      continue;
    }
    const { mayImport }: Kind = KINDS[importer.kind];
    if (mayImport.includes('*')) continue;
    for (const imported of resolver.importsOf(path)) {
      const crossing = findCrossing({ path, importer, imported, rules });
      if (crossing) crossings.add(crossing);
    }
  }
  return [...misfiled, ...checkManifests({ root, paths }), ...crossings];
}

function readRepositoryPaths(): string[] {
  return execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((path) => path && existsSync(resolve(REPO_ROOT, path)));
}

if (import.meta.main) {
  const failures = checkBoundaries({
    root: REPO_ROOT,
    paths: readRepositoryPaths(),
  });
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
