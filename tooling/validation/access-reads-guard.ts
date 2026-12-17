import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { readApplicationSourceFiles, type SourceFile } from './source-files';

// Who is a Church admin and who leads a Ministry is read in one file, the
// shared conditions (#1713). Writing the two columns is not a read: the keys of
// `.values({ … })` and `.set({ … })` are never refused.
const CHECKED_PATH_PATTERN =
  /^(?:apps\/server\/(?:src|seeds)|packages\/db\/src)\/(?!schema\/)/;
const SCHEMA_MODULE_PATTERN = /^@church\/db(?:\/schema)?$|^\.{1,2}\/schema$/;

const ACCESS_COLUMNS = {
  member: { column: 'role', sqlTable: 'member', sqlColumn: 'role' },
  ministryMembership: {
    column: 'ministryAccessLevel',
    sqlTable: 'ministry_membership',
    sqlColumn: 'ministry_access_level',
  },
} as const;
type AccessTable = keyof typeof ACCESS_COLUMNS;

const REPOSITORIES = 'apps/server/src/modules/core/infrastructure/repositories';
const CONDITIONS_PATH = `${REPOSITORIES}/access-conditions.ts`;
const INFORMATION_CONDITION = 'isMinistryLeaderForInformationOnly';
const CONDITIONS = new Set([
  'isChurchAdmin',
  'leadsMinistry',
  INFORMATION_CONDITION,
]);

interface Place {
  path: string;
  /** The function, or `Class.method`, that may do it. */
  in: string;
}

interface Allowance extends Place {
  reason: string;
}

const ALLOWED_READS: Allowance[] = [
  { path: CONDITIONS_PATH, in: 'isChurchAdmin', reason: 'the condition' },
  { path: CONDITIONS_PATH, in: 'leadership', reason: 'the condition' },
  {
    path: `${REPOSITORIES}/drizzle-ministry-membership.repository.ts`,
    in: 'DrizzleMinistryMembershipRepository.lockUndoAddTarget',
    reason: 'reads the level of an ended membership too; settled in #1715',
  },
  {
    path: `${REPOSITORIES}/drizzle-ministry-membership.repository.ts`,
    in: 'DrizzleMinistryMembershipRepository.findStanding',
    reason: 'names the level of an ended membership too; settled in #1715',
  },
  {
    path: 'packages/db/src/tenancy.ts',
    in: 'addChurchMember',
    reason: 'a writer: compares the stored value with the one it writes',
  },
  {
    path: 'apps/server/src/scripts/init-system.ts',
    in: 'runInitSystem',
    reason: 'a writer: adds the leader membership only when there is none',
  },
  {
    path: 'apps/server/seeds/builders/volunteer.ts',
    in: 'buildMinistryMemberships',
    reason: 'a writer: returns the rows it has just written',
  },
  ...[
    'ministryProblems',
    'churchProblems',
    'graphWideProblems',
    'membershipNoticeProblems',
  ].map((name) => ({
    path: 'apps/server/seeds/development/verify.ts',
    in: name,
    reason: 'checks the rows the seed wrote; decides and shows nothing',
  })),
];

/** Who is told of something, and who a Schedule names as leader. */
const INFORMATION_PLACES: Place[] = [
  {
    path: `${REPOSITORIES}/drizzle-volunteer.repository.ts`,
    in: 'DrizzleVolunteerRepository.listActiveLeaderUserIds',
  },
  {
    path: `${REPOSITORIES}/drizzle-volunteer.repository.ts`,
    in: 'DrizzleVolunteerRepository.listMinistryMemberships',
  },
  {
    path: `${REPOSITORIES}/drizzle-volunteer-transfer.repository.ts`,
    in: 'DrizzleVolunteerTransferRepository.executeTransfer',
  },
  {
    path: `${REPOSITORIES}/drizzle-volunteer-transfer.repository.ts`,
    in: 'listActiveLeaderUserIds',
  },
];

const FROM_METHODS = new Set([
  'from',
  'innerJoin',
  'leftJoin',
  'rightJoin',
  'fullJoin',
  'insert',
  'update',
  'delete',
]);
const CONDITION_WRAPPERS = new Set(['and', 'or', 'not']);

const isTable = (name: string): name is AccessTable => name in ACCESS_COLUMNS;

/** The names the file gives to the two tables, aliases and second names included. */
class TableNames {
  private readonly tables = new Map<string, AccessTable>();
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

  tableOf(node: ts.Expression): AccessTable | undefined {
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

/** Every call of the method chain this call belongs to. */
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

function tablesInChain({
  call,
  names,
}: {
  call: ts.CallExpression;
  names: TableNames;
}): AccessTable[] {
  return chainOf(call).flatMap((link) => {
    const [table] = link.arguments;
    const found =
      table && FROM_METHODS.has(methodOf(link) ?? '') && names.tableOf(table);
    return found ? [found] : [];
  });
}

/** The tables given whole as a value of a select list. */
function tablesSelectedWhole({
  list,
  names,
}: {
  list: ts.Expression | undefined;
  names: TableNames;
}): AccessTable[] {
  if (!list || !ts.isObjectLiteralExpression(list)) return [];
  return list.properties.flatMap((property) => {
    const value = ts.isShorthandPropertyAssignment(property)
      ? property.name
      : ts.isPropertyAssignment(property)
        ? property.initializer
        : undefined;
    if (!value) return [];
    const table = names.tableOf(value);
    return table ? [table] : tablesSelectedWhole({ list: value, names });
  });
}

/** The SQL a string or template holds, the tables it interpolates by name. */
function sqlTextOf({
  node,
  names,
}: {
  node: ts.Node;
  names: TableNames;
}): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (!ts.isTemplateExpression(node)) return undefined;
  return node.templateSpans.reduce((text, { expression, literal }) => {
    const table = names.tableOf(expression);
    const shown = table ? ACCESS_COLUMNS[table].sqlTable : '?';
    return `${text}${shown}${literal.text}`;
  }, node.head.text);
}

function tablesInSql({
  node,
  names,
}: {
  node: ts.Node;
  names: TableNames;
}): AccessTable[] {
  const text = sqlTextOf({ node, names });
  if (!text) return [];
  const isTagged = ts.isTaggedTemplateExpression(node.parent);
  const found: AccessTable[] = [];
  const isOfInvitation =
    /\bministry_invitation\b/.test(text) &&
    !/\bministry_membership\b/.test(text);
  if (
    (isTagged || /\s/.test(text)) &&
    /\bministry_access_level\b/.test(text) &&
    !isOfInvitation
  ) {
    found.push('ministryMembership');
  }
  if (
    /\b(?:from|join|update)\s+(?:"?public"?\.)?"?member\b/i.test(text) &&
    /\brole\b/.test(text)
  ) {
    found.push('member');
  }
  return found;
}

function tablesRead({
  node,
  names,
}: {
  node: ts.Node;
  names: TableNames;
}): AccessTable[] {
  const ofColumn = (table: AccessTable | undefined, column: string) =>
    table && ACCESS_COLUMNS[table].column === column ? [table] : [];
  if (ts.isPropertyAccessExpression(node)) {
    const { expression, name } = node;
    if (
      isTable(name.text) &&
      ts.isPropertyAccessExpression(expression) &&
      expression.name.text === 'query'
    ) {
      return [name.text];
    }
    return ofColumn(names.tableOf(expression), name.text);
  }
  if (
    ts.isElementAccessExpression(node) &&
    ts.isStringLiteral(node.argumentExpression)
  ) {
    return ofColumn(
      names.tableOf(node.expression),
      node.argumentExpression.text,
    );
  }
  if (
    ts.isVariableDeclaration(node) &&
    ts.isObjectBindingPattern(node.name) &&
    node.initializer
  ) {
    const table = names.tableOf(node.initializer);
    return node.name.elements.flatMap(({ name, propertyName }) =>
      ofColumn(table, (propertyName ?? name).getText()),
    );
  }
  if (ts.isCallExpression(node)) {
    const method = methodOf(node);
    const [first] = node.arguments;
    if (method === 'select' || method === 'selectDistinct') {
      return first
        ? tablesSelectedWhole({ list: first, names })
        : tablesInChain({ call: node, names });
    }
    if (method === 'returning') {
      return first
        ? tablesSelectedWhole({ list: first, names })
        : tablesInChain({ call: node, names });
    }
    if (
      ts.isIdentifier(node.expression) &&
      ['getTableColumns', 'getColumns'].includes(node.expression.text) &&
      first
    ) {
      const table = names.tableOf(first);
      return table ? [table] : [];
    }
    return [];
  }
  return tablesInSql({ node, names });
}

const conditionCalled = (node: ts.Node): string | undefined =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  CONDITIONS.has(node.expression.text)
    ? node.expression.text
    : undefined;

/** Names of the file's constants that hold a condition, `and`, `or`, `not` included. */
function conditionNames(sourceFile: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  const holds = (node: ts.Expression): boolean =>
    conditionCalled(node) !== undefined ||
    (ts.isIdentifier(node) && names.has(node.text)) ||
    (ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      CONDITION_WRAPPERS.has(node.expression.text) &&
      node.arguments.some(holds));
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      holds(node.initializer)
    ) {
      names.add(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  // Twice: a method may come before the constant it uses.
  visit(sourceFile);
  visit(sourceFile);
  return names;
}

function asksCondition({
  node,
  names,
}: {
  node: ts.Node;
  names: Set<string>;
}): boolean {
  if (conditionCalled(node)) return true;
  if (ts.isIdentifier(node) && names.has(node.text)) return true;
  return (
    ts.forEachChild(node, (child) => asksCondition({ node: child, names })) ??
    false
  );
}

const isLockingSelect = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  methodOf(node) === 'for' &&
  chainOf(node).some((link) => methodOf(link)?.startsWith('select'));

function checkFile({
  file: { path, source },
  allowed,
}: {
  file: SourceFile;
  allowed: Place[];
}): string[] {
  const sourceFile = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.ESNext,
    true,
  );
  const names = new TableNames(sourceFile);
  const conditions = conditionNames(sourceFile);
  const problems = new Set<string>();
  const used = new Set<Place>();
  const placesHere = allowed.filter((place) => place.path === path);
  const informationHere = INFORMATION_PLACES.filter(
    (place) => place.path === path,
  );
  const allowIn = ({ places, node }: { places: Place[]; node: ts.Node }) => {
    const place = places.find((candidate) => candidate.in === placeOf(node));
    if (place) used.add(place);
    return place !== undefined;
  };
  const report = ({ node, text }: { node: ts.Node; text: string }) => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart());
    problems.add(`${path}:${line + 1}: ${placeOf(node)} ${text}`);
  };
  const visit = (node: ts.Node) => {
    for (const table of tablesRead({ node, names })) {
      if (allowIn({ places: placesHere, node })) continue;
      const { column } = ACCESS_COLUMNS[table];
      report({
        node,
        text: `reads ${table}.${column}; ask a shared condition (access-conditions.ts) instead`,
      });
    }
    if (
      conditionCalled(node) === INFORMATION_CONDITION &&
      !allowIn({ places: informationHere, node })
    ) {
      report({
        node,
        text: `asks ${INFORMATION_CONDITION}; only its three named places may, to tell people something`,
      });
    }
    if (isLockingSelect(node) && asksCondition({ node, names: conditions })) {
      report({
        node,
        text: 'asks a condition inside a locking select; lock first, then ask in a new statement',
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  const unused = (places: Place[]) =>
    places.filter((place) => !used.has(place));
  return [
    ...problems,
    ...unused(placesHere).map(
      (place) =>
        `${path}: ${place.in} is allowed but reads neither column; remove the allowance`,
    ),
    ...unused(informationHere).map(
      (place) =>
        `${path}: ${place.in} no longer asks ${INFORMATION_CONDITION}; remove it from the named places`,
    ),
  ];
}

export function checkAccessReads({
  files,
  allowed = ALLOWED_READS,
}: {
  files: SourceFile[];
  allowed?: Allowance[];
}): string[] {
  return files
    .filter(({ path }) => CHECKED_PATH_PATTERN.test(path))
    .flatMap((file) => checkFile({ file, allowed }));
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  const files =
    paths.length > 0
      ? paths.map((path) => ({ path, source: readFileSync(path, 'utf8') }))
      : readApplicationSourceFiles();
  const problems = checkAccessReads({ files });
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exitCode = 1;
  }
}
