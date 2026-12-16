import type { SQL } from 'drizzle-orm';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';

export interface DrizzleUsualSetupRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ListUsualSetupRowsInput {
  where: SQL | undefined;
  tx?: TransactionContext;
}
