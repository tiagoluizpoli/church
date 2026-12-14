import type { SQL } from 'drizzle-orm';
import type { AnyDrizzleDb } from './drizzle-db.types';

export interface DrizzleNotificationRepositoryInput {
  db: AnyDrizzleDb;
}

export interface ScopeMidnightInput {
  /** A `YYYY-MM-DD` day, or SQL that yields one. */
  day: string | SQL;
  /** The scope's IANA timezone; none matches no row, as an unknown Church did. */
  timeZone: string | undefined;
}
