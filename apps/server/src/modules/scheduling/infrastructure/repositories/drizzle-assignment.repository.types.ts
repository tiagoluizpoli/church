import type { SQL } from 'drizzle-orm';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleAssignmentRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ListRangeInput {
  churchId: ChurchId;
  timeCondition: SQL;
  volunteerId?: VolunteerId;
  tx?: TransactionContext;
}

export interface RowsInput {
  churchId: ChurchId;
  conditions: SQL[];
  leadingOrder?: SQL[];
  tx?: TransactionContext;
}
