import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dropDatabase } from '@/drop-databases';
import { getIntegrationDatabaseUrl } from '@/integration-database-url';

const MIGRATIONS = join(import.meta.dirname, '../../src/migrations');
const KINDS = /^\d{4}_operator_action_invoice_kinds$/;
const scratchName = `operator_action_invoice_kinds_${process.pid}`;

let admin: pg.Client;
let scratch: pg.Client;
let folder: string;

/** A migrations copy whose journal stops before the two kinds. */
function stopBeforeKinds() {
  cpSync(MIGRATIONS, folder, { recursive: true });
  const journalPath = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8'));
  const index = journal.entries.findIndex(({ tag }: { tag: string }) =>
    KINDS.test(tag),
  );
  if (index < 0) throw new Error('Missing migration: the invoice kinds');
  journal.entries = journal.entries.slice(0, index);
  writeFileSync(journalPath, JSON.stringify(journal));
}

const migrateFrom = (migrationsFolder: string) =>
  migrate(drizzle(scratch), { migrationsFolder });

const record = (kind: string) =>
  scratch.query(
    `INSERT INTO operator_action (at, operator_id, kind, reason, before, after)
     VALUES (now(), 'operator', $1, 'Test', '{}', '{}')`,
    [kind],
  );

async function kinds(): Promise<string[]> {
  const { rows } = await scratch.query(
    'SELECT kind::text AS kind FROM operator_action ORDER BY operator_action.kind',
  );
  return rows.map(({ kind }) => kind);
}

const addOperator = () =>
  scratch.query(
    `INSERT INTO "user" (id, name, email) VALUES ('operator', 'operator', 'operator@kinds.test')`,
  );

beforeEach(async () => {
  const url = new URL(getIntegrationDatabaseUrl());
  const scratchUrl = new URL(url);
  url.pathname = '/postgres';
  scratchUrl.pathname = `/${scratchName}`;
  folder = mkdtempSync(join(tmpdir(), 'operator-action-invoice-kinds-'));
  admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await dropDatabase({ admin, database: scratchName });
  await admin.query(`CREATE DATABASE ${scratchName}`);
  scratch = new pg.Client({ connectionString: scratchUrl.toString() });
  await scratch.connect();
});

afterEach(async () => {
  await scratch?.end();
  if (admin) await dropDatabase({ admin, database: scratchName });
  await admin?.end();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe("the invoice commands' Operator Action kinds", () => {
  it('are added to a database that stands before them, and its records stay', async () => {
    stopBeforeKinds();
    await migrateFrom(folder);
    await addOperator();
    await record('bill_waived');
    await expect(record('invoice_requested')).rejects.toThrow(
      'invalid input value for enum operator_action_kind',
    );

    await migrateFrom(MIGRATIONS);

    await record('invoice_requested');
    await record('invoice_cancel_requested');
    expect(await kinds()).toEqual([
      'bill_waived',
      'invoice_requested',
      'invoice_cancel_requested',
    ]);
  });

  it('are there after every migration ran at once on an empty database', async () => {
    await migrateFrom(MIGRATIONS);
    await addOperator();

    await record('invoice_requested');
    await record('invoice_cancel_requested');

    expect(await kinds()).toEqual([
      'invoice_requested',
      'invoice_cancel_requested',
    ]);
  });
});
