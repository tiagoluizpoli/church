import { charge } from '@church/db';
import { desc, eq, inArray } from 'drizzle-orm';

/** A charge somebody paid, whatever became of the money since. */
export const WAS_PAID = inArray(charge.state, [
  'paid',
  'refunded',
  'chargeback-requested',
]);

/** The charge that paid a Bill first: one still paid, then the newest. */
export const PAYING_CHARGE_FIRST = [
  desc(eq(charge.state, 'paid')),
  desc(charge.createdAt),
  desc(charge.id),
];
