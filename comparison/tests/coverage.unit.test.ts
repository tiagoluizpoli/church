import { describe, expect, test } from 'bun:test';
import { checkCoverage, strictFrom } from '@/coverage';
import { e2eKey, type Inventory } from '@/inventory';

const E2E = { spec: 'tests/people/people.spec.ts', test: 'People › lists' };

function inventoryWith(
  leaves: Inventory['journeys'][number]['tree'],
): Inventory {
  return {
    personas: [{ key: 'member', name: 'Member', seedUser: 'm@x.test' }],
    journeys: [
      {
        journey: 'people',
        title: 'People',
        area: 'people',
        summary: 'People.',
        routes: ['/app/people'],
        tree: leaves,
      },
    ],
  };
}

const inventory = inventoryWith([
  { when: 'a', leaf: { id: 'people.a', outcome: 'A', coverage: 'harness' } },
  { when: 'b', leaf: { id: 'people.b', outcome: 'B', coverage: 'harness' } },
  { when: 'c', leaf: { id: 'people.c', outcome: 'C', coverage: E2E } },
  {
    when: 'd',
    leaf: {
      id: 'people.d',
      outcome: 'D',
      coverage: 'not-compared',
      reason: 'transient failure',
    },
  },
]);
const e2eTests = new Set([e2eKey(E2E)]);

describe('checkCoverage', () => {
  test('a harness leaf with no journey is a gap, reported but passing until strict', () => {
    const coverage = checkCoverage({
      inventory,
      journeyIds: ['people.a'],
      e2eTests,
      strict: false,
    });
    expect(coverage).toMatchObject({
      pass: true,
      errors: [],
      gaps: ['people.b'],
      counts: { leaves: 4, e2e: 1, harness: 2, journeys: 1, notCompared: 1 },
    });
  });

  test('strict mode fails on a gap', () => {
    const coverage = checkCoverage({
      inventory,
      journeyIds: ['people.a'],
      e2eTests,
      strict: true,
    });
    expect(coverage.pass).toBe(false);
    expect(
      checkCoverage({
        inventory,
        journeyIds: ['people.a', 'people.b'],
        e2eTests,
        strict: true,
      }).pass,
    ).toBe(true);
  });

  test('a named E2E test that no longer exists fails the run', () => {
    const coverage = checkCoverage({
      inventory,
      journeyIds: ['people.a', 'people.b'],
      e2eTests: new Set(),
      strict: false,
    });
    expect(coverage.pass).toBe(false);
    expect(coverage.errors).toEqual([
      `people › "c": E2E test not found: ${e2eKey(E2E)}`,
    ]);
  });

  test('a not-compared leaf without its reason fails the run', () => {
    const coverage = checkCoverage({
      inventory: inventoryWith([
        {
          when: 'd',
          leaf: { id: 'people.d', outcome: 'D', coverage: 'not-compared' },
        },
      ]),
      journeyIds: [],
      e2eTests,
      strict: false,
    });
    expect(coverage.pass).toBe(false);
    expect(coverage.errors[0]).toContain('needs a one-line reason');
  });

  test('a journey for an unknown or non-harness leaf fails the run', () => {
    const coverage = checkCoverage({
      inventory,
      journeyIds: ['people.a', 'people.c', 'people.zz'],
      e2eTests,
      strict: false,
    });
    expect(coverage.errors).toEqual([
      'journey people.c: its leaf is covered by an E2E test, not harness',
      'journey people.zz: no inventory leaf has this id',
    ]);
  });
});

describe('strictFrom', () => {
  test('the flags override the default', () => {
    expect(strictFrom(['--strict'])).toBe(true);
    expect(strictFrom(['--no-strict'])).toBe(false);
  });
});
