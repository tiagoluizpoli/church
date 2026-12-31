import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { schedulingAccessReads } from '@/features/scheduling/utils/access-reads';

const SOURCE_ROOT = join(import.meta.dirname, '../../../../src');
/** Where Scheduling's reads live: its own folder, and the routes that put its screens together. */
const READER_FOLDERS = ['features/scheduling/', 'routes/'];
/** Core's reads made in those folders; Core refreshes them itself. */
const CORE_ROOTS = new Set([
  'active-church',
  'cycles',
  'ministries',
  'public-church-profile',
  'redemption',
]);

function parseSources(directory: string): ts.SourceFile[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return parseSources(path);
    if (!/\.tsx?$/.test(entry.name)) return [];
    const source = readFileSync(path, 'utf8');
    if (!/query_?key|queryPrefix|schedulekey|schedulingkey/i.test(source)) {
      return [];
    }
    return [ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)];
  });
}

const sources = parseSources(SOURCE_ROOT);

function descendants(node: ts.Node): ts.Node[] {
  const found: ts.Node[] = [];
  const visit = (child: ts.Node) => {
    found.push(child);
    ts.forEachChild(child, visit);
  };
  ts.forEachChild(node, visit);
  return found;
}

/** What `name` stands for: a constant's value, or every answer of a function. */
function definitions(name: string, file: ts.SourceFile): ts.Expression[] {
  const inFile = (source: ts.SourceFile) =>
    descendants(source).flatMap((node) => {
      if (!ts.isVariableDeclaration(node) && !ts.isFunctionDeclaration(node)) {
        return [];
      }
      if (node.name?.getText() !== name) return [];
      const value = ts.isVariableDeclaration(node) ? node.initializer : node;
      if (!value) return [];
      if (!ts.isArrowFunction(value) && !ts.isFunctionDeclaration(value)) {
        return [value];
      }
      const { body } = value;
      if (!body) return [];
      if (!ts.isBlock(body)) return [body];
      return descendants(body)
        .filter(ts.isReturnStatement)
        .flatMap(({ expression }) => expression ?? []);
    });
  const own = inFile(file);
  return own.length > 0 ? own : sources.flatMap(inFile);
}

/** The first word of every key the expression can be; throws on a form it can't read. */
function rootsOf(key: ts.Expression): string[] {
  if (ts.isStringLiteral(key)) return [key.text];
  if (ts.isAsExpression(key) || ts.isParenthesizedExpression(key)) {
    return rootsOf(key.expression);
  }
  if (ts.isConditionalExpression(key)) {
    return [...rootsOf(key.whenTrue), ...rootsOf(key.whenFalse)];
  }
  if (ts.isArrayLiteralExpression(key) && key.elements.length > 0) {
    const [first] = key.elements;
    return rootsOf(ts.isSpreadElement(first) ? first.expression : first);
  }
  const named = ts.isCallExpression(key) ? key.expression : key;
  const values = ts.isIdentifier(named)
    ? definitions(named.text, key.getSourceFile())
    : [];
  if (values.length === 0) {
    const { fileName } = key.getSourceFile();
    throw new Error(`Cannot read the query key ${key.getText()} (${fileName})`);
  }
  return values.flatMap(rootsOf);
}

/** The root of every read: an object that has both a `queryKey` and a `queryFn`. */
function readRoots(file: ts.SourceFile): string[] {
  return descendants(file).flatMap((node) => {
    if (!ts.isObjectLiteralExpression(node)) return [];
    const property = (name: string) =>
      node.properties.find((candidate) => candidate.name?.getText() === name);
    const key = property('queryKey');
    if (!key || !property('queryFn')) return [];
    if (ts.isPropertyAssignment(key)) return rootsOf(key.initializer);
    if (!ts.isShorthandPropertyAssignment(key)) return [];
    return definitions('queryKey', file).flatMap(rootsOf);
  });
}

describe('schedulingAccessReads', () => {
  it('lists every read of Scheduling, and nothing that is not read', () => {
    const readers = sources.filter(({ fileName }) =>
      READER_FOLDERS.some((folder) =>
        fileName.startsWith(join(SOURCE_ROOT, folder)),
      ),
    );
    const read = new Set(readers.flatMap(readRoots));
    const listed = schedulingAccessReads.map(([root]) => root);

    expect(listed.toSorted()).toEqual(
      [...read].filter((root) => !CORE_ROOTS.has(root)).toSorted(),
    );
  });
});
