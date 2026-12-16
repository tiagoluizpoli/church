import { posix } from 'node:path';
import ts from 'typescript';

const { basename, dirname, join, normalize, relative } = posix;

const SERVER_SOURCE = 'apps/server/src/';
const WEB_FEATURES = 'apps/web/src/features/';
const VOLUNTEER_SCREENS = 'volunteers/';

/** Server owner → its folder under `apps/server/src/`; null stays put. */
const SERVER_FOLDERS = new Map<string, string | null>([
  ['composition-root', null],
  ['core', 'modules/core/'],
  ['scheduling', 'modules/scheduling/'],
  ['server-shared', 'shared/'],
]);

/** Web owner → its folder under `apps/web/src/features/`. */
const WEB_FOLDERS = new Map([
  ['web-scheduling', 'scheduling/'],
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
  ].map((area): [string, string] => [`web-${area}`, `core/${area}/`]),
]);

/** Test files that mirror no source file, so nothing takes them along. */
const STAYING_TEST_FILES = new Map([
  [
    'apps/server/tests/api/controllers/redemption-controller-debug-disabled.test.ts',
    'a listed misplaced test: named after no source file',
  ],
  [
    'apps/server/tests/application/scheduling-schedule.helpers.ts',
    'a helper only the suites use',
  ],
  [
    'apps/server/tests/domain/notification-kind-cases.ts',
    "both Modules' kinds, which only the suites and the wiring tests use",
  ],
]);

const TEST_PATTERN = /^(apps\/[^/]+)\/tests\/(.*?)([^/]+)\.test\.tsx?$/;
const SOURCE_EXTENSIONS = ['.ts', '.tsx'];
const SUITE_PATTERN =
  /^apps\/[^/]+\/tests\/(?:behavior|contract|e2e|http|integration|seeds|tenancy)\//;
const SNAPSHOT_FOLDER = '__snapshots__';
const MOCK_CALL_PATTERN =
  /^(?:mock|doMock|unmock|doUnmock|importActual|importMock)$/;
const RELATIVE_PATTERN = /^\.\.?\//;
const ALIAS = '@/';

interface PathLiteral {
  text: string;
  start: number;
  end: number;
  line: number;
  /** An import, re-export, import type, dynamic import or mock. */
  isSpecifier: boolean;
}

interface SourceText {
  path: string;
  source: string;
}

function isSpecifier(node: ts.StringLiteralLike): boolean {
  const { parent } = node;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) {
    return true;
  }
  if (ts.isLiteralTypeNode(parent)) return ts.isImportTypeNode(parent.parent);
  if (!ts.isCallExpression(parent) || parent.arguments[0] !== node) {
    return false;
  }
  const { expression } = parent;
  return (
    expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isPropertyAccessExpression(expression) &&
      MOCK_CALL_PATTERN.test(expression.name.text))
  );
}

/** Every string literal that reads as a path: `./`, `../` or `@/`. */
function pathLiterals({ path, source }: SourceText): PathLiteral[] {
  const sourceFile = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.ESNext,
    true,
  );
  const literals: PathLiteral[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) &&
      (RELATIVE_PATTERN.test(node.text) || node.text.startsWith(ALIAS))
    ) {
      const start = node.getStart() + 1;
      literals.push({
        text: node.text,
        start,
        end: node.getEnd() - 1,
        line: sourceFile.getLineAndCharacterOfPosition(start).line + 1,
        isSpecifier: isSpecifier(node),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return literals;
}

const appOf = (path: string) => path.split('/').slice(0, 2).join('/');

interface ResolveInput {
  path: string;
  text: string;
  files: ReadonlySet<string>;
}

/** The tracked file a path literal names, and the part of its name left out. */
function resolveLiteral({ path, text, files }: ResolveInput) {
  const [, root, rest = ''] = text.match(/^@\/(tests\/|seeds\/)?(.*)$/) ?? [];
  const base = text.startsWith(ALIAS)
    ? `${appOf(path)}/${root ?? 'src/'}${rest}`
    : normalize(join(dirname(path), text));
  const omitted = [
    '',
    ...SOURCE_EXTENSIONS,
    '.d.ts',
    ...SOURCE_EXTENSIONS.map((extension) => `/index${extension}`),
  ].find((suffix) => files.has(`${base}${suffix}`));
  return omitted === undefined
    ? null
    : { target: `${base}${omitted}`, omitted };
}

export interface PlanMovesInput {
  /** Every tracked file before the move. */
  files: string[];
  /** The file's owner in the boundary map. */
  ownerOf: (path: string) => string | undefined;
  read: (path: string) => string;
}

export interface MovePlan {
  /** Old path → new path, only for a file that moves. */
  moves: Map<string, string>;
  failures: string[];
}

interface SourceDestinationInput {
  path: string;
  owner: string | undefined;
}

/** Where a source file goes; undefined when it has no owner to say so. */
function sourceDestination({
  path,
  owner,
}: SourceDestinationInput): string | undefined {
  if (path.startsWith(SERVER_SOURCE)) {
    const folder = SERVER_FOLDERS.get(owner ?? '');
    if (folder === null) return path;
    return (
      folder && `${SERVER_SOURCE}${folder}${path.slice(SERVER_SOURCE.length)}`
    );
  }
  const folder = WEB_FOLDERS.get(owner ?? '');
  const inFeatures = path.slice(WEB_FEATURES.length);
  const inFeature = inFeatures.startsWith(VOLUNTEER_SCREENS)
    ? inFeatures
    : inFeatures.slice(inFeatures.indexOf('/') + 1);
  return folder && `${WEB_FEATURES}${folder}${inFeature}`;
}

interface MirroredSourceInput {
  path: string;
  files: ReadonlySet<string>;
}

/** The source file a test mirrors: same folder, `<name>` or `<name>.<kind>`. */
function mirroredSource({
  path,
  files,
}: MirroredSourceInput): string | undefined {
  const [, app, folder, name = ''] = path.match(TEST_PATTERN) ?? [];
  if (!app || SUITE_PATTERN.test(path)) return undefined;
  return [name, name.replace(/\.[^.]+$/, '')]
    .flatMap((stem) =>
      SOURCE_EXTENSIONS.map((ext) => `${app}/src/${folder}${stem}${ext}`),
    )
    .find((source) => files.has(source));
}

/**
 * Decides every new path. A source file follows its owner, a test the file it
 * mirrors, and a fixture or recorded output the test beside it that uses it.
 */
export function planMoves({ files, ownerOf, read }: PlanMovesInput): MovePlan {
  const tracked = new Set(files);
  const failures: string[] = [];
  // Every file with a decided place, the unmoved ones included.
  const placed = new Map<string, string>();
  for (const path of files) {
    if (!path.startsWith(SERVER_SOURCE) && !path.startsWith(WEB_FEATURES)) {
      continue;
    }
    const destination = sourceDestination({ path, owner: ownerOf(path) });
    if (destination) placed.set(path, destination);
    else failures.push(`${path}: no owner in the map`);
  }
  const followers: string[] = [];
  for (const path of files) {
    const source = mirroredSource({ path, files: tracked });
    const destination = source && placed.get(source);
    if (!destination) continue;
    const folder = dirname(destination).replace('/src/', '/tests/');
    placed.set(path, `${folder}/${basename(path)}`);
    followers.push(path);
  }
  for (const user of followers) {
    const folder = dirname(user);
    const newFolder = dirname(placed.get(user) ?? user);
    const used = pathLiterals({ path: user, source: read(user) })
      .map(({ text }) => resolveLiteral({ path: user, text, files: tracked }))
      .flatMap((resolved) => resolved?.target ?? []);
    const snapshot = `${folder}/${SNAPSHOT_FOLDER}/${basename(user)}.snap`;
    for (const path of [...used, snapshot]) {
      if (
        !tracked.has(path) ||
        !path.startsWith(`${folder}/`) ||
        TEST_PATTERN.test(path)
      ) {
        continue;
      }
      const destination = `${newFolder}${path.slice(folder.length)}`;
      const other = placed.get(path);
      if (other === undefined) {
        placed.set(path, destination);
        // Iterated while it grows: a fixture may use another one.
        if (/\.tsx?$/.test(path)) followers.push(path);
      } else if (other !== destination) {
        failures.push(
          `${path}: its tests move to different folders: ${other}, ${destination}`,
        );
      }
    }
  }
  const moves = new Map([...placed].filter(([from, to]) => from !== to));
  failures.push(
    ...findLeftBehind({ files, moves, placed }),
    ...findCollisions({ tracked, moves }),
  );
  return { moves, failures };
}

interface LeftBehindInput {
  files: string[];
  moves: Map<string, string>;
  placed: Map<string, string>;
}

// A test file still in a folder whose mirrored source folder is now empty.
function findLeftBehind({ files, moves, placed }: LeftBehindInput): string[] {
  const foldersOf = (paths: string[]) => new Set(paths.map(dirname));
  const before = foldersOf(files);
  const after = foldersOf(files.map((path) => moves.get(path) ?? path));
  return files
    .filter((path) => {
      if (!/^apps\/[^/]+\/tests\//.test(path) || SUITE_PATTERN.test(path)) {
        return false;
      }
      if (STAYING_TEST_FILES.has(path) || placed.has(path)) return false;
      const source = dirname(path).replace('/tests/', '/src/');
      return before.has(source) && !after.has(source);
    })
    .toSorted()
    .map((path) => `${path}: left behind in a folder that moved away`);
}

interface CollisionsInput {
  tracked: ReadonlySet<string>;
  moves: Map<string, string>;
}

function findCollisions({ tracked, moves }: CollisionsInput): string[] {
  const taken = new Set([...tracked].filter((path) => !moves.has(path)));
  return [...moves].flatMap(([from, to]) => {
    const isTaken = taken.has(to);
    taken.add(to);
    return isTaken ? [`${to}: ${from} lands on it`] : [];
  });
}

export interface RewriteInput extends SourceText {
  /** Every tracked file before the move. */
  files: ReadonlySet<string>;
  moves: Map<string, string>;
}

export interface Rewrite {
  source: string;
  failures: string[];
  /** Relative paths in a moved file that name no tracked file. */
  byHand: string[];
}

const ALIASED_ROOTS = [
  { root: 'src/', alias: ALIAS },
  { root: 'tests/', alias: '@/tests/' },
  { root: 'seeds/', alias: '@/seeds/' },
];

interface WriteLiteralInput {
  /** The importing file's new path. */
  from: string;
  /** The named file's new path, less what the literal left out. */
  to: string;
  isAliased: boolean;
}

function writeLiteral({ from, to, isAliased }: WriteLiteralInput): string {
  const app = appOf(to);
  const inApp = to.slice(app.length + 1);
  const aliased = ALIASED_ROOTS.find(({ root }) => inApp.startsWith(root));
  if (isAliased && aliased && app === appOf(from)) {
    return `${aliased.alias}${inApp.slice(aliased.root.length)}`;
  }
  const path = relative(dirname(from), to);
  return path.startsWith('.') ? path : `./${path}`;
}

/** The file's source with every path it names pointing at the new paths. */
export function rewriteSpecifiers({
  path,
  source,
  files,
  moves,
}: RewriteInput): Rewrite {
  const from = moves.get(path) ?? path;
  const failures: string[] = [];
  const byHand: string[] = [];
  let rewritten = source;
  const literals = pathLiterals({ path, source });
  for (const { text, start, end, line, isSpecifier } of literals.toReversed()) {
    const resolved = resolveLiteral({ path, text, files });
    const isRelative = RELATIVE_PATTERN.test(text);
    if (!resolved) {
      if (isSpecifier) {
        failures.unshift(`${path}:${line}: '${text}' names no tracked file`);
      } else if (isRelative && from !== path) {
        byHand.unshift(`${path}:${line}: '${text}'`);
      }
      continue;
    }
    const { target, omitted } = resolved;
    const newTarget = moves.get(target) ?? target;
    const isSamePlace = isRelative
      ? relative(dirname(path), target) === relative(dirname(from), newTarget)
      : target === newTarget;
    if (isSamePlace) continue;
    const to = newTarget.slice(0, newTarget.length - omitted.length);
    const literal = writeLiteral({
      from,
      to,
      isAliased: isSpecifier || !isRelative,
    });
    rewritten = rewritten.slice(0, start) + literal + rewritten.slice(end);
  }
  return { source: rewritten, failures, byHand };
}
