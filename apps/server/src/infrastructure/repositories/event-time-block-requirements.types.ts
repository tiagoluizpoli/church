import type { eventTimeBlock } from '@church/db';
import type { AnyDrizzleDb } from './drizzle-db.types';

export type EventTimeBlockRow = typeof eventTimeBlock.$inferSelect;

export interface WithRequirementsInput {
  db: AnyDrizzleDb;
  rows: EventTimeBlockRow[];
}
