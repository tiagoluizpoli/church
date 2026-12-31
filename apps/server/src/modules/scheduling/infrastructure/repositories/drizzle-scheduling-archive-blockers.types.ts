import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleSchedulingArchiveBlockersInput {
  db: AnyDrizzleDb;
}

/** A headcount line's field that names the archived item. */
export type UsualSetupLineMatch = { roleId: string } | { sectorId: string };

export interface UsesLineInput {
  match: UsualSetupLineMatch;
}

export interface UsualSetupUsesInput {
  churchId: ChurchId;
  match: UsualSetupLineMatch;
  now: Instant;
  moduleOn: boolean;
  tx: TransactionContext;
}

export interface RemoveUsualSetupLinesInput {
  churchId: ChurchId;
  match: UsualSetupLineMatch;
  tx: TransactionContext;
}

export interface IsLockedInput {
  churchId: ChurchId;
  tx: TransactionContext;
}
