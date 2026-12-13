import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Glob } from 'bun';
import { resolveBase } from './base-commit';
import { ImportResolver, type ResolvedImport } from './boundary-imports';
import { readBaseBaseline } from './web-types-guard';

const REPO_ROOT = resolve(import.meta.dir, '../..');

export const BOUNDARY_MAP_PATH = 'tooling/validation/boundary-map.json';
export const BOUNDARY_BASELINE_PATH =
  'tooling/validation/boundary-baseline.json';

const SOURCE_FILE_PATTERN = /\.(?:[cm]?[jt]sx?)$/;

export interface BoundaryKind {
  description: string;
  /** Kinds this kind may import; `*` is anything. Its own owner always may. */
  mayImport: string[];
  /**
   * Package scopes (`@church/`) this kind never imports, even one the map does
   * not cover: a `libs/` package must stay copyable into another repository.
   */
  neverImports?: string[];
}

/**
 * The file-to-Module map (#1536): every source file matches exactly one entry,
 * which names its owner (a Module or a zone); the owner's kind says what it
 * may import.
 */
export interface BoundaryMap {
  /** Globs of the files the guard checks. */
  sources: string[];
  kinds: Record<string, BoundaryKind>;
  /** Owner (Module or zone) → its kind. */
  owners: Record<string, string>;
  /** Glob → owner. */
  entries: Record<string, string>;
  /**
   * Package manifest glob → kind: no dependency list of a matching
   * `package.json`, devDependencies included, may name a scope the kind
   * never imports.
   */
  manifests?: Record<string, string>;
  /**
   * Imports that are not crossings: one whose importer and imported file both
   * match `between`. Each carries the reason it is allowed.
   */
  notCrossings?: NotCrossing[];
}

export interface NotCrossing {
  between: string;
  reason: string;
}

/** Today's crossings: importing file → imported files and `@church/db#<table>`s. */
export interface BoundaryBaseline {
  crossings: Record<string, string[]>;
}

export interface CheckBoundariesInput {
  /** The directory the paths are relative to. */
  root: string;
  /** Candidate paths; the map's `sources` pick the checked ones. */
  paths: string[];
  map: BoundaryMap;
  baseline: BoundaryBaseline;
  /** The baseline at the merge base; null when it did not exist there. */
  baseBaseline: BoundaryBaseline | null;
}

function compileEntries(map: BoundaryMap) {
  return Object.entries(map.entries).map(([pattern, owner]) => ({
    pattern,
    glob: new Glob(pattern),
    owner,
  }));
}

function checkMapShape({
  kinds,
  owners,
  entries,
  manifests = {},
}: BoundaryMap): string[] {
  const unknownKinds = Object.entries(owners)
    .filter(([, kind]) => !Object.hasOwn(kinds, kind))
    .map(
      ([owner, kind]) =>
        `${BOUNDARY_MAP_PATH}: owner "${owner}" has kind "${kind}", which kinds does not declare`,
    );
  const unknownOwners = Object.entries(entries)
    .filter(([, owner]) => !Object.hasOwn(owners, owner))
    .map(
      ([pattern, owner]) =>
        `${BOUNDARY_MAP_PATH}: entry "${pattern}" names owner "${owner}", which owners does not declare`,
    );
  const unknownManifestKinds = Object.entries(manifests)
    .filter(([, kind]) => !Object.hasOwn(kinds, kind))
    .map(
      ([pattern, kind]) =>
        `${BOUNDARY_MAP_PATH}: manifest "${pattern}" has kind "${kind}", which kinds does not declare`,
    );
  return [...unknownKinds, ...unknownOwners, ...unknownManifestKinds];
}

const DEPENDENCY_LISTS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

interface CheckManifestsInput {
  root: string;
  paths: string[];
  map: BoundaryMap;
}

/** A matching manifest's dependencies, in every list, against its kind's scopes. */
function checkManifests({ root, paths, map }: CheckManifestsInput): string[] {
  const rules = Object.entries(map.manifests ?? {}).map(([pattern, kind]) => ({
    glob: new Glob(pattern),
    kind,
  }));
  return paths.flatMap((path) => {
    const rule = rules.find(({ glob }) => glob.match(path));
    const scopes = rule ? (map.kinds[rule.kind]?.neverImports ?? []) : [];
    if (!rule || scopes.length === 0) return [];
    const manifest = JSON.parse(
      readFileSync(join(root, path), 'utf8'),
    ) as Partial<
      Record<(typeof DEPENDENCY_LISTS)[number], Record<string, string>>
    >;
    return DEPENDENCY_LISTS.flatMap((list) =>
      Object.keys(manifest[list] ?? {}).flatMap((name) => {
        const scope = scopes.find((prefix) => name.startsWith(prefix));
        return scope === undefined
          ? []
          : [
              `${path}: ${list} names ${name}; ${rule.kind} code never imports ${scope}*`,
            ];
      }),
    );
  });
}

interface Crossing {
  importer: string;
  /** The imported file, or `@church/db#<table>`. */
  target: string;
  message: string;
}

const describeTarget = ({ path, table }: ResolvedImport) =>
  table === undefined ? path : `@church/db#${table}`;

function allowedText({ mayImport }: BoundaryKind): string {
  return mayImport.length === 0
    ? 'may import nothing'
    : `may import only ${mayImport.join(', ')}`;
}

interface EntryKeyInput {
  importer: string;
  target: string;
}

const entryKey = ({ importer, target }: EntryKeyInput) =>
  `${importer} → ${target}`;

function baselineKeys({ crossings }: BoundaryBaseline): Set<string> {
  return new Set(
    Object.entries(crossings).flatMap(([importer, targets]) =>
      targets.map((target) => entryKey({ importer, target })),
    ),
  );
}

interface CheckBaselineInput {
  crossings: Crossing[];
  baseline: BoundaryBaseline;
  baseBaseline: BoundaryBaseline | null;
}

/**
 * The shrink-only ratchet: a crossing the baseline does not list fails, a
 * listed crossing that is gone fails, and an entry the merge base lacks fails.
 * Touching a file with listed crossings never forces their removal.
 */
function checkBaseline({
  crossings,
  baseline,
  baseBaseline,
}: CheckBaselineInput): string[] {
  const listed = baselineKeys(baseline);
  const found = new Set(crossings.map((crossing) => entryKey(crossing)));
  const unlisted = crossings
    .filter((crossing) => !listed.has(entryKey(crossing)))
    .map(({ message }) => message);
  const stale = [...listed]
    .filter((key) => !found.has(key))
    .map(
      (key) =>
        `${BOUNDARY_BASELINE_PATH}: ${key} is no longer a crossing; remove the entry`,
    );
  const base = baseBaseline ? baselineKeys(baseBaseline) : null;
  const added = base
    ? [...listed]
        .filter((key) => !base.has(key))
        .map(
          (key) =>
            `${BOUNDARY_BASELINE_PATH}: ${key} was added since the merge base; the baseline only shrinks, so remove the crossing instead`,
        )
    : [];
  return [...unlisted, ...stale, ...added];
}

export function checkBoundaries({
  root,
  paths,
  map,
  baseline,
  baseBaseline,
}: CheckBoundariesInput): string[] {
  const shapeFailures = checkMapShape(map);
  if (shapeFailures.length > 0) return shapeFailures;
  const { kinds, owners } = map;
  const sources = map.sources.map((pattern) => new Glob(pattern));
  const entries = compileEntries(map);
  const ownersOf = (path: string) =>
    entries.filter(({ glob }) => glob.match(path));
  const failures: string[] = [];
  const checked: { path: string; owner: string }[] = [];
  for (const path of paths) {
    if (!SOURCE_FILE_PATTERN.test(path)) continue;
    if (!sources.some((glob) => glob.match(path))) continue;
    const matches = ownersOf(path);
    const [match] = matches;
    if (!match) {
      failures.push(
        `${path}: matches no entry of ${BOUNDARY_MAP_PATH}; add it to a Module or zone`,
      );
    } else if (matches.length > 1) {
      const listed = matches
        .map(({ pattern, owner }) => `${pattern} → ${owner}`)
        .join(', ');
      failures.push(
        `${path}: matches ${matches.length} entries of ${BOUNDARY_MAP_PATH} (${listed}); keep one`,
      );
    } else {
      checked.push({ path, owner: match.owner });
    }
  }
  const exempt = (map.notCrossings ?? []).map(
    ({ between }) => new Glob(between),
  );
  const isExempt = (importer: string, target: string) =>
    exempt.some((glob) => glob.match(importer) && glob.match(target));
  const resolver = new ImportResolver({ root });
  const crossings = new Map<string, Crossing>();
  for (const { path, owner } of checked) {
    const kindName = owners[owner] ?? '';
    const kind = kinds[kindName];
    if (!kind || kind.mayImport.includes('*')) continue;
    for (const imported of resolver.importsOf(path)) {
      const [targetMatch] = ownersOf(imported.path);
      const targetOwner = targetMatch?.owner ?? '';
      const targetKind = owners[targetOwner] ?? '';
      const crossesOwner =
        targetMatch !== undefined &&
        !isExempt(path, imported.path) &&
        targetOwner !== owner &&
        !kind.mayImport.includes(targetKind);
      const { specifier } = imported;
      const scope = kind.neverImports?.find((prefix) =>
        specifier.startsWith(prefix),
      );
      if (!crossesOwner && scope !== undefined) {
        crossings.set(entryKey({ importer: path, target: specifier }), {
          importer: path,
          target: specifier,
          message: `${path}: imports ${specifier}; ${kindName} code never imports ${scope}*`,
        });
        continue;
      }
      if (!crossesOwner) {
        // A kind that imports nothing takes no package, npm or workspace;
        // Node built-ins are the platform, not a package.
        if (
          kind.mayImport.length > 0 ||
          specifier.startsWith('.') ||
          specifier.startsWith('node:')
        ) {
          continue;
        }
        crossings.set(entryKey({ importer: path, target: specifier }), {
          importer: path,
          target: specifier,
          message: `${path}: imports ${specifier}; ${kindName} code ${allowedText(kind)}`,
        });
        continue;
      }
      const target = describeTarget(imported);
      crossings.set(entryKey({ importer: path, target }), {
        importer: path,
        target,
        message: `${path}: imports ${target} across a boundary (${owner} (${kindName}) → ${targetOwner} (${targetKind})); ${kindName} code ${allowedText(kind)}`,
      });
    }
  }
  return [
    ...failures,
    ...checkManifests({ root, paths, map }),
    ...checkBaseline({
      crossings: [...crossings.values()],
      baseline,
      baseBaseline,
    }),
  ];
}

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(resolve(REPO_ROOT, path), 'utf8')) as T;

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
  let failures: string[];
  try {
    // The shared base order (#1273); a missing base fails closed (#1233).
    const baseRef = resolveBase({ cwd: REPO_ROOT });
    failures = checkBoundaries({
      root: REPO_ROOT,
      paths: readRepositoryPaths(),
      map: readJson<BoundaryMap>(BOUNDARY_MAP_PATH),
      baseline: readJson<BoundaryBaseline>(BOUNDARY_BASELINE_PATH),
      baseBaseline: readBaseBaseline<BoundaryBaseline>({
        baseRef,
        path: BOUNDARY_BASELINE_PATH,
      }),
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
