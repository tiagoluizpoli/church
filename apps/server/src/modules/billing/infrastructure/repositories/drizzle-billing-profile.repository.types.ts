import type { billingProfile } from '@church/db';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleBillingProfileRepositoryInput {
  db: AnyDrizzleDb;
}

/** A `billing_profile` row as Drizzle reads it. */
export type BillingProfileRow = typeof billingProfile.$inferSelect;
