import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findCoverageGaps, type OpenApiPaths } from './coverage';
import { allowed, denied, type MatrixOperation, type RowGroup } from './matrix';
import { PERSONA_KEYS, type PersonaKey } from './personas';
import { createOpenApiApp } from '@/scripts/openapi-app';

async function loadRowGroups(): Promise<RowGroup<never>[]> {
  const directory = join(import.meta.dirname, 'rows');
  const modules = await Promise.all(
    readdirSync(directory)
      .filter((file) => file.endsWith('.rows.ts'))
      .map(
        (file) =>
          import(join(directory, file)) as Promise<
            Record<string, RowGroup<never>>
          >,
      ),
  );
  return modules.flatMap((module) => Object.values(module));
}

const everyPersonaAllowed = Object.fromEntries(
  PERSONA_KEYS.map((persona) => [persona, allowed(200)]),
) as Record<PersonaKey, ReturnType<typeof allowed>>;

function row(
  overrides: Partial<MatrixOperation<never>>,
): MatrixOperation<never> {
  return {
    method: 'GET',
    route: '/api/v1/things',
    operationId: 'listThings',
    target: 'the things',
    request: () => ({}),
    expected: everyPersonaAllowed,
    ...overrides,
  };
}

const document: OpenApiPaths = {
  paths: {
    '/api/v1/things': {
      get: { operationId: 'listThings' },
      post: { operationId: 'createThing' },
    },
    '/api/auth/{*}': { get: {} },
  },
};

const fullGroup: RowGroup<never> = {
  name: 'things',
  targets: async () => undefined as never,
  operations: [
    row({}),
    row({ method: 'POST', operationId: 'createThing' }),
    row({ route: '/api/auth/{*}', operationId: null, variant: 'get-session' }),
    row({
      route: '/api/auth/{*}',
      operationId: null,
      variant: 'list-sessions',
    }),
  ],
};

describe('authorization matrix coverage check', () => {
  it('passes when every operation has a full set of persona rows', () => {
    expect(findCoverageGaps({ document, groups: [fullGroup] })).toEqual([]);
  });

  it('names an operation whose rows were removed', () => {
    const group = {
      ...fullGroup,
      operations: fullGroup.operations.filter((op) => op.method !== 'POST'),
    };
    expect(findCoverageGaps({ document, groups: [group] })).toEqual([
      'POST /api/v1/things (createThing): no full set of persona rows',
    ]);
  });

  it('names an operation missing one persona row', () => {
    const { leader: _removed, ...withoutLeader } = everyPersonaAllowed;
    const group = {
      ...fullGroup,
      operations: [
        row({ expected: withoutLeader as Record<PersonaKey, never> }),
        ...fullGroup.operations.slice(1),
      ],
    };
    expect(findCoverageGaps({ document, groups: [group] })).toEqual([
      'GET /api/v1/things (things): no row for leader',
      'GET /api/v1/things (listThings): no full set of persona rows',
    ]);
  });

  it('names a row that matches no operation or the wrong operationId', () => {
    const group = {
      ...fullGroup,
      operations: [
        ...fullGroup.operations,
        row({ route: '/api/v1/gone', operationId: 'gone' }),
        row({
          operationId: 'renamed',
          expected: {
            ...everyPersonaAllowed,
            member: denied(403, 'FORBIDDEN'),
          },
        }),
      ],
    };
    expect(findCoverageGaps({ document, groups: [group] })).toEqual([
      'GET /api/v1/gone (things): names no operation of the OpenAPI document',
      "GET /api/v1/things (things): operationId renamed is not the document's listThings",
    ]);
  });

  it('covers every operation of the generated OpenAPI document', async () => {
    const app = await createOpenApiApp();
    try {
      const generated = app.swagger() as OpenApiPaths;
      const groups = await loadRowGroups();
      expect(findCoverageGaps({ document: generated, groups })).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
