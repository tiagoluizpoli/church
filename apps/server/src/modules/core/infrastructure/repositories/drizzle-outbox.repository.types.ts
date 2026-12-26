import type { outboxMessage } from '@church/db';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleOutboxRepositoryInput {
  db: AnyDrizzleDb;
}

export type OutboxMessageRow = typeof outboxMessage.$inferSelect;
