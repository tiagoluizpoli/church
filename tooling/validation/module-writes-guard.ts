import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { readApplicationSourceFiles, type SourceFile } from './source-files';

// A Bill is issued before any change to a Church's Modules (ADR-0029). Core
// asks Billing first and gets a clearance; the Module repository refuses a
// save without one. This guard keeps the three ways around that closed:
// - a write of `church_module` outside the repository's two writing methods;
// - a change of a Church's time zone after it is created, which would move
//   every month's first instant under a Bill already issued;
// - a clearance minted anywhere but where Core has asked Billing.
// Seeds and tests write their history directly and are not checked.
const CHECKED_PATH_PATTERN =
  /^(?:apps\/server\/src|packages\/[^/]+\/src)\/(?!schema\/)/;
// `@church/db` by any of its paths to the tables, or a relative path to them.
const SCHEMA_MODULE_PATTERN =
  /^@church\/db(?:\/index|\/schema(?:\/.+)?)?$|^\.{1,2}\/(?:.+\/)?schema(?:\/.+)?$/;

const MODULE_TABLE = 'churchModule';
const CHURCH_TABLE = 'church';
const TIME_ZONE_COLUMN = 'timezone';
const WRITE_METHODS = new Set(['insert', 'update', 'delete']);
const MODULE_SQL_WRITE =
  /\b(?:insert\s+into|update|delete\s+from)\s+(?:"?public"?\.)?"?church_module"?(?![\w])/i;
const TIME_ZONE_SQL_WRITE =
  /\bupdate\s+(?:"?public"?\.)?"?church"?\s[\s\S]*\bset\b[\s\S]*\btimezone\b/i;

interface Place {
  path: string;
  /** The function, or `Class.method`, that may do it. */
  in: string;
}

const MODULE_REPOSITORY =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-church-module.repository.ts';
/**
 * The only writes of `church_module`. Each asserts its clearance first, but the
 * retention job's marks (spec #1555): they change no Module, so no Bill.
 */
export const MODULE_WRITE_PLACES: Place[] = [
  { path: MODULE_REPOSITORY, in: 'DrizzleChurchModuleRepository.saveOn' },
  { path: MODULE_REPOSITORY, in: 'DrizzleChurchModuleRepository.write' },
  {
    path: MODULE_REPOSITORY,
    in: 'DrizzleChurchModuleRepository.writeRetention',
  },
];

const CLEARANCE_PATH =
  'apps/server/src/modules/core/domain/services/modules/modules-change-clearance.ts';
const MINT = 'clearModulesChange';
/** The only place a clearance is minted: after Billing answered ready. */
export const MINT_PLACE: Place = {
  path: 'apps/server/src/modules/core/application/db-church-module-manager.ts',
  in: 'DbChurchModuleManager.clearBeforeChange',
};

type Table = typeof MODULE_TABLE | typeof CHURCH_TABLE;
const isTable = (name: string): name is Table =>
  name === MODULE_TABLE || name === CHURCH_TABLE;

/** The names the file gives to the two tables, aliases included. */
class TableNames {
  private readonly tables = new Map<string, Table>();
  private readonly namespaces = new Set<string>();

  constructor(sourceFile: ts.SourceFile) {
    for (const statement of sourceFile.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      const { moduleSpecifier, importClause } = statement;
      if (
        !ts.isStringLiteral(moduleSpecifier) ||
        !SCHEMA_MODULE_PATTERN.test(moduleSpecifier.text)
      ) {
        continue;
      }
      const bindings = importClause?.namedBindings;
      if (!bindings) continue;
      if (ts.isNamespaceImport(bindings)) {
        this.namespaces.add(bindings.name.text);
        continue;
      }
      for (const { name, propertyName } of bindings.elements) {
        const imported = (propertyName ?? name).text;
        if (isTable(imported)) this.tables.set(name.text, imported);
      }
    }
    const visit = (node: ts.Node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      ) {
        const table = this.tableOf(node.initializer);
        if (table) this.tables.set(node.name.text, table);
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  tableOf(node: ts.Expression): Table | undefined {
    if (ts.isIdentifier(node)) return this.tables.get(node.text);
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      this.namespaces.has(node.expression.text) &&
      isTable(node.name.text)
    ) {
      return node.name.text;
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'alias' &&
      node.arguments[0]
    ) {
      return this.tableOf(node.arguments[0]);
    }
    return undefined;
  }
}

/** The function the node sits in: `name`, or `Class.method`. */
function placeOf(node: ts.Node): string {
  let place = 'the module';
  for (let at: ts.Node = node; at.parent; at = at.parent) {
    if (ts.isFunctionDeclaration(at) && at.name) place = at.name.text;
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name))
      place = at.name.text;
    if (ts.isMethodDeclaration(at) && ts.isClassLike(at.parent))
      place = `${at.parent.name?.text ?? 'class'}.${at.name.getText()}`;
  }
  return place;
}

const methodOf = (call: ts.CallExpression): string | undefined =>
  ts.isPropertyAccessExpression(call.expression)
    ? call.expression.name.text
    : undefined;

/** Every call of the method chain this call belongs to, outermost first. */
function chainOf(call: ts.CallExpression): ts.CallExpression[] {
  let outer = call;
  while (
    ts.isPropertyAccessExpression(outer.parent) &&
    ts.isCallExpression(outer.parent.parent) &&
    outer.parent.parent.expression === outer.parent
  ) {
    outer = outer.parent.parent;
  }
  const calls: ts.CallExpression[] = [];
  let at: ts.Expression = outer;
  while (
    ts.isCallExpression(at) &&
    ts.isPropertyAccessExpression(at.expression)
  ) {
    calls.push(at);
    at = at.expression.expression;
  }
  return calls;
}

const keysOf = (node: ts.Expression | undefined): string[] =>
  node && ts.isObjectLiteralExpression(node)
    ? node.properties.flatMap((property) =>
        property.name &&
        (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
          ? [property.name.text]
          : [],
      )
    : [];

/** The object a `.set(…)` or an upsert's `set:` writes in this chain. */
function setObjectsOf(chain: ts.CallExpression[]): ts.Expression[] {
  return chain.flatMap((link) => {
    const method = methodOf(link);
    const [first] = link.arguments;
    if (method === 'set') return first ? [first] : [];
    if (method === 'onConflictDoUpdate' && first) {
      if (!ts.isObjectLiteralExpression(first)) return [];
      return first.properties.flatMap((property) =>
        ts.isPropertyAssignment(property) && property.name.getText() === 'set'
          ? [property.initializer]
          : [],
      );
    }
    return [];
  });
}

/** The SQL text a string or template holds, with each table it names shown. */
function sqlTextOf(node: ts.Node, names: TableNames): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (!ts.isTemplateExpression(node)) return undefined;
  return node.templateSpans.reduce((text, { expression, literal }) => {
    const table = names.tableOf(expression);
    const shown =
      table === MODULE_TABLE
        ? 'church_module'
        : table === CHURCH_TABLE
          ? 'church'
          : '?';
    return `${text}${shown}${literal.text}`;
  }, node.head.text);
}

function checkFile({ path, source }: SourceFile): string[] {
  const sourceFile = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.ESNext,
    true,
  );
  const names = new TableNames(sourceFile);
  const problems = new Set<string>();
  const report = ({ node, text }: { node: ts.Node; text: string }) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
    problems.add(`${path}:${line + 1}: ${placeOf(node)} ${text}`);
  };
  const mayWriteModules = (node: ts.Node) =>
    MODULE_WRITE_PLACES.some(
      (place) => place.path === path && place.in === placeOf(node),
    );
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && WRITE_METHODS.has(methodOf(node) ?? '')) {
      const [first] = node.arguments;
      const table = first ? names.tableOf(first) : undefined;
      if (table === MODULE_TABLE && !mayWriteModules(node)) {
        report({
          node,
          text: `writes church_module; only ${MODULE_WRITE_PLACES.map((place) => place.in).join(', ')} may, with a clearance but for the retention marks (ADR-0029)`,
        });
      }
      if (table === CHURCH_TABLE) {
        const chain = chainOf(node);
        const writesTimeZone =
          (methodOf(node) === 'update' || methodOf(node) === 'insert') &&
          setObjectsOf(chain).some((set) =>
            keysOf(set).includes(TIME_ZONE_COLUMN),
          );
        if (writesTimeZone) {
          report({
            node,
            text: "changes a Church's time zone; it is set once, when the Church is created (ADR-0029)",
          });
        }
      }
    }
    const sql = sqlTextOf(node, names);
    if (sql !== undefined) {
      if (MODULE_SQL_WRITE.test(sql) && !mayWriteModules(node)) {
        report({
          node,
          text: 'writes church_module in SQL; only the Module repository may, with a clearance (ADR-0029)',
        });
      }
      if (TIME_ZONE_SQL_WRITE.test(sql)) {
        report({
          node,
          text: "changes a Church's time zone in SQL; it is set once, when the Church is created (ADR-0029)",
        });
      }
    }
    const mintsHere =
      ts.isIdentifier(node) &&
      node.text === MINT &&
      !ts.isImportSpecifier(node.parent) &&
      !(ts.isFunctionDeclaration(node.parent) && path === CLEARANCE_PATH);
    if (
      mintsHere &&
      !(path === MINT_PLACE.path && placeOf(node) === MINT_PLACE.in)
    ) {
      report({
        node,
        text: `uses ${MINT}; only ${MINT_PLACE.in} may, after Billing answered ready (ADR-0029)`,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return [...problems];
}

export function checkModuleWrites({
  files,
}: {
  files: SourceFile[];
}): string[] {
  const checked = files.filter(({ path }) => CHECKED_PATH_PATTERN.test(path));
  const problems = checked.flatMap(checkFile);
  // A named place that no longer exists would let a renamed method slip by.
  const missing = [...MODULE_WRITE_PLACES, MINT_PLACE].filter((place) => {
    const file = checked.find(({ path }) => path === place.path);
    const method = place.in.split('.').at(-1) ?? place.in;
    return file !== undefined && !file.source.includes(method);
  });
  return [
    ...problems,
    ...missing.map(
      (place) =>
        `${place.path}: ${place.in} is gone; update the guard's named places`,
    ),
  ];
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  const files =
    paths.length > 0
      ? paths.map((path) => ({ path, source: readFileSync(path, 'utf8') }))
      : readApplicationSourceFiles();
  const problems = checkModuleWrites({ files });
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  }
}
