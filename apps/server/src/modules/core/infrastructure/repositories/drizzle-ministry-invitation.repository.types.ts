import type { AppConfig } from '@church/app-config';
import type { ministryInvitation } from '@church/db';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface ChurchAccessLevelOfInput {
  offeredAccessRole: string | null;
}

export interface HydrateMinistryInvitationInput {
  row: typeof ministryInvitation.$inferSelect;
  tx?: TransactionContext;
}

export interface DrizzleMinistryInvitationRepositoryInput {
  db: AnyDrizzleDb;
  config: AppConfig;
}
