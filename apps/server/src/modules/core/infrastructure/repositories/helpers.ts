import { churchAddress, ministry } from '@church/db';
import { and, asc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { PlaceAddressNotFoundError } from '../../domain/errors/place-address-not-found';
import type {
  AssertPlaceAddressesInput,
  ChurchScopedTable,
  ContainsPatternInput,
  GetClientInput,
  LockActiveMinistriesInput,
  NameOrderInput,
  SearchMatchesInput,
  WithChurchIsolationInput,
} from './helpers.types';
import { foldName } from '@/shared/domain/fold-name';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleTransactionContext } from '@/shared/infrastructure/repositories/drizzle-transaction-context';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

/**
 * Returns the Drizzle SQL filter expression for church isolation.
 * Apply to every query as a WHERE clause condition.
 */
export function withChurchIsolation<T extends ChurchScopedTable>({
  table,
  churchId,
}: WithChurchIsolationInput<T>) {
  return eq(table.churchId, churchId);
}

/**
 * Returns the Drizzle SQL filter expression that excludes retired Volunteer
 * profiles. Apply to every volunteer-by-user read — a retired profile must
 * never resolve as someone's current Volunteer.
 */
// biome-ignore lint/suspicious/noExplicitAny: table shape is intentionally loose
export function withActiveVolunteer<T extends { leftAt: any }>(table: T) {
  return isNull(table.leftAt);
}

/**
 * Extracts the active Drizzle client from a transaction context if present,
 * otherwise returns the default db client.
 */
export function getClient({ db, tx }: GetClientInput): AnyDrizzleDb {
  if (tx instanceof DrizzleTransactionContext) {
    return tx.tx as AnyDrizzleDb;
  }
  return db;
}

/** ILIKE pattern matching the value literally anywhere: `%`, `_` and `\` are escaped. */
function containsPattern({ value }: ContainsPatternInput): string {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * The one text search: the column contains the typed text, case and accents
 * ignored (`foldName`'s rule on both sides). No extension or migration.
 */
export function searchMatches({ column, search }: SearchMatchesInput): SQL {
  const pattern = containsPattern({ value: foldName({ value: search }) });
  return sql`regexp_replace(normalize(${column}, NFD), '[\\u0300-\\u036f]', '', 'g') ilike ${pattern}`;
}

/**
 * Names in the order JavaScript's `localeCompare` gives, for a list people read:
 * accents, capitals and spaces count. The database's own collation skips spaces,
 * or goes by character code, depending on the machine.
 */
export function nameOrder({ name }: NameOrderInput): SQL {
  return sql`${name} collate "pt-x-icu"`;
}

/** Refuses a time-block place naming an address another Church (or nobody) has. */
export async function assertPlaceAddresses({
  db,
  churchId,
  addressIds,
}: AssertPlaceAddressesInput): Promise<void> {
  const ids = [...new Set(addressIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return;
  // list-order: only the number of addresses found is compared
  const found = await db
    .select({ id: churchAddress.id })
    .from(churchAddress)
    .where(
      and(
        withChurchIsolation({ table: churchAddress, churchId }),
        inArray(churchAddress.id, ids),
      ),
    );
  if (found.length !== ids.length) throw new PlaceAddressNotFoundError();
}

/**
 * Every active Ministry of the Church, share-locked by name then id, so a
 * concurrent archive waits (see `MinistryRepository.lockActive`).
 */
export function lockActiveMinistries({
  db,
  churchId,
}: LockActiveMinistriesInput) {
  return db
    .select({ id: ministry.id, name: ministry.name })
    .from(ministry)
    .where(
      and(
        withChurchIsolation({ table: ministry, churchId }),
        isNull(ministry.deletedAt),
      ),
    )
    .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id))
    .for('share');
}
