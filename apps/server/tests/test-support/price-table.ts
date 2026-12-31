import { priceTable } from '@church/db';
import { testDb as db } from '@/tests/integration/repositories/setup';

/** Volunteer Scheduling's launch prices by Member Range, as migration 0120 writes them. */
export const LAUNCH_PRICES = [50, 99, 139, 188, 267, 376];
/** `rangePrices` with these prices, smallest Range first. */
export const rangePricesOf = (prices: readonly (number | null)[]) =>
  [
    { from: 0, upTo: 150 },
    { from: 151, upTo: 500 },
    { from: 501, upTo: 1000 },
    { from: 1001, upTo: 2000 },
    { from: 2001, upTo: 5000 },
    { from: 5001, upTo: null },
  ].map((range, index) => ({ ...range, priceReais: prices[index] ?? null }));
/** Before every test clock: the launch prices are in effect. */
export const LAUNCHED_AT = new Date('2026-01-01T00:00:00.000Z');

export interface BuildPriceInput {
  module?: string;
  memberRange: number;
  priceReais: number;
  effectiveFrom: Date;
  announcedAt?: Date;
}

export async function buildPrice({
  module = 'scheduling',
  memberRange,
  priceReais,
  effectiveFrom,
  announcedAt = LAUNCHED_AT,
}: BuildPriceInput) {
  await db
    .insert(priceTable)
    .values({ module, memberRange, priceReais, effectiveFrom, announcedAt });
}

/**
 * The Price Table as an environment has it: a test database is emptied before
 * each test, so a test that turns a paid Module on writes it again.
 */
export async function buildLaunchPrices() {
  for (const [index, priceReais] of LAUNCH_PRICES.entries()) {
    await buildPrice({
      memberRange: index + 1,
      priceReais,
      effectiveFrom: LAUNCHED_AT,
    });
  }
}
