import { listOperations, type OpenApiPaths } from './coverage';
import type { OperationDeclarations } from '@/modules/core/domain/permissions/operation-declaration';

export interface FindDeclarationGapsInput {
  document: OpenApiPaths;
  /** Each Module's own. */
  declarations: readonly OperationDeclarations<string>[];
  /** Every permission some operation must use. */
  permissions: readonly string[];
  /** Operations whose Module doesn't declare them yet. */
  undeclared?: readonly string[];
}

/**
 * One line per way the declarations and the document differ: an operation with
 * no declaration or with several, a declaration of no operation, and a
 * permission no operation uses.
 */
export function findDeclarationGaps({
  document,
  declarations,
  permissions,
  undeclared = [],
}: FindDeclarationGapsInput): string[] {
  const operations = new Set(
    listOperations({ document }).map(
      ({ key, operationId }) => operationId ?? key,
    ),
  );
  const names = declarations.flatMap(Object.keys);
  const declared = new Set(names);
  const used = new Set(
    declarations
      .flatMap((declaration) => Object.values(declaration))
      .flatMap((line) => ('permission' in line ? [line.permission] : [])),
  );
  return [
    ...[...operations]
      .filter((name) => !declared.has(name) && !undeclared.includes(name))
      .map((name) => `${name}: no declaration`),
    ...names
      .filter((name, index) => names.indexOf(name) !== index)
      .map((name) => `${name}: declared twice`),
    ...[...declared, ...undeclared]
      .filter((name) => !operations.has(name))
      .map((name) => `${name}: names no operation of the OpenAPI document`),
    ...undeclared
      .filter((name) => declared.has(name))
      .map((name) => `${name}: declared, so no longer undeclared`),
    ...permissions
      .filter((permission) => !used.has(permission))
      .map((permission) => `${permission}: no operation uses it`),
  ];
}
