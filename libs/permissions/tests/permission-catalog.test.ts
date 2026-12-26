import { describe, expect, it } from 'vitest';
import {
  type ShopAccess,
  type ShopFact,
  type ShopRecords,
  type ShopRoles,
  shopModule,
} from './shop-access';
import { PermissionCatalog } from '@/permission-catalog';
import type { HeldRole } from '@/permission-catalog.types';
import type { PermissionModule } from '@/permission-module';

interface PayrollAccess {
  records: { 'payroll:payslip.view': ShopFact };
  roles: { accountant: ShopFact };
}

interface ShopAndPayrollAccess {
  records: ShopRecords & PayrollAccess['records'];
  roles: ShopRoles & PayrollAccess['roles'];
}

/** A second module: it owns a role, and keeps its permission from the boss. */
const payrollModule: PermissionModule<PayrollAccess, ShopAndPayrollAccess> = {
  permissions: {
    'payroll:payslip.view': {
      kind: 'read',
      source: 'grant',
      withheldFrom: ['boss'],
    },
  },
  roles: { accountant: { source: 'grant' } },
  holds: {
    accountant: { 'payroll:payslip.view': ({ shopId }) => [{ shopId }] },
    clerk: { 'payroll:payslip.view': ({ shopId }) => [{ shopId }] },
  },
};

const inShop = ({ shopId }: ShopFact) => [{ shopId }];

const catalog = new PermissionCatalog<ShopRecords, HeldRole<ShopRoles>>({
  modules: [shopModule],
});

describe('PermissionCatalog', () => {
  it('answers from what a held role says about the record', () => {
    const access = catalog.accessFor({
      heldRoles: [
        { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'north' } },
      ],
    });
    const change = (
      record: ShopAccess['records']['orders:order.change'],
    ): boolean => access.can({ permission: 'orders:order.change', record });

    expect(
      change({ shopId: 'shop-1', branchId: 'north', status: 'open' }),
    ).toBe(true);
    expect(
      change({ shopId: 'shop-1', branchId: 'north', status: 'closed' }),
    ).toBe(false);
    expect(
      change({ shopId: 'shop-1', branchId: 'south', status: 'open' }),
    ).toBe(false);
    expect(
      change({ shopId: 'shop-2', branchId: 'north', status: 'open' }),
    ).toBe(false);
  });

  it('adds roles up, each within its own facts', () => {
    const access = catalog.accessFor({
      heldRoles: [
        { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'north' } },
        { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'south' } },
        { role: 'customer', facts: { shopId: 'shop-1', customerId: 'ana' } },
      ],
    });
    const view = (branchId: string | null): boolean =>
      access.can({
        permission: 'orders:order.view',
        record: { shopId: 'shop-1', branchId },
      });

    expect([view('north'), view('south'), view('east'), view(null)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(
      access.can({
        permission: 'orders:own-basket.change',
        record: { shopId: 'shop-1', customerId: 'ana' },
      }),
    ).toBe(true);
  });

  it('lets a role with every permission do what each grant allows, and nothing that follows a fact', () => {
    const access = catalog.accessFor({
      heldRoles: [{ role: 'boss', facts: { shopId: 'shop-1' } }],
    });

    expect(
      access.can({
        permission: 'orders:order.change',
        record: { shopId: 'shop-1', branchId: null, status: 'closed' },
      }),
    ).toBe(true);
    expect(
      access.can({
        permission: 'orders:order.change',
        record: { shopId: 'shop-2', branchId: null, status: 'closed' },
      }),
    ).toBe(false);
    expect(
      access.can({
        permission: 'orders:own-basket.change',
        record: { shopId: 'shop-1', customerId: 'ana' },
      }),
    ).toBe(false);
  });
});

describe('PermissionCatalog with several modules', () => {
  const both = new PermissionCatalog<
    ShopAndPayrollAccess['records'],
    HeldRole<ShopAndPayrollAccess['roles']>
  >({
    modules: [payrollModule, shopModule],
  });
  const north = { shopId: 'shop-1', branchId: 'north' };
  const record = { shopId: 'shop-1' };
  const permission = 'payroll:payslip.view';

  it("lets a module add its permission to another module's role", () => {
    const access = both.accessFor({
      heldRoles: [{ role: 'clerk', facts: north }],
    });

    expect(access.can({ permission, record })).toBe(true);
    expect(access.can({ permission: 'orders:order.view', record: north })).toBe(
      true,
    );
  });

  it('keeps a withheld permission from a role that holds every other one', () => {
    const access = both.accessFor({
      heldRoles: [{ role: 'boss', facts: record }],
    });

    expect(access.can({ permission, record })).toBe(false);
    expect(access.can({ permission: 'orders:order.view', record: north })).toBe(
      true,
    );
  });

  it('lists every permission with its kind', () => {
    expect(
      [...both.permissions].map(([name, { kind }]) => [name, kind]),
    ).toEqual([
      ['payroll:payslip.view', 'read'],
      ['orders:order.view', 'read'],
      ['orders:order.change', 'change'],
      ['orders:own-basket.change', 'change'],
    ]);
  });
});

describe('PermissionCatalog with a condition on each permission', () => {
  const both = new PermissionCatalog<
    ShopAndPayrollAccess['records'],
    HeldRole<ShopAndPayrollAccess['roles']>
  >({
    modules: [payrollModule, shopModule],
  });
  const north = { shopId: 'shop-1', branchId: 'north' };
  const record = { shopId: 'shop-1' };
  const heldRoles = [
    { role: 'clerk', facts: north },
    { role: 'accountant', facts: record },
  ] as const;

  it('gives only the permissions the condition keeps, by name', () => {
    const access = both.accessFor({
      heldRoles,
      keep: ({ name }) => !name.startsWith('payroll:'),
    });

    expect(access.can({ permission: 'payroll:payslip.view', record })).toBe(
      false,
    );
    expect(
      access.conditionsFor({ permission: 'payroll:payslip.view' }),
    ).toEqual([]);
    expect(access.can({ permission: 'orders:order.view', record: north })).toBe(
      true,
    );
    expect(
      access
        .toRules({ scopeId: 'shop-1' })
        .held.map(({ permission }) => permission),
    ).not.toContain('payroll:payslip.view');
  });

  it('tells the condition each permission with its declaration', () => {
    const access = both.accessFor({
      heldRoles,
      keep: ({ declaration }) => declaration.kind === 'read',
    });

    expect(access.can({ permission: 'orders:order.view', record: north })).toBe(
      true,
    );
    expect(
      access.can({
        permission: 'orders:order.change',
        record: { ...north, status: 'open' },
      }),
    ).toBe(false);
  });

  it('gives every held permission with no condition', () => {
    const access = both.accessFor({ heldRoles });

    expect(access.can({ permission: 'payroll:payslip.view', record })).toBe(
      true,
    );
  });
});

describe('PermissionCatalog refuses a declaration', () => {
  const shopWith = (
    holds: PermissionModule<ShopAccess>['holds'],
  ): PermissionModule<ShopAccess> => ({ ...shopModule, holds });

  it.each([
    {
      name: 'that gives a granted role a permission that follows a fact',
      modules: [shopWith({ boss: { 'orders:own-basket.change': inShop } })],
      message:
        'boss may not hold orders:own-basket.change: it is not a "fact" role, or the permission is withheld from it',
    },
    {
      name: 'that gives a role that follows a fact a granted permission',
      modules: [shopWith({ customer: { 'orders:order.view': inShop } })],
      message:
        'customer may not hold orders:order.view: it is not a "grant" role, or the permission is withheld from it',
    },
    {
      name: 'that gives a role a permission withheld from it',
      modules: [
        shopModule,
        {
          ...payrollModule,
          holds: { boss: { 'payroll:payslip.view': inShop } },
        },
      ],
      message:
        'boss may not hold payroll:payslip.view: it is not a "grant" role, or the permission is withheld from it',
    },
    {
      name: 'of a permission or role made twice',
      modules: [shopModule, shopModule],
      message: 'orders:order.view is declared twice',
    },
    {
      name: 'that adds to a role no module declares',
      modules: [payrollModule],
      message: 'clerk is held or given but never declared',
    },
    {
      name: 'that gives a permission no module declares',
      modules: [
        {
          ...shopModule,
          holds: { clerk: { 'payroll:payslip.view': inShop } },
        },
      ],
      message: 'payroll:payslip.view is held or given but never declared',
    },
  ])('$name', ({ modules, message }) => {
    expect(() => new PermissionCatalog({ modules })).toThrow(message);
  });
});
