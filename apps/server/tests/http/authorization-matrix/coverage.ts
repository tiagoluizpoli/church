import type { RowGroup } from './matrix';
import { PERSONA_KEYS } from './personas';

const HTTP_METHODS = ['get', 'put', 'post', 'patch', 'delete'] as const;

/** The part of an OpenAPI document the coverage check reads. */
export interface OpenApiPaths {
  paths?: Record<string, Partial<Record<string, { operationId?: string }>>>;
}

function operationKey(method: string, route: string): string {
  return `${method.toUpperCase()} ${route}`;
}

/** Every operation of the document, as `METHOD /path` with its operationId. */
export function listOperations({ document }: { document: OpenApiPaths }) {
  return Object.entries(document.paths ?? {}).flatMap(([route, item]) =>
    HTTP_METHODS.flatMap((method) => {
      const operation = item[method];
      return operation
        ? [
            {
              key: operationKey(method, route),
              operationId: operation.operationId ?? null,
            },
          ]
        : [];
    }),
  );
}

/**
 * One line per gap between the document and the row groups: an operation
 * with no rows, a row missing a persona, or a row naming no operation of the
 * document (or another operationId). Better Auth's paths are rows on the
 * document's one `/api/auth/{*}` operation per method, told apart by
 * variant: allowed, never each required.
 */
export function findCoverageGaps({
  document,
  groups,
}: {
  document: OpenApiPaths;
  groups: readonly RowGroup<never>[];
}): string[] {
  const operationIds = new Map(
    listOperations({ document }).map(
      ({ key, operationId }) => [key, operationId] as const,
    ),
  );

  const gaps: string[] = [];
  const covered = new Set<string>();
  for (const group of groups) {
    for (const row of group.operations) {
      const key = operationKey(row.method, row.route);
      const name = `${key}${row.variant ? ` [${row.variant}]` : ''} (${group.name})`;
      if (!operationIds.has(key)) {
        gaps.push(`${name}: names no operation of the OpenAPI document`);
        continue;
      }
      if (operationIds.get(key) !== row.operationId) {
        gaps.push(
          `${name}: operationId ${row.operationId} is not the document's ${operationIds.get(key)}`,
        );
      }
      const missing = PERSONA_KEYS.filter(
        (persona) => row.expected[persona] === undefined,
      );
      if (missing.length > 0) {
        gaps.push(`${name}: no row for ${missing.join(', ')}`);
      } else {
        covered.add(key);
      }
    }
  }
  for (const [key, operationId] of operationIds) {
    if (!covered.has(key)) {
      gaps.push(`${key} (${operationId}): no full set of persona rows`);
    }
  }
  return gaps;
}
