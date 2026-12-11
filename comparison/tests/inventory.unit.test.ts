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
