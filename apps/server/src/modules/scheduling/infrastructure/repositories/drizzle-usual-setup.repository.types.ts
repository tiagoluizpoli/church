import type { SQL } from 'drizzle-orm';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleUsualSetupRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ListUsualSetupRowsInput {
  where: SQL | undefined;
  tx?: TransactionContext;
}
