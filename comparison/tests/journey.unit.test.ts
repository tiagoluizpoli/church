import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { INVENTORY_DIR } from '@/coverage';
import { listLeaves, loadInventory } from '@/inventory';
import {
  act,
  defineJourney,
  JOURNEYS_DIR,
  journeyFileOf,
  listJourneyIds,
  loadJourney,
  navigate,
} from '@/journey';

describe('journey files', () => {
  test('a leaf id names its file', () => {
    expect(journeyFileOf('sign-out.account-menu')).toBe(
      path.join(JOURNEYS_DIR, 'sign-out', 'account-menu.ts'),
    );
    expect(journeyFileOf('browse-people.admin.ministry')).toBe(
      path.join(JOURNEYS_DIR, 'browse-people', 'admin.ministry.ts'),
    );
  });

  test('every registered journey covers a harness leaf and loads', async () => {
    const harness = new Set(
      loadInventory(INVENTORY_DIR)
        .journeys.flatMap(listLeaves)
        .filter(({ leaf }) => leaf.coverage === 'harness')
        .map(({ leaf }) => leaf.id),
    );
    const ids = listJourneyIds();
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(harness.has(id)).toBe(true);
      const journey = await loadJourney(id);
      expect(journey.id).toBe(id);
      expect(journey.steps.length).toBeGreaterThan(0);
    }
  });
});

describe('defineJourney', () => {
  test('refuses two steps with one name', () => {
    expect(() =>
      defineJourney({
        persona: 'member',
        steps: [navigate('/app'), act('open /app', async () => {})],
      }),
    ).toThrow('step "open /app" appears twice');
  });

  test('refuses a journey without steps', () => {
    expect(() => defineJourney({ persona: 'member', steps: [] })).toThrow();
  });
});
