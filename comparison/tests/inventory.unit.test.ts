import { describe, expect, test } from 'bun:test';
import { checkInventory, type Inventory, renderReview } from '@/inventory';

const E2E = {
  spec: 'tests/identity/route-protection.spec.ts',
  test: 'signed out › a deep link returns after sign-in',
};

function inventoryWith(leafIds: string[], test = E2E.test): Inventory {
  return {
    personas: [
      {
        key: 'volunteer',
        name: 'Volunteer',
        seedUser: 'rafael.moura@igreja-semente.test',
      },
    ],
    journeys: [
      {
        journey: 'sign-in',
        title: 'Sign in',
        area: 'access',
        summary: 'A person signs in.',
        routes: ['/login'],
        tree: [
          {
            when: 'you are a Volunteer',
            personas: ['volunteer'],
            branches: leafIds.map((id, index) => ({
              when: `case ${index}`,
              leaf: {
                id,
                outcome: 'you land on Home',
                coverage: index === 0 ? { spec: E2E.spec, test } : 'harness',
              },
            })),
          },
        ],
      },
    ],
  };
}

function withCoverage(
  leaf: Record<string, unknown>,
  journey: Partial<Inventory['journeys'][number]> = {},
): Inventory {
  const inventory = inventoryWith(['sign-in.right-password', 'sign-in.retry']);
  const base = inventory.journeys[0];
  const branch = base.tree[0].branches?.[1];
  if (branch?.leaf) Object.assign(branch.leaf, leaf);
  inventory.journeys[0] = { ...base, ...journey };
  return inventory;
}

describe('checkInventory', () => {
  const e2eTests = new Set([`${E2E.spec} :: ${E2E.test}`]);

  test('counts journeys, leaves and coverage of a valid inventory', () => {
    const result = checkInventory({
      inventory: inventoryWith([
        'sign-in.right-password',
        'sign-in.wrong-password',
      ]),
      e2eTests,
    });
    expect(result).toEqual({
      errors: [],
      journeys: 1,
      leaves: 2,
      e2e: 1,
      harness: 1,
      notCompared: 0,
    });
  });

  test('refuses a repeated leaf id, a foreign prefix and a missing E2E test', () => {
    const result = checkInventory({
      inventory: inventoryWith(
        ['sign-in.same', 'sign-in.same', 'login.other'],
        'no such test',
      ),
      e2eTests,
    });
    expect(result.errors).toEqual([
      expect.stringContaining('E2E test not found'),
      expect.stringContaining('"sign-in.same" is also used in sign-in'),
      expect.stringContaining('leaf id "login.other" must be sign-in.'),
    ]);
  });

  test('counts a not-compared leaf with a reason as covered', () => {
    const result = checkInventory({
      inventory: withCoverage({
        coverage: 'not-compared',
        reason: 'a transient server failure',
      }),
      e2eTests,
    });
    expect(result).toEqual({
      errors: [],
      journeys: 1,
      leaves: 2,
      e2e: 1,
      harness: 0,
      notCompared: 1,
    });
  });

  test('refuses a not-compared leaf without a one-line reason, and a reason elsewhere', () => {
    const errorsFor = (leaf: Record<string, unknown>) =>
      checkInventory({ inventory: withCoverage(leaf), e2eTests }).errors;
    expect(errorsFor({ coverage: 'not-compared' })).toEqual([
      expect.stringContaining(
        '"sign-in.retry" is not compared and needs a one-line reason',
      ),
    ]);
    expect(
      errorsFor({ coverage: 'not-compared', reason: 'two\nlines' }),
    ).toEqual([
      expect.stringContaining(
        '"sign-in.retry" is not compared and needs a one-line reason',
      ),
    ]);
    expect(errorsFor({ coverage: 'harness', reason: 'stray' })).toEqual([
      expect.stringContaining(
        '"sign-in.retry" has a reason but is not "not-compared"',
      ),
    ]);
  });

  test('refuses an approval that is not a YYYY-MM-DD date', () => {
    const result = checkInventory({
      inventory: withCoverage({}, { approved: 'yesterday' }),
      e2eTests,
    });
    expect(result.errors).toEqual([
      expect.stringContaining('sign-in: "approved" must be a YYYY-MM-DD date'),
    ]);
  });

  test('renders a not-compared path with its reason', () => {
    const inventory = withCoverage({
      coverage: 'not-compared',
      reason: 'a transient server failure',
    });
    const review = renderReview({
      inventory,
      counts: checkInventory({ inventory, e2eTests }),
    });
    expect(review).toContain(
      '`sign-in.retry` · not compared: a transient server failure',
    );
    expect(review).toContain(
      '| [Sign in](#sign-in) | Getting in | 2 | 1 | 0 | 1 |',
    );
    expect(review).toContain(
      '1 checked by E2E · 0 need a harness journey · 1 not compared',
    );
  });

  test('ticks the box of an approved journey and leaves the others open', () => {
    const counts = (inventory: Inventory) =>
      checkInventory({ inventory, e2eTests });
    const approved = withCoverage({}, { approved: '2026-12-11' });
    expect(
      renderReview({ inventory: approved, counts: counts(approved) }),
    ).toContain('- [x] Approved by the owner on 2026-12-11');
    const open = withCoverage({});
    expect(renderReview({ inventory: open, counts: counts(open) })).toContain(
      '- [ ] Approved by the owner',
    );
  });

  test('renders every path in the review', () => {
    const inventory = inventoryWith(['sign-in.right-password']);
    const review = renderReview({
      inventory,
      counts: checkInventory({ inventory, e2eTests }),
    });
    expect(review).toContain('- If case 0 → you land on Home');
    expect(review).toContain('`sign-in.right-password` · checked by E2E');
  });
});
