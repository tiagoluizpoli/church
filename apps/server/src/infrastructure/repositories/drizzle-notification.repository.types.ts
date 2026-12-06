import type { SQL } from 'drizzle-orm';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type { ChurchId } from '@/domain/branded-ids';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';
import type { Notification } from '@/domain/entities/notification';

export interface WithHiddenChoiceInput {
  churchId: ChurchId;
  items: Notification[];
  tx?: TransactionContext;
}

export interface DrizzleNotificationRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ChurchMidnightInput {
  /** A `YYYY-MM-DD` day, or SQL that yields one. */
  day: string | SQL;
  churchId: ChurchId;
}
