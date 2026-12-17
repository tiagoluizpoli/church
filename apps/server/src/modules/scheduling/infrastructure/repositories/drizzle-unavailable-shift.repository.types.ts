import type { SQL } from 'drizzle-orm';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleUnavailableShiftRepositoryInput {
  db: AnyDrizzleDb;
}

export interface RowsInput {
  churchId: ChurchId;
  conditions: SQL[];
  tx?: TransactionContext;
}
