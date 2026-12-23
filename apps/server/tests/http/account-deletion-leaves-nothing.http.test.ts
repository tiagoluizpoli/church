import { bill, billingProfile, churchModule, user } from '@church/db';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERSON_DATA_DECLARATIONS } from '@/main/di/person-data';
import type { PersonDataMark } from '@/modules/core/domain/person-data/person-data-declaration';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { ensurePlatformOperator } from '@/scripts/ensure-platform-operator';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { readCatalog } from '@/tests/integration/person-data-check';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import {
  DELETION_NOW,
  type DeletablePerson,
  seedDeletablePerson,
} from '@/tests/test-support/account-deletion-person';

/**
 * Test 2 (spec #1545): one person fills every marked column, deletes their
 * account over HTTP, and a search of every column of every table finds only
 * the names in the logs and the columns marked "stays". Other people's
 * Notifications and messages that name them, sent and waiting, are searched
 * too (#1777).
 */

type Marks = Map<string, PersonDataMark>;

/** Each column's own mark, or its table's for a column it does not list. */
function readMarks(): { columns: Marks; tables: Marks } {
  const columns: Marks = new Map();
  const tables: Marks = new Map();
  for (const declaration of PERSON_DATA_DECLARATIONS) {
    for (const { table, mark, columns: marked } of declaration.tables) {
      tables.set(table, mark);
      for (const [columnMark, names] of Object.entries(marked ?? {})) {
        for (const column of names) {
          columns.set(`${table}.${column}`, columnMark as PersonDataMark);
        }
      }
    }
  }
  return { columns, tables };
}

const { columns: columnMarks, tables: tableMarks } = readMarks();

/**
 * Text people type that stays with the Church or its plans, though it may
 * name her (W4), each with the value of hers it holds in test 2. Every text
 * column marked "stays" is here, in `DOCUMENT_TEXT` or in `NOT_TYPED`,
 * and the Church's contacts and addresses, which link to nobody, are here too.
 */
const RETAINED_TEXT: Record<string, 'name' | 'email'> = {
  'assignment.reason': 'name',
  'assignment_audit.reason': 'name',
  'bill.church_name': 'name',
  'bill.payer_email': 'email',
  'bill.payer_legal_name': 'name',
  'billing_profile.email': 'email',
  'billing_profile.legal_name': 'name',
  'church_address.complement': 'name',
  'church_address.label': 'name',
  'church_contact.description': 'name',
  'church_contact.value': 'email',
  'identity_audit.reason': 'name',
  'operator_action.church_name': 'name',
  'operator_action.reason': 'name',
  'swap_request.placed_message': 'name',
  'swap_request.reply': 'name',
};

/**
 * Typed text that stays and can hold neither her name nor her email: a payer's
 * CPF or CNPJ, on the Billing Profile and a Bill's payer snapshot (spec #1551).
 * It may be hers, paying under her own CPF, and stays as the rest of the payer.
 */
const DOCUMENT_TEXT = ['bill.payer_document', 'billing_profile.document'];

/** Text columns marked "stays" that hold a code, an ID or a state, never typed text. */
const NOT_TYPED = new Set([
  'assignment_audit.correlation_id',
  'assignment_proposal_application.review_token',
  'church_module.module',
  'identity_audit.correlation_id',
  'invitation.id',
  'invitation.offered_access_role',
  'invitation.role',
  'invitation.status',
  'ministry_invitation.church_invitation_id',
  'operator_action.operator_id',
  'security_log.correlation_id',
  'swap_request.status',
  'terms_acceptance.version',
]);

const TEXT_TYPES = new Set(['text', 'character varying', 'character']);

/** The text columns marked "stays" that people type into, read from the migrated database. */
async function typedStayingText(): Promise<string[]> {
  const catalog = await readCatalog({ db: testDb });
  return catalog.columns
    .filter(({ dataType }) => TEXT_TYPES.has(dataType))
    .map(({ table, column }) => `${table}.${column}`)
    .filter((key) => columnMarks.get(key) === 'stays' && !NOT_TYPED.has(key));
}

/** The retained text columns that hold none of her values, so they could not fail the search. */
async function findUnwitnessed(person: DeletablePerson): Promise<string[]> {
  const unwitnessed: string[] = [];
  for (const [key, held] of Object.entries(RETAINED_TEXT)) {
    const [table = '', column = ''] = key.split('.');
    const value = held === 'name' ? person.name : person.email;
    const { rows } = await testDb.execute<Count>(sql`
      select count(*)::int as count from ${quoted(table)}
      where ${quoted(column)} ilike ${`%${value}%`}`);
    if ((rows[0]?.count ?? 0) === 0) unwitnessed.push(key);
  }
  return unwitnessed;
}
const isLogName = (key: string) =>
  columnMarks.get(key) === 'log' && key.endsWith('_name');

// A type, not an interface: db.execute rows must be a Record.
type Count = { count: number };

const quoted = (name: string) => sql.identifier(name);
const patterns = (values: readonly string[]) =>
  sql`array[${sql.join(
    values.map((value) => sql`${`%${value}%`}`),
    sql`, `,
  )}]::text[]`;

/**
 * Before the deletion, every column marked anonymise or log (but the names a
 * deletion writes) holds her name, email or an ID of hers; every column marked
 * delete is filled in a row of hers (a role or a token holds none of them);
 * and every table marked delete has such a row. So the test cannot pass by
 * being empty, nor on someone else's values.
 */
async function findUnfilled(person: DeletablePerson): Promise<string[]> {
  const unfilled: string[] = [];
  const own = patterns(person.ownRowMarkers);
  for (const [key, mark] of columnMarks) {
    if (mark === 'stays' || isLogName(key)) continue;
    const [table = '', column = ''] = key.split('.');
    const holder =
      mark === 'delete'
        ? sql.raw('whole_row::text')
        : sql`${quoted(column)}::text`;
    const { rows } = await testDb.execute<Count>(sql`
      select count(*)::int as count from ${quoted(table)} as whole_row
      where ${quoted(column)} is not null and ${holder} ilike any(${own})`);
    if ((rows[0]?.count ?? 0) === 0) unfilled.push(key);
  }
  for (const [table, mark] of tableMarks) {
    if (mark !== 'delete') continue;
    const { rows } = await testDb.execute<Count>(sql`
      select count(*)::int as count from ${quoted(table)} as whole_row
      where whole_row::text ilike any(${own})`);
    if ((rows[0]?.count ?? 0) === 0) unfilled.push(table);
  }
  return unfilled;
}

/** The log names, written by the deletion and nowhere before it. */
async function findUnwrittenLogNames(
  person: DeletablePerson,
): Promise<string[]> {
  const unwritten: string[] = [];
  for (const key of columnMarks.keys()) {
    if (!isLogName(key)) continue;
    const [table = '', column = ''] = key.split('.');
    const { rows } = await testDb.execute<Count>(sql`
      select count(*)::int as count from ${quoted(table)}
      where ${quoted(column)} = ${person.name}`);
    if ((rows[0]?.count ?? 0) === 0) unwritten.push(key);
  }
  return unwritten;
}

interface Found {
  /** Where she can still be found and must not be. */
  leftovers: string[];
  /** Where she can still be found, as the "stays" mark allows (W4). */
  stays: string[];
}

/**
 * Every column of every table, searched for her name, email and IDs. A log
 * name may still hold her name; a "stays" column may hold anything, and is
 * listed so the exceptions are visible.
 */
async function search(person: DeletablePerson): Promise<Found> {
  const catalog = await readCatalog({ db: testDb });
  const found: Found = { leftovers: [], stays: [] };
  const markers = [...person.markers.keys()];
  for (const { table, column } of catalog.columns) {
    const key = `${table}.${column}`;
    const mark = columnMarks.get(key);
    const stays =
      mark === 'stays' || (!mark && tableMarks.get(table) === 'stays');
    const { rows } = await testDb.execute<{ marker: string }>(sql`
      select distinct marker from ${quoted(table)},
        unnest(${sql`array[${sql.join(
          markers.map((marker) => sql`${marker}`),
          sql`, `,
        )}]::text[]`}) as marker
      where ${quoted(column)}::text ilike '%' || marker || '%'
      order by marker`);
    for (const { marker } of rows) {
      if (isLogName(key) && marker === person.name) continue;
      const line = `${key}: ${person.markers.get(marker)}`;
      (stays ? found.stays : found.leftovers).push(line);
    }
  }
  return found;
}

/**
 * Her Church's Billing Profile and a Bill with her as the payer: a treasurer
 * may pay under her own name and CPF (spec #1551, story 4). Neither row links
 * to her, so her deletion leaves both, as the "stays" mark says.
 */
async function seedHerAsPayer(person: DeletablePerson): Promise<void> {
  const payer = {
    legalName: person.name,
    documentType: 'cpf',
    document: '52998224725',
    email: person.email,
    street: 'Rua das Flores',
    number: '120',
    complement: null,
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    cep: '13010001',
  };
  await testDb
    .insert(billingProfile)
    .values({ churchId: person.churchId, ...payer, savedAt: new Date() });
  await testDb.insert(bill).values({
    churchId: person.churchId,
    month: new Date('2026-11-01'),
    issuedAt: new Date('2026-11-01T03:00:00.000Z'),
    dueOn: new Date('2026-11-10'),
    memberCount: 212,
    memberRange: 2,
    memberRangeFrom: 151,
    memberRangeUpTo: 500,
    totalCentavos: 9900,
    churchName: `Comunidade de ${person.name}`,
    status: 'unpaid',
    payerLegalName: payer.legalName,
    payerDocumentType: payer.documentType,
    payerDocument: payer.document,
    payerEmail: payer.email,
    payerStreet: payer.street,
    payerNumber: payer.number,
    payerComplement: payer.complement,
    payerBairro: payer.bairro,
    payerCity: payer.city,
    payerUf: payer.uf,
    payerCep: payer.cep,
  });
}

/**
 * An Operator Action by the Platform Operator on her Church that names her in
 * its Church name and its reason: the log keeps both after her deletion, as the
 * owner decided (spec #1554).
 */
async function seedOperatorActionNamingHer(
  person: DeletablePerson,
): Promise<void> {
  const operator = await ensurePlatformOperator({ db: testDb });
  // As the operator commands write it: the repository's insert, in a transaction.
  await new DrizzleUnitOfWork({ db: testDb }).run((tx) =>
    new DrizzleOperatorActionRepository().record({
      at: parseInstant({ value: '2026-11-05T13:00:00.000Z' }),
      operatorId: operator.id,
      church: { id: person.churchId, name: `Comunidade de ${person.name}` },
      kind: 'courtesy_granted',
      reason: `Test: asked by ${person.name}`,
      before: {},
      after: {},
      tx,
    }),
  );
}

let server: AccountDeletionApp;

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: DELETION_NOW });
  await truncateAll();
});

describe.each([
  { scheduling: 'on', isOn: true },
  { scheduling: 'off', isOn: false },
])('deleting an account with Scheduling $scheduling', ({ isOn }) => {
  it('leaves only the log names and the "stays" columns', async () => {
    const person = await seedDeletablePerson();
    await seedHerAsPayer(person);
    await seedOperatorActionNamingHer(person);
    await testDb
      .update(churchModule)
      .set({ isOn })
      .where(
        sql`${churchModule.churchId} = ${person.churchId} and ${churchModule.module} = 'scheduling'`,
      );
    const cookie = await signIn({ app: server.app, email: person.email });
    await signIn({ app: server.app, email: person.email });
    expect(await findUnfilled(person)).toEqual([]);
    expect(await typedStayingText()).toEqual(
      [
        ...Object.keys(RETAINED_TEXT).filter(
          (key) =>
            !key.startsWith('church_address.') &&
            !key.startsWith('church_contact.'),
        ),
        ...DOCUMENT_TEXT,
      ].toSorted(),
    );
    expect(await findUnwitnessed(person)).toEqual([]);

    const response = await requestDeletion({ app: server.app, cookie });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ kind: 'deleted' });
    expect(
      await testDb.select().from(user).where(eq(user.id, person.userId)),
    ).toEqual([]);
    expect(await findUnwrittenLogNames(person)).toEqual([]);
    const found = await search(person);
    expect(found.leftovers).toEqual([]);
    expect(found.stays.toSorted()).toEqual(
      Object.entries(RETAINED_TEXT)
        .map(([key, held]) => `${key}: ${held}`)
        .toSorted(),
    );
  });
});
