import type { pixAutomaticAuthorization } from '@church/db';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzlePixAutomaticRepositoryInput {
  db: AnyDrizzleDb;
}

/** A `pix_automatic_authorization` row as the repository reads it. */
export type AuthorizationRow = Pick<
  typeof pixAutomaticAuthorization.$inferSelect,
  'id' | 'churchId' | 'provider' | 'reference' | 'state'
>;

export interface AuthorizationRowInput {
  row: AuthorizationRow;
}
