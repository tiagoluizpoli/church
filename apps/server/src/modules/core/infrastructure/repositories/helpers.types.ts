import type { SQLWrapper } from 'drizzle-orm';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

// biome-ignore lint/suspicious/noExplicitAny: table shape is intentionally loose
export type ChurchScopedTable = { churchId: any };

export interface WithChurchIsolationInput<T extends ChurchScopedTable> {
  table: T;
  churchId: string;
}

export interface GetClientInput {
  db: AnyDrizzleDb;
  tx?: TransactionContext;
}

export interface NameOrderInput {
  /** The name's column, or an expression of it. */
  name: SQLWrapper;
}

export interface ContainsPatternInput {
  value: string;
}

export interface SearchMatchesInput {
  /** The text column, or an expression of it. */
  column: SQLWrapper;
  /** What the person typed. */
  search: string;
}

export interface AssertPlaceAddressesInput {
  db: AnyDrizzleDb;
  churchId: string;
  addressIds: readonly (string | null | undefined)[];
}

export interface LockActiveMinistriesInput {
  db: AnyDrizzleDb;
  churchId: string;
}
