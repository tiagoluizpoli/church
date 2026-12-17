import type { swapRequest } from '@church/db';
import type { SQL } from 'drizzle-orm';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface CloseOpenWhereInput {
  churchId: ChurchId;
  match: SQL;
  values: Pick<
    typeof swapRequest.$inferInsert,
    | 'status'
    | 'closedBy'
    | 'reply'
    | 'undoKey'
    | 'undoEndsAt'
    | 'placedMessage'
    | 'replacementVolunteerId'
    | 'coverRestore'
  >;
  tx?: TransactionContext;
}

export interface DrizzleSwapRequestRepositoryInput {
  db: AnyDrizzleDb;
}
