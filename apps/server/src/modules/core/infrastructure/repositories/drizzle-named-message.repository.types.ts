import type { SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleNamedMessageRepositoryInput {
  db: AnyDrizzleDb;
}

export interface NamesPersonInput {
  /** A `named_people` column. */
  column: AnyPgColumn;
  userId: string;
}

export interface LockOutboxRowsInput {
  where: SQL | undefined;
  tx: TransactionContext;
}
