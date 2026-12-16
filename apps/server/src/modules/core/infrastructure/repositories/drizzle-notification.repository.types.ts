import type { SQL } from 'drizzle-orm';
import type { InboxKinds } from '../../domain/notification-kinds';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleNotificationRepositoryInput {
  db: AnyDrizzleDb;
  /** Every Module's inbox kinds, to re-validate each stored row by its own. */
  inboxKinds: InboxKinds;
}

export interface ScopeMidnightInput {
  /** A `YYYY-MM-DD` day, or SQL that yields one. */
  day: string | SQL;
  /** The scope's IANA timezone; none matches no row, as an unknown Church did. */
  timeZone: string | undefined;
}
