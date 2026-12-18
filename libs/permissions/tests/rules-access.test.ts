import { describe, expect, it, vi } from 'vitest';
import { type ShopRecords, type ShopRoles, shopModule } from './shop-access';
import { PermissionCatalog } from '@/permission-catalog';
import type { HeldRole } from '@/permission-catalog.types';
import { RulesAccess } from '@/rules-access';

/** What the browser knows: its records, and the names of the own permissions. */
type OwnPermission = 'orders:own-basket.change';
type BrowserRecords = Omit<ShopRecords, OwnPermission>;

/** CASL's own words, which no rule may speak. */
const ENGINE_NOT = '$ne';
const ENGINE_ANY_OF = '$or';

const scopeId = 'shop-1';
const permission = 'orders:order.change';
const open = { shopId: 'shop-1', branchId: 'north', status: 'open' } as const;

const shop = new PermissionCatalog<ShopRecords, HeldRole<ShopRoles>>({
  modules: [shopModule],
});
const clerkRules = shop
  .accessFor({
    heldRoles: [
      { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'north' } },
      { role: 'customer', facts: { shopId: 'shop-1', customerId: 'ana' } },
    ],
  })
  .toRules({ scopeId });

/** Over the wire, as the browser gets them. */
const received = (rules: unknown): unknown =>
  JSON.parse(JSON.stringify(rules) ?? 'null');

const read = (rules: unknown) =>
  new RulesAccess<BrowserRecords, OwnPermission>({ rules, scopeId });

const heldAnything = (access: ReturnType<typeof read>) => ({
  record: access.can({ permission, record: open }),
  anywhere: access.heldAnywhere({ permission }),
  own: access.heldAnywhere({ permission: 'orders:own-basket.change' }),
});
const EVERYTHING = { record: true, anywhere: 'somewhere', own: 'somewhere' };
const NOTHING = { record: false, anywhere: null, own: null };

describe('the rules', () => {
  it('are plain data, with the own permissions by name only', () => {
    expect(received(clerkRules)).toEqual({
      version: 1,
      scopeId: 'shop-1',
      held: [
        {
          permission: 'orders:order.view',
          conditions: [{ shopId: 'shop-1', branchId: 'north' }],
        },
        {
          permission: 'orders:order.change',
          conditions: [{ shopId: 'shop-1', branchId: 'north', status: 'open' }],
        },
      ],
      own: ['orders:own-basket.change'],
    });
    expect(JSON.stringify(clerkRules)).not.toContain('ana');
  });

  it('name each permission once, with every place it is held', () => {
    const { held, own } = shop
      .accessFor({
        heldRoles: [
          { role: 'boss', facts: { shopId: 'shop-1' } },
          { role: 'clerk', facts: { shopId: 'shop-1', branchId: 'north' } },
          { role: 'customer', facts: { shopId: 'shop-1', customerId: 'ana' } },
          { role: 'customer', facts: { shopId: 'shop-1', customerId: 'bia' } },
        ],
      })
      .toRules({ scopeId });

    expect(held).toEqual([
      {
        permission: 'orders:order.view',
        conditions: [
          { shopId: 'shop-1' },
          { shopId: 'shop-1', branchId: 'north' },
        ],
      },
      {
        permission: 'orders:order.change',
        conditions: [
          { shopId: 'shop-1' },
          { shopId: 'shop-1', branchId: 'north', status: 'open' },
        ],
      },
    ]);
    expect(own).toEqual(['orders:own-basket.change']);
  });

  it('are empty for somebody who holds nothing', () => {
    const rules = shop.accessFor({ heldRoles: [] }).toRules({ scopeId });

    expect(rules).toEqual({ version: 1, scopeId, held: [], own: [] });
    expect(heldAnything(read(received(rules)))).toEqual(NOTHING);
  });
});

describe('RulesAccess', () => {
  it('answers about a record as the rules say', () => {
    const access = read(received(clerkRules));
    const change = (record: ShopRecords[typeof permission]) =>
      access.can({ permission, record });

    expect([
      change(open),
      change({ ...open, status: 'closed' }),
      change({ ...open, branchId: 'south' }),
      change({ ...open, branchId: null }),
      change({ ...open, shopId: 'shop-2' }),
    ]).toEqual([true, false, false, false, false]);
  });

  it('says whether a permission is held anywhere, an own one included', () => {
    expect(heldAnything(read(received(clerkRules)))).toEqual(EVERYTHING);
  });

  it('answers no for a permission the rules do not name', () => {
    const access = read(received(clerkRules));
    for (const unknown of ['orders:order.delete', 'constructor', '__proto__']) {
      // @ts-expect-error an unknown permission
      expect(access.can({ permission: unknown, record: open })).toBe(false);
      // @ts-expect-error an unknown permission
      expect(access.heldAnywhere({ permission: unknown })).toBeNull();
    }
  });

  it('answers no about a record that is none', () => {
    const access = read(received(clerkRules));
    for (const record of [undefined, null, 'record', [], {}]) {
      // @ts-expect-error not a record
      expect(access.can({ permission, record })).toBe(false);
    }
  });
});

const [view, change] = clerkRules.held;

describe('rules it cannot read answer no to everything', () => {
  it.each([
    { name: 'missing', rules: undefined },
    { name: 'null', rules: null },
    { name: 'text', rules: 'rules' },
    { name: 'a number', rules: 1 },
    { name: 'a boolean', rules: true },
    { name: 'a list', rules: [clerkRules] },
    { name: 'an empty object', rules: {} },
    { name: 'of another version', rules: { ...clerkRules, version: 2 } },
    { name: 'of a version as text', rules: { ...clerkRules, version: '1' } },
    { name: 'of no version', rules: { ...clerkRules, version: undefined } },
    { name: 'of another scope', rules: { ...clerkRules, scopeId: 'shop-2' } },
    { name: 'of no scope', rules: { ...clerkRules, scopeId: undefined } },
    { name: 'with a key it does not know', rules: { ...clerkRules, not: [] } },
    {
      name: 'without the held list',
      rules: { ...clerkRules, held: undefined },
    },
    { name: 'with a held map', rules: { ...clerkRules, held: { view } } },
    { name: 'without the own list', rules: { ...clerkRules, own: undefined } },
    {
      name: 'with the own list as text',
      rules: { ...clerkRules, own: 'orders:own-basket.change' },
    },
  ])('$name', ({ rules }) => {
    expect(heldAnything(read(rules))).toEqual(NOTHING);
    expect(heldAnything(read(received(rules)))).toEqual(NOTHING);
  });

  it('and so does a scope that is missing on both sides', () => {
    const access = new RulesAccess<BrowserRecords, OwnPermission>({
      rules: { ...clerkRules, scopeId: undefined },
      // @ts-expect-error the active scope is not known yet
      scopeId: undefined,
    });

    expect(heldAnything(access)).toEqual(NOTHING);
  });
});

describe('a held permission it cannot read answers no, and only that one', () => {
  /** The `change` permission as given; `view` and the own one stay readable. */
  const withEntry = (entry: unknown) =>
    read(received({ ...clerkRules, held: [view, entry] }));
  const onCondition = (condition: unknown) =>
    withEntry({ permission, conditions: [condition] });

  it.each([
    { name: 'null', entry: null },
    { name: 'a bare name', entry: permission },
    { name: 'a list', entry: [permission, [{ shopId: 'shop-1' }]] },
    { name: 'no conditions', entry: { permission } },
    {
      name: 'an empty list of conditions',
      entry: { permission, conditions: [] },
    },
    {
      name: 'conditions that are no list',
      entry: { permission, conditions: { shopId: 'shop-1' } },
    },
    {
      name: 'a key it does not know',
      entry: { ...change, except: [{ shopId: 'shop-1' }] },
    },
    {
      name: 'a name that is no permission',
      entry: { ...change, permission: ['orders:order.change'] },
    },
    {
      name: "the engine's name for every permission",
      entry: { permission: 'manage', conditions: [{ shopId: 'shop-1' }] },
    },
  ])('with $name', ({ entry }) => {
    const access = withEntry(entry);

    expect(heldAnything(access)).toEqual({ ...NOTHING, own: 'somewhere' });
    expect(access.can({ permission: 'orders:order.view', record: open })).toBe(
      true,
    );
  });

  it.each([
    { name: 'null', condition: null },
    { name: 'text', condition: 'shop-1' },
    { name: 'a list', condition: ['shop-1'] },
    { name: 'no field', condition: {} },
    { name: 'a null value', condition: { branchId: null } },
    { name: 'a list of no values', condition: { shopId: { in: [] } } },
    {
      name: 'a null in a list',
      condition: { shopId: { in: ['shop-1', null] } },
    },
    { name: 'a list that is none', condition: { shopId: { in: 'shop-1' } } },
    { name: 'an unknown operator', condition: { shopId: { like: '%' } } },
    { name: 'a negative', condition: { status: { not: 'closed' } } },
    {
      name: 'an unknown operator beside a known one',
      condition: { shopId: { in: ['shop-1'], not: 'shop-1' } },
    },
    {
      name: 'an engine operator',
      condition: { status: { [ENGINE_NOT]: 'closed' } },
    },
    {
      name: 'an engine operator as a field',
      condition: { [ENGINE_ANY_OF]: { in: ['shop-1'] } },
    },
    {
      name: 'a field the record does not have',
      condition: { shopId: 'shop-1', city: 'north' },
    },
    { name: 'a path', condition: { 'shopId.length': 6 } },
  ])('on a condition with $name', ({ condition }) => {
    const access = onCondition(condition);

    expect(access.can({ permission, record: open })).toBe(false);
    expect(access.can({ permission: 'orders:order.view', record: open })).toBe(
      true,
    );
  });

  it.each([
    '__proto__',
    'constructor',
    'prototype',
    'toString',
  ])('on a condition over %s, which changes nothing else either', (key) => {
    const parsed = JSON.parse(
      `{"version":1,"scopeId":"shop-1","own":[],"held":[{"permission":"orders:order.change","conditions":[{"${key}":{"isEmpty":true}}]}]}`,
    );
    const access = read(parsed);

    expect(access.can({ permission, record: open })).toBe(false);
    expect(access.can({ permission: 'orders:order.view', record: open })).toBe(
      false,
    );
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it.each([
    '{"__proto__":{"version":1,"scopeId":"shop-1","held":[],"own":["orders:own-basket.change"]}}',
    '{"constructor":{"version":1}}',
  ])('and an envelope of %s is unreadable', (text) => {
    expect(heldAnything(read(JSON.parse(text)))).toEqual(NOTHING);
  });

  it('but one readable condition still holds beside a malformed one', () => {
    const access = withEntry({
      permission,
      conditions: [{ status: { not: 'closed' } }, { branchId: 'north' }],
    });

    expect(access.can({ permission, record: open })).toBe(true);
    expect(
      access.can({ permission, record: { ...open, branchId: 'south' } }),
    ).toBe(false);
  });

  it('and an own permission must be a name', () => {
    const access = read(
      received({
        ...clerkRules,
        own: [null, 1, {}, ['orders:own-basket.change']],
      }),
    );

    expect(heldAnything(access)).toEqual({ ...EVERYTHING, own: null });
  });
});

describe('the two questions do not mix', () => {
  /** Stands for a button on one record. */
  const showOnRecord = (_allowed: boolean) => undefined;

  it('in their types', () => {
    const access = read(received(clerkRules));
    const anywhere = access.heldAnywhere({ permission });

    // @ts-expect-error an "anywhere" answer is not an answer about a record
    showOnRecord(anywhere);
    // @ts-expect-error nor can it be kept as one
    const allowed: boolean = anywhere;
    // @ts-expect-error a record question without a record
    access.can({ permission });
    // @ts-expect-error an "anywhere" question about a record
    access.heldAnywhere({ permission, record: open });
    // @ts-expect-error a record question for an own permission
    access.can({ permission: 'orders:own-basket.change', record: open });
    // @ts-expect-error another permission's record, which lacks the status
    access.can({ permission, record: { shopId: 'shop-1', branchId: null } });

    showOnRecord(access.can({ permission, record: open }));
    expect(allowed).toBe('somewhere');
  });

  it('and an own permission answers no about a record all the same', () => {
    const access = read(received(clerkRules));

    expect(
      access.can({
        // @ts-expect-error a record question for an own permission
        permission: 'orders:own-basket.change',
        // @ts-expect-error and so for its record
        record: { shopId: 'shop-1', customerId: 'ana' },
      }),
    ).toBe(false);
  });

  it('and "nowhere" reads as a no in an `if`', () => {
    const nowhere = read(null).heldAnywhere({ permission });

    expect(Boolean(nowhere)).toBe(false);
  });
});

// The browser has no Node modules: the build replaces them with an empty one
// that breaks when it is used.
vi.mock('node:crypto', () => {
  throw new Error('the library loaded a Node module');
});

it('loads without any Node module', async () => {
  const library = await import('@/index');

  expect(library.RulesAccess).toBeDefined();
});
