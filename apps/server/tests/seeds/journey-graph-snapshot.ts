import { verifyPassword } from 'better-auth/crypto';
import { expect } from 'vitest';
import { SEED_PERSONA_PASSWORD } from '@/seeds/blueprints/credentials';
import { testDb } from '@/tests/integration/repositories/setup';

type CountRow = { value: string };

type PublicTableRow = { tablename: string };

/** Columns the clock stamps, which a rebuild legitimately changes. */
const CLOCK_COLUMNS = new Set([
  'created_at',
  'updated_at',
  'assigned_at',
  'expires_at',
  'joined_at',
  'changed_at',
]);

export async function publicTables(): Promise<string[]> {
  const result = await testDb.execute<PublicTableRow>(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  );
  return result.rows.map((row) => row.tablename);
}

export type TableCounts = Record<string, number>;

export async function countAllRows(): Promise<TableCounts> {
  const counts: TableCounts = {};
  for (const table of await publicTables()) {
    const result = await testDb.execute<CountRow>(
      `select count(*)::text as value from "${table}"`,
    );
    counts[table] = Number(result.rows[0]?.value ?? 0);
  }
  return counts;
}

type ChurchRecordRow = { churchId: string | null; churchName: string | null };

async function churchRecords(query: string): Promise<string[]> {
  const result = await testDb.execute<ChurchRecordRow>(query);
  return result.rows
    .map(({ churchId, churchName }) => JSON.stringify({ churchId, churchName }))
    .sort();
}

const CHURCHES =
  'select id as "churchId", name as "churchName" from organization';
const OPERATOR_ACTIONS =
  'select church_id as "churchId", church_name as "churchName" from operator_action';

export interface PurgeKeepsOnlyOperatorActionsInput {
  load: () => Promise<unknown>;
  purge: () => Promise<unknown>;
}

/**
 * Loads a graph and purges its roots: every table is back to its count before
 * the load, except operator_action. The log outlives a deleted Church (P3,
 * #1554), so it keeps exactly one record of each purged Church, by its id and
 * name, beside the records it held before the load.
 */
export async function expectPurgeToKeepOnlyOperatorActions({
  load,
  purge,
}: PurgeKeepsOnlyOperatorActionsInput): Promise<void> {
  const before = await countAllRows();
  const baselineRecords = await churchRecords(OPERATOR_ACTIONS);
  const baselineChurches = new Set(await churchRecords(CHURCHES));
  await load();
  expect(await countAllRows()).not.toEqual(before);
  const loadedChurches = (await churchRecords(CHURCHES)).filter(
    (church) => !baselineChurches.has(church),
  );

  await purge();

  const { operator_action: _after, ...counts } = await countAllRows();
  const { operator_action: _before, ...baseline } = before;
  expect(counts).toEqual(baseline);
  expect(await churchRecords(OPERATOR_ACTIONS)).toEqual(
    [...baselineRecords, ...loadedChurches].sort(),
  );
}

export type GraphSnapshot = Record<string, string[]>;

/**
 * Every row of every table minus clock-stamped columns. Credential hashes are
 * salted, so each is compared by whether it still verifies the persona
 * password instead.
 */
export async function snapshotAllRows(): Promise<GraphSnapshot> {
  const snapshot: GraphSnapshot = {};
  for (const table of await publicTables()) {
    const result = await testDb.execute<Record<string, unknown>>(
      `select * from "${table}"`,
    );
    if (result.rows.length === 0) continue;
    const rows: string[] = [];
    for (const row of result.rows) {
      const kept: Record<string, unknown> = {};
      for (const [column, value] of Object.entries(row)) {
        if (CLOCK_COLUMNS.has(column)) continue;
        kept[column] =
          table === 'account' && column === 'password'
            ? await verifyPassword({
                hash: String(value),
                password: SEED_PERSONA_PASSWORD,
              })
            : value;
      }
      rows.push(JSON.stringify(kept));
    }
    snapshot[table] = rows.sort();
  }
  return snapshot;
}

export interface TableRowsInput {
  snapshot: GraphSnapshot;
}

export interface RowsMentioningInput extends TableRowsInput {
  ids: readonly string[];
}

/** The rows of a snapshot that mention any of the given ids. */
export function rowsMentioning({
  snapshot,
  ids,
}: RowsMentioningInput): GraphSnapshot {
  const found: GraphSnapshot = {};
  for (const [table, rows] of Object.entries(snapshot)) {
    const matching = rows.filter((row) => ids.some((id) => row.includes(id)));
    if (matching.length > 0) found[table] = matching;
  }
  return found;
}
