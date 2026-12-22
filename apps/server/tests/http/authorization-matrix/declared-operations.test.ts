import { describe, expect, it } from 'vitest';
import { findFalseDeclaration } from './asked-permissions';
import type { OpenApiPaths } from './coverage';
import { findDeclarationGaps } from './declared-operations';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { billingOperations } from '@/modules/billing/domain/permissions/billing-operations';
import { coreOperations } from '@/modules/core/domain/permissions/core-operations';
import { schedulingOperations } from '@/modules/scheduling/domain/permissions/scheduling-operations';
import { createOpenApiApp } from '@/scripts/openapi-app';

/** Declared with no operation to use them; a line goes when one does. */
const NOT_YET_USED = {
  'billing:bills.change': 'Billing changes no bill before B3 issues them',
};

const document: OpenApiPaths = {
  paths: {
    '/things': {
      get: { operationId: 'listThings' },
      post: { operationId: 'createThing' },
    },
    '/api/auth/{*}': { get: {} },
  },
};
const things = {
  listThings: { permission: 'things.view' },
  createThing: { permission: 'things.change' },
  'GET /api/auth/{*}': { noPermission: 'better-auth' },
} as const;
const permissions = ['things.view', 'things.change'];

describe('operation declarations', () => {
  it('pass when every operation has one', () => {
    expect(
      findDeclarationGaps({ document, declarations: [things], permissions }),
    ).toEqual([]);
  });

  it('name an operation without one, and a permission left unused', () => {
    const { createThing: _removed, ...rest } = things;
    expect(
      findDeclarationGaps({ document, declarations: [rest], permissions }),
    ).toEqual([
      'createThing: no declaration',
      'things.change: no operation uses it',
    ]);
  });

  it('name one for an operation that is gone, or declared by two Modules', () => {
    const other = {
      listThings: { permission: 'things.view' },
      dropThing: { noPermission: 'closed' },
    } as const;
    expect(
      findDeclarationGaps({
        document,
        declarations: [things, other],
        permissions,
      }),
    ).toEqual([
      'listThings: declared twice',
      'dropThing: names no operation of the OpenAPI document',
    ]);
  });

  it('let a permission wait for its first operation, and no longer', () => {
    const { createThing: _removed, ...rest } = things;
    const { post: _createThing, ...listThings } =
      document.paths?.['/things'] ?? {};
    const withoutCreate = {
      paths: { ...document.paths, '/things': listThings },
    };
    const notYetUsed = { 'things.change': 'nothing creates a thing yet' };
    expect(
      findDeclarationGaps({
        document: withoutCreate,
        declarations: [rest],
        permissions,
        notYetUsed,
      }),
    ).toEqual([]);
    expect(
      findDeclarationGaps({
        document,
        declarations: [things],
        permissions,
        notYetUsed: { ...notYetUsed, 'things.gone': 'never declared' },
      }),
    ).toEqual([
      'things.change: listed as not yet used, which is stale',
      'things.gone: listed as not yet used, which is stale',
    ]);
  });

  it('cover every operation of the generated OpenAPI document', async () => {
    const app = await createOpenApiApp();
    try {
      expect(
        findDeclarationGaps({
          document: app.swagger() as OpenApiPaths,
          declarations: [
            coreOperations,
            schedulingOperations,
            billingOperations,
          ],
          permissions: [...permissionCatalog.permissions.keys()],
          notYetUsed: NOT_YET_USED,
        }),
      ).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

it('what a request asked is never right for an operation nobody declared', () => {
  expect(
    findFalseDeclaration({
      operation: 'dropThing',
      persona: 'churchAdmin',
      asked: ['things.change'],
    }),
  ).toBe('dropThing has no declaration');
});
