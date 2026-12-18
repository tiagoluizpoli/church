import { listOperations, type OpenApiPaths } from './coverage';
import type { OperationDeclarations } from '@/modules/core/domain/permissions/operation-declaration';

export interface FindDeclarationGapsInput {
  document: OpenApiPaths;
  /** Each Module's own. */
  declarations: readonly OperationDeclarations<string>[];
  /** Every permission some operation must use. */
  permissions: readonly string[];
  /** The permissions no operation uses yet, each with the reason. */
  notYetUsed?: Readonly<Record<string, string>>;
}

/**
 * One line per way the declarations and the document differ: an operation with
 * no declaration or with several, a declaration of no operation, a permission no
 * operation uses, and a `notYetUsed` line that is no longer true.
 */
export function findDeclarationGaps({
  document,
  declarations,
  permissions,
  notYetUsed = {},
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
      .flatMap((line) =>
        'permission' in line
          ? [line.permission, ...(line.onYourself ? [line.onYourself] : [])]
          : [],
      ),
  );
  return [
    ...[...operations]
      .filter((name) => !declared.has(name))
      .map((name) => `${name}: no declaration`),
    ...names
      .filter((name, index) => names.indexOf(name) !== index)
      .map((name) => `${name}: declared twice`),
    ...[...declared]
      .filter((name) => !operations.has(name))
      .map((name) => `${name}: names no operation of the OpenAPI document`),
    ...permissions
      .filter((name) => !used.has(name) && !Object.hasOwn(notYetUsed, name))
      .map((name) => `${name}: no operation uses it`),
    ...Object.keys(notYetUsed)
      .filter((name) => used.has(name) || !permissions.includes(name))
      .map((name) => `${name}: listed as not yet used, which is stale`),
  ];
}
