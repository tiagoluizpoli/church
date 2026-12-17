import { describe, expect, it } from 'vitest';
import { type ShopRecords, type ShopRoles, shopModule } from './shop-access';
import { PermissionCatalog } from '@/permission-catalog';
import type { AnyCondition, HeldRole } from '@/permission-catalog.types';
import { PermissionNotHeldError } from '@/permission-not-held-error';

/** CASL's own words, which no condition or record may speak. */
const ENGINE_NOT = '$ne';
const ENGINE_ANY_OF = '$or';
const INHERITED_NAME: string = 'constructor';
const ENGINE_TAGS = ['__caslSubjectType__', '__typename', 'kind'];

const permission = 'orders:order.change';
const open = { shopId: 'shop-1', branchId: 'north', status: 'open' } as const;

/** A clerk whose only permission is held where these conditions match. */
const clerkWhere = (conditions: readonly AnyCondition[]) =>
  new PermissionCatalog<ShopRecords, HeldRole<ShopRoles>>({
    modules: [
      { ...shopModule, holds: { clerk: { [permission]: () => conditions } } },
    ],
  }).accessFor({
    heldRoles: [
      { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'north' } },
    ],
  });

const shop = new PermissionCatalog<ShopRecords, HeldRole<ShopRoles>>({
  modules: [shopModule],
});
const nobody = shop.accessFor({ heldRoles: [] });
const boss = shop.accessFor({
  heldRoles: [{ role: 'boss', facts: { shopId: 'shop-1' } }],
});

/** Stands for a caller that takes a yes or no. */
const decide = (_allowed: boolean) => undefined;

describe('a condition', () => {
  it('matches one of several values', () => {
    const access = clerkWhere([{ branchId: { in: ['north', 'south'] } }]);
    const at = (branchId: string | null) =>
      access.can({ permission, record: { ...open, branchId } });

    expect([at('north'), at('south'), at('east'), at(null)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('matches an empty field, and not one the record leaves out', () => {
    const access = clerkWhere([{ branchId: { isEmpty: true } }]);
    const { branchId: _, ...withoutBranch } = open;

    expect(
      access.can({ permission, record: { ...open, branchId: null } }),
    ).toBe(true);
    expect(access.can({ permission, record: open })).toBe(false);
    expect(
      // @ts-expect-error a record without a field the rule reads
      access.can({ permission, record: withoutBranch }),
    ).toBe(false);
  });

  it('is enough when any one of the list matches', () => {
    const access = clerkWhere([{ status: 'closed' }, { branchId: 'north' }]);

    expect(access.can({ permission, record: open })).toBe(true);
  });

  it.each([
    { name: 'an empty list of conditions', conditions: [] },
    {
      name: 'one of no values',
      conditions: [{ shopId: 'shop-1', branchId: { in: [] } }],
    },
  ])('never matches for $name, not even anywhere', ({ conditions }) => {
    const access = clerkWhere(conditions);

    expect(access.can({ permission, record: open })).toBe(false);
    expect(() => access.requireAnywhere({ permission })).toThrow(
      PermissionNotHeldError,
    );
  });

  it.each([
    { name: 'no field', condition: {} },
    { name: 'a missing value', condition: { shopId: undefined } },
    { name: 'a null value', condition: { branchId: null } },
    {
      name: 'a missing value in a list',
      condition: { shopId: { in: [null] } },
    },
    { name: 'a negative', condition: { status: { not: 'closed' } } },
    {
      name: 'an engine operator',
      condition: { status: { [ENGINE_NOT]: 'closed' } },
    },
    { name: 'a list that is none', condition: { shopId: { in: 'shop-1' } } },
    { name: 'a false empty', condition: { branchId: { isEmpty: false } } },
    {
      name: 'a second word beside the one it knows',
      condition: { branchId: { in: ['north'], not: 'north' } },
    },
    {
      name: 'an engine operator as a field',
      condition: { [ENGINE_ANY_OF]: 'shop-1' },
    },
    {
      name: 'a name every object has, which the engine takes for an operator',
      condition: { [INHERITED_NAME]: 'shop-1' },
    },
    { name: 'a path in place of a field', condition: { 'shop.id': 'shop-1' } },
  ])('is refused with $name', ({ condition }) => {
    expect(() => clerkWhere([condition])).toThrow(
      'orders:order.change has a condition the library cannot hold',
    );
  });

  it('has no negative form, and no null or wrong value', () => {
    const module: typeof shopModule = {
      ...shopModule,
      holds: {
        clerk: {
          // @ts-expect-error no negative condition
          'orders:order.view': () => [{ shopId: { not: 'shop-1' } }],
          // @ts-expect-error not a status
          'orders:order.change': () => [{ status: 'lost' }],
        },
      },
    };

    expect(module).toBeDefined();
  });
});

describe('the answer is no', () => {
  it('with no role, or one nobody declares', () => {
    const stranger = shop.accessFor({
      // @ts-expect-error an unknown role, as a stored one could be
      heldRoles: [{ role: 'ghost', facts: { shopId: 'shop-1' } }],
    });

    for (const access of [nobody, stranger]) {
      expect(access.can({ permission, record: open })).toBe(false);
      expect(() => access.requireAnywhere({ permission })).toThrow(
        PermissionNotHeldError,
      );
    }
  });

  it('without a record', () => {
    // @ts-expect-error no record
    expect(boss.can({ permission })).toBe(false);
  });

  it("for a type's name in place of the record", () => {
    // @ts-expect-error a bare type name
    expect(boss.can({ permission, record: 'record' })).toBe(false);
  });

  it.each([
    'orders:order.chnage',
    'manage',
    'all',
    'constructor',
  ])('for the unknown permission %s', (unknown) => {
    expect(
      // @ts-expect-error an unknown permission
      boss.can({ permission: unknown, record: open }),
    ).toBe(false);
  });

  it('for a field holding a list that contains the right value', () => {
    expect(
      boss.can({
        permission,
        // @ts-expect-error a list is not a value
        record: { ...open, shopId: ['shop-1', 'shop-2'] },
      }),
    ).toBe(false);
  });

  it('whatever type tag the record carries', () => {
    const tags = Object.fromEntries(ENGINE_TAGS.map((tag) => [tag, 'record']));
    const record = { ...open, ...tags };

    expect(boss.can({ permission, record })).toBe(true);
    expect(
      boss.can({ permission, record: { ...record, shopId: 'shop-2' } }),
    ).toBe(false);
  });
});

describe('conditionsFor', () => {
  it('says where the permission is held, role by role, in plain values', () => {
    const access = shop.accessFor({
      heldRoles: [
        { role: 'boss', facts: { shopId: 'shop-1' } },
        { role: 'clerk', facts: { shopId: 'shop-2', branchId: 'north' } },
      ],
    });

    expect(access.conditionsFor({ permission })).toEqual([
      { shopId: 'shop-1' },
      { shopId: 'shop-2', branchId: 'north', status: 'open' },
    ]);
  });

  it('keeps the two other forms as they were declared', () => {
    const conditions = [
      { branchId: { in: ['north', 'south'] } },
      { branchId: { isEmpty: true } },
    ];

    expect(clerkWhere(conditions).conditionsFor({ permission })).toEqual(
      conditions,
    );
  });

  it('is empty for a permission held nowhere, or that can match nothing', () => {
    const emptyList = clerkWhere([{ shopId: 'shop-1', branchId: { in: [] } }]);

    expect(nobody.conditionsFor({ permission })).toEqual([]);
    expect(emptyList.conditionsFor({ permission })).toEqual([]);
    expect(
      // @ts-expect-error an unknown permission
      boss.conditionsFor({ permission: 'constructor' }),
    ).toEqual([]);
  });
});

describe('requireAnywhere', () => {
  it('passes whoever could do it to some record', () => {
    expect(boss.requireAnywhere({ permission })).toBeUndefined();
  });

  it('throws an error that names the permission', () => {
    expect(() => nobody.requireAnywhere({ permission })).toThrow(
      expect.objectContaining({
        code: 'PERMISSION_NOT_HELD',
        permission,
      }),
    );
  });

  it('can never be read as a yes', () => {
    // @ts-expect-error it returns nothing
    decide(boss.requireAnywhere({ permission }));
    // @ts-expect-error it returns nothing
    if (boss.requireAnywhere({ permission })) decide(true);

    expect(boss.requireAnywhere({ permission })).not.toBe(true);
  });
});
