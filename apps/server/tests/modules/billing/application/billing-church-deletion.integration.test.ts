import {
  bill,
  billedMonth,
  billingProfile,
  billLine,
  fakeProviderCustomer,
  organization,
  paymentHint,
  pixAutomaticAuthorization,
  providerCleanUp,
  providerCustomer,
  serviceInvoice,
} from '@church/db';
import { env } from '@church/env/server';
import {
  fromDateColumn,
  parseCalendarDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { isOverdue } from '@/modules/billing/domain/services/grace/overdue';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { OperatorAccountDeletion } from '@/modules/core/domain/contracts/application/account-deletion-manager';
import type { DeleteWholeChurchInput } from '@/modules/core/domain/contracts/infrastructure/account-deletion.repository';
import { DrizzleAccountDeletionRepository } from '@/modules/core/infrastructure/repositories/drizzle-account-deletion.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { runOperatorCommand } from '@/scripts/operator';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { readCatalog } from '@/tests/integration/person-data-check';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import {
  buildBillChurch,
  buildPrices,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { operatorBilling } from '@/tests/test-support/operator-billing';
import {
  billStateOf,
  buildTestFake,
  chargesOf,
  historyOf,
  SteerableProvider,
  saveBillingProfile,
} from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// April and May 2027 are whole months at 151–500's R$ 99: 9900 centavos each.
// February's forgiven Bill is written as N1 leaves one: a single day at R$ 99
// of a 28-day month, floor((2·9900·1 + 28) / (2·28)) = 354 centavos, below
// the fake's R$ 5,00. January's is R$ 0.

const day = (value: string) => parseCalendarDay({ value });

const CHURCH = 'd5555555-1789-4555-8555-555555555555';
const SLUG = 'deleted-whole';
const OTHER = 'e6666666-1789-4666-8666-666666666666';
const OTHER_SLUG = 'still-here';

const fake = buildTestFake();
const steerable = new SteerableProvider(fake);
const reporter = new RecordingErrorReporter();
const unitOfWork = new DrizzleUnitOfWork({ db });
let server: UserHeaderApp;

const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));
const deliver = (eventId: string) =>
  server.app.inject({
    method: 'POST',
    url: '/webhooks/payments/asaas',
    payload: { eventId },
  });

async function billIdOf(month: string): Promise<string> {
  // list-order: a lookup by the unique (church, month)
  const [row] = await db
    .select({ id: bill.id })
    .from(bill)
    .where(and(eq(bill.churchId, CHURCH), eq(bill.month, new Date(month))));
  if (!row) throw new Error(`No Bill of ${month}`);
  return row.id;
}

interface SettledBillInput {
  month: string;
  status: 'nothing-to-pay' | 'forgiven';
  totalCentavos: number;
}

/** A Bill settled with its Billed month, as issuing leaves it. */
async function settledBill({
  month,
  status,
  totalCentavos,
}: SettledBillInput): Promise<string> {
  const [row] = await db
    .insert(bill)
    .values({
      churchId: CHURCH,
      month: new Date(month),
      issuedAt: new Date(`${month}T03:00:00.000Z`),
      dueOn: new Date(`${month.slice(0, 8)}10`),
      memberCount: 212,
      memberRange: 2,
      memberRangeFrom: 151,
      memberRangeUpTo: 500,
      totalCentavos,
      churchName: SLUG,
      status,
      forgivenReason: status === 'forgiven' ? 'below_minimum' : null,
    })
    .returning({ id: bill.id });
  if (!row) throw new Error(`No Bill of ${month}`);
  await db.insert(billedMonth).values({
    churchId: CHURCH,
    month: new Date(month),
    billId: row.id,
    settledAt: new Date(`${month}T03:00:00.000Z`),
  });
  return row.id;
}

interface Arranged {
  january: string;
  february: string;
  april: string;
  aprilCharge: string;
  may: string;
  mayCharge: string;
  customer: string;
}

/**
 * January's R$ 0 and February's forgiven Bill, April's paid through its
 * hint, May's unpaid with its payable charge.
 */
async function arrange(): Promise<Arranged> {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2026-01-01'),
  });
  await buildBillChurch({
    id: OTHER,
    slug: OTHER_SLUG,
    trialStartDay: day('2026-01-01'),
  });
  // A Bill counts the month before's members: March's prices April's Bill.
  for (const month of [
    day('2027-03-01'),
    day('2027-04-01'),
    day('2027-05-01'),
  ]) {
    await setHighestCount({ churchId: CHURCH, month, count: 212 });
    await setHighestCount({ churchId: OTHER, month, count: 212 });
  }
  const january = await settledBill({
    month: '2027-01-01',
    status: 'nothing-to-pay',
    totalCentavos: 0,
  });
  const february = await settledBill({
    month: '2027-02-01',
    status: 'forgiven',
    totalCentavos: 354,
  });
  at('2027-03-20 10:00');
  await saveBillingProfile({ server, as: `${SLUG}-owner`, church: CHURCH });
  await tick('2027-04-01 00:05');
  await tick('2027-04-01 00:07');
  const april = await billIdOf('2027-04-01');
  const [aprilCharge] = await chargesOf(april);
  at('2027-04-05 10:00');
  await deliver(
    (await fake.confirm({ chargeId: aprilCharge?.reference ?? '' })).eventId,
  );
  await tick('2027-04-05 10:02');
  await tick('2027-05-01 00:05');
  await tick('2027-05-01 00:07');
  const may = await billIdOf('2027-05-01');
  const [mayCharge] = await chargesOf(may);
  // list-order: one customer row per Church and provider (primary key)
  const [customer] = await db
    .select({ reference: providerCustomer.reference })
    .from(providerCustomer)
    .where(eq(providerCustomer.churchId, CHURCH));
  return {
    january,
    february,
    april,
    aprilCharge: aprilCharge?.reference ?? '',
    may,
    mayCharge: mayCharge?.reference ?? '',
    customer: customer?.reference ?? '',
  };
}

/** #1545's whole-Church deletion: Billing's step, then the Church, in one transaction. */
async function deleteChurchWhole(wallClock: string) {
  at(wallClock);
  await unitOfWork.run(async (tx) => {
    await server.root.churchDeletionBilling.beforeChurchDeleted({
      churchId: ChurchId.from(CHURCH),
      tx,
    });
    await getClient({ db, tx })
      .delete(organization)
      .where(eq(organization.id, CHURCH));
  });
}

const cleanUps = () =>
  db
    .select({
      provider: providerCleanUp.provider,
      kind: providerCleanUp.kind,
      reference: providerCleanUp.reference,
    })
    .from(providerCleanUp)
    .orderBy(asc(providerCleanUp.id));

async function fakeCustomerDeleted(customer: string) {
  // list-order: a lookup by primary key
  const [row] = await db
    .select({ deletedAt: fakeProviderCustomer.deletedAt })
    .from(fakeProviderCustomer)
    .where(eq(fakeProviderCustomer.id, customer));
  return row?.deletedAt !== null && row?.deletedAt !== undefined;
}

/** The Church's Owner, its only member once its Admin deleted their account. */
const OWNER = `${SLUG}-owner`;
const ADMIN = `${SLUG}-admin`;

interface OperatorDeletesInput {
  userId: string;
  /** The server's own Account deletion the command runs. */
  accountDeletion: OperatorAccountDeletion;
  /** The Churches it confirms deleting whole, as `--delete-churches`. */
  deleteChurches?: string[];
}

/** `operator delete-account --environment staging --user-id <id> --confirm <id> …`. */
function operatorDeletes({
  userId,
  accountDeletion,
  deleteChurches = [],
}: OperatorDeletesInput) {
  return runOperatorCommand({
    db,
    billing: operatorBilling,
    accountDeletion,
    argv: [
      'delete-account',
      '--environment',
      'staging',
      '--user-id',
      userId,
      '--confirm',
      userId,
      ...(deleteChurches.length > 0
        ? ['--delete-churches', deleteChurches.join(',')]
        : []),
    ],
    connected: {
      environment: 'staging',
      database: 'church_staging',
      role: 'church_staging',
    },
  });
}

interface ArrangedWithAuthorization extends Arranged {
  authorization: Awaited<
    ReturnType<typeof fake.createAuthorization>
  >['authorization'];
}

/**
 * `arrange()` with a live Pix Automático authorization, as the third test
 * above writes it, and its Admin's own account deleted, so the Owner is the
 * Church's only member and the operator may delete it whole (#1545 W8).
 */
async function arrangeSoleOwner(): Promise<ArrangedWithAuthorization> {
  const arranged = await arrange();
  at('2027-05-02 10:00');
  const { authorization } = await fake.createAuthorization({
    customer: arranged.customer,
    contractId: CHURCH.replaceAll('-', ''),
    reference: 'b111c0de-1850-4000-8000-000000000001',
    amountCents: 9900,
    startDay: day('2027-06-01'),
  });
  await db.insert(pixAutomaticAuthorization).values({
    churchId: CHURCH,
    provider: 'fake',
    reference: authorization.authorizationId,
    state: 'pending',
    createdAt: new Date('2027-05-02T13:00:00.000Z'),
  });
  at('2027-05-02 12:00');
  await operatorDeletes({
    userId: ADMIN,
    accountDeletion: server.root.operatorAccountDeletion,
  });
  return { ...arranged, authorization };
}

/** Every table's rows, hashed: equal snapshots mean no row changed. */
async function snapshotDatabase(): Promise<Record<string, string>> {
  const { tables } = await readCatalog({ db });
  const snapshot: Record<string, string> = {};
  for (const table of tables) {
    const { rows } = await db.execute<{ hash: string | null }>(sql`
      select md5(string_agg(whole_row::text, '|' order by whole_row::text)) as hash
      from ${sql.identifier(table)} as whole_row`);
    snapshot[table] = rows[0]?.hash ?? '';
  }
  return snapshot;
}

/** Deletes the Church row, then fails: the deletion's last step for it, after Billing's. */
class FailingAfterChurchRepository extends DrizzleAccountDeletionRepository {
  override async deleteChurch(input: DeleteWholeChurchInput): Promise<void> {
    await super.deleteChurch(input);
    throw new Error('The deletion failed after Billing’s step.');
  }
}

beforeAll(async () => {
  server = await startUserHeaderApp({
    errorReporter: reporter,
    paymentProvider: steerable.provider,
  });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  reporter.reports.length = 0;
  steerable.release('deleteCustomer');
  steerable.release('ensureCustomer');
});

afterEach(() => {
  resetClock();
});

describe('a Church deleted whole: Billing’s step (#1545 W8, Q24)', () => {
  it('drops its R$ 0 Bills, Billed months, hints and customer row, keeping the Bills with an amount', async () => {
    const arranged = await arrange();
    expect(
      await db
        .select({ id: paymentHint.id })
        .from(paymentHint)
        .where(eq(paymentHint.churchId, CHURCH)),
    ).toHaveLength(1);

    await deleteChurchWhole('2027-05-03 10:00');

    expect(await billStateOf(arranged.january)).toBeUndefined();
    for (const kept of [arranged.february, arranged.april, arranged.may]) {
      // list-order: a lookup by primary key
      const [row] = await db
        .select({ churchId: bill.churchId })
        .from(bill)
        .where(eq(bill.id, kept));
      expect(row).toEqual({ churchId: null });
    }
    expect(await billStateOf(arranged.february)).toMatchObject({
      status: 'forgiven',
    });
    expect(await billStateOf(arranged.april)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
    expect(
      await db
        .select()
        .from(billedMonth)
        .where(eq(billedMonth.churchId, CHURCH)),
    ).toEqual([]);
    expect(await db.select().from(paymentHint)).toEqual([]);
    expect(await db.select().from(providerCustomer)).toEqual([]);
    // Only the provider's reference and the Church's id: no name, no document.
    expect(await cleanUps()).toEqual([
      {
        provider: 'fake',
        kind: 'delete-church-customers',
        reference: CHURCH,
      },
    ]);
  });

  it('keeps every invoice row of its Bills above R$ 0, unchanged (#1954)', async () => {
    const { april, may } = await arrange();
    const at = new Date('2027-05-01T12:00:00.000Z');
    const sent = { provider: 'fake', origin: 'job', createdAt: at } as const;
    await db.insert(serviceInvoice).values([
      { ...sent, billId: april, state: 'refused' },
      {
        ...sent,
        billId: april,
        state: 'authorised',
        sentAt: at,
        providerInvoiceId: 'invoice-1',
      },
      { ...sent, billId: may, state: 'waiting' },
    ]);
    const invoices = () =>
      db.select().from(serviceInvoice).orderBy(asc(serviceInvoice.id));
    const before = await invoices();

    await deleteChurchWhole('2027-05-03 10:00');

    expect(before).toHaveLength(3);
    expect(await invoices()).toEqual(before);
  });

  it('deletes the customer at the provider after the commit, which cancels its payable charge', async () => {
    const arranged = await arrange();
    await deleteChurchWhole('2027-05-03 10:00');
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(false);

    await tick('2027-05-03 10:02');

    expect(await fakeCustomerDeleted(arranged.customer)).toBe(true);
    expect(
      (await fake.getCharge({ chargeId: arranged.mayCharge }))?.state,
    ).toEqual({ status: 'cancelled' });
    expect(await cleanUps()).toEqual([]);
  });

  it('cancels its live Pix Automático authorization at the provider before deleting the customer', async () => {
    const arranged = await arrange();
    at('2027-05-02 10:00');
    const { authorization } = await fake.createAuthorization({
      customer: arranged.customer,
      contractId: CHURCH.replaceAll('-', ''),
      reference: 'b111c0de-1792-4000-8000-000000000001',
      amountCents: 9900,
      startDay: day('2027-06-01'),
    });
    await db.insert(pixAutomaticAuthorization).values({
      churchId: CHURCH,
      provider: 'fake',
      reference: authorization.authorizationId,
      state: 'pending',
      createdAt: new Date('2027-05-02T13:00:00.000Z'),
    });

    await deleteChurchWhole('2027-05-03 10:00');

    expect(await db.select().from(pixAutomaticAuthorization)).toEqual([]);
    // Only the provider's references, the authorization's cancelled first.
    expect(
      (await cleanUps()).toSorted((left, right) =>
        left.kind.localeCompare(right.kind),
      ),
    ).toEqual([
      {
        provider: 'fake',
        kind: 'cancel-authorization',
        reference: authorization.authorizationId,
      },
      {
        provider: 'fake',
        kind: 'delete-church-customers',
        reference: CHURCH,
      },
    ]);
    await tick('2027-05-03 10:02');

    expect((await fake.getAuthorization(authorization))?.status).toBe(
      'cancelled',
    );
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(true);
    expect(await cleanUps()).toEqual([]);
  });

  it('retries a failed delete with backoff and reports the 5th failure once', async () => {
    const arranged = await arrange();
    steerable.steer('deleteCustomer', async () => {
      throw new Error('The provider is down.');
    });
    await deleteChurchWhole('2027-05-03 10:00');
    const reports = () =>
      reporter.reports.filter(
        ({ tags }) => tags?.timed_job === 'billing.clean-provider',
      );

    for (const wallClock of ['10:02', '10:04', '10:06', '10:08']) {
      await tick(`2027-05-03 ${wallClock}`);
    }
    expect(reports()).toEqual([]);
    await tick('2027-05-03 10:10');
    expect(reports()).toHaveLength(1);
    await tick('2027-05-03 10:12');
    expect(reports()).toHaveLength(1);
    expect(await cleanUps()).toHaveLength(1);

    steerable.release('deleteCustomer');
    await tick('2027-05-03 10:14');
    expect(await cleanUps()).toEqual([]);
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(true);
  });

  it('deletes a hint stored before its charge was, naming the Church’s charge with no Church', async () => {
    const arranged = await arrange();
    const hint = (eventId: string, chargeReference: string) => ({
      provider: 'fake' as const,
      eventId,
      type: 'PAYMENT_UPDATED',
      chargeReference,
      churchId: null,
      receivedAt: new Date('2027-05-02T13:00:00.000Z'),
    });
    await db
      .insert(paymentHint)
      .values([
        hint('evt-church-charge', arranged.mayCharge),
        hint('evt-stranger', 'pay_000000000999'),
      ]);

    await deleteChurchWhole('2027-05-03 10:00');

    expect(
      await db
        .select({ eventId: paymentHint.eventId })
        .from(paymentHint)
        .orderBy(asc(paymentHint.eventId)),
    ).toEqual([{ eventId: 'evt-stranger' }]);
  });

  it('removes the customer the provider created while our save was lost, found by the Church’s id', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2026-01-01'),
    });
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-03-01'),
      count: 212,
    });
    at('2027-03-20 10:00');
    await saveBillingProfile({ server, as: `${SLUG}-owner`, church: CHURCH });
    let created = '';
    steerable.steer('ensureCustomer', async (input) => {
      created = (await fake.ensureCustomer(input)).customer;
      throw new Error('The answer was lost.');
    });
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');
    expect(await db.select().from(providerCustomer)).toEqual([]);
    expect(created).not.toBe('');

    await deleteChurchWhole('2027-05-03 10:00');

    expect(await cleanUps()).toEqual([
      { provider: 'fake', kind: 'delete-church-customers', reference: CHURCH },
    ]);
    await tick('2027-05-03 10:02');
    expect(await fakeCustomerDeleted(created)).toBe(true);
    expect(await cleanUps()).toEqual([]);
  });

  it('removes the customer the provider created for a Church deleted while it answered', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2026-01-01'),
    });
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-03-01'),
      count: 212,
    });
    at('2027-03-20 10:00');
    await saveBillingProfile({ server, as: `${SLUG}-owner`, church: CHURCH });
    let created = '';
    steerable.steer('ensureCustomer', async (input) => {
      await deleteChurchWhole('2027-04-01 00:05');
      // billing.clean-provider ran meanwhile, before the customer existed.
      await db.delete(providerCleanUp);
      const ensured = await fake.ensureCustomer(input);
      created = ensured.customer;
      return ensured;
    });

    // April's Bill is issued and charged in this tick.
    await tick('2027-04-01 00:05');
    await tick('2027-04-01 00:07');

    expect(created).not.toBe('');
    expect(await db.select().from(providerCustomer)).toEqual([]);
    expect(await fakeCustomerDeleted(created)).toBe(true);
    expect(await cleanUps()).toEqual([]);
  });

  it('never charges a kept Bill with no Church, nor shows it in any Church’s reads', async () => {
    const arranged = await arrange();
    await deleteChurchWhole('2027-05-03 10:00');
    await tick('2027-05-03 10:02');
    // The daily reconciliation, past 10:02, reads May's charge again.
    await tick('2027-05-04 10:05');

    expect(await chargesOf(arranged.may)).toEqual([
      { reference: arranged.mayCharge, state: 'cancelled' },
    ]);
    const response = await server.call({
      as: `${OTHER_SLUG}-owner`,
      church: OTHER,
      method: 'GET',
      path: `/billing/bills/${arranged.may}/payment`,
    });
    expect(response.statusCode).toBe(404);
  });

  it('still records a refund that arrives later on a kept paid Bill', async () => {
    const arranged = await arrange();
    await deleteChurchWhole('2027-05-03 10:00');
    at('2027-05-10 10:00');
    await deliver(
      (await fake.refund({ chargeId: arranged.aprilCharge })).eventId,
    );

    await tick('2027-05-10 10:02');

    expect((await historyOf(arranged.april)).at(-1)).toEqual({
      reference: arranged.aprilCharge,
      kind: 'refunded',
      amountCentavos: 9900,
      happenedOn: '2027-05-10',
    });
  });

  it('leaves a refunded Bill of a deleted Church unpaid, with no Church, and never overdue', async () => {
    const arranged = await arrange();
    await deleteChurchWhole('2027-05-03 10:00');
    at('2027-05-10 10:00');
    await deliver(
      (await fake.refund({ chargeId: arranged.aprilCharge })).eventId,
    );
    await tick('2027-05-10 10:02');

    // list-order: a lookup by primary key
    const [row] = await db
      .select({
        status: bill.status,
        churchId: bill.churchId,
        dueOn: bill.dueOn,
        backToUnpaidAt: bill.backToUnpaidAt,
      })
      .from(bill)
      .where(eq(bill.id, arranged.april));
    if (!row) throw new Error("April's Bill is kept");
    expect(row).toMatchObject({ status: 'unpaid', churchId: null });
    expect(row.backToUnpaidAt).not.toBeNull();
    expect(
      isOverdue({
        bill: {
          status: 'unpaid',
          hasChurch: row.churchId !== null,
          dueOn: fromDateColumn({ date: row.dueOn }),
          hadPayerOnDueDay: true,
          firstChargeOn: day('2027-04-01'),
          reopenedOn: day('2027-05-10'),
          billingBackOn: null,
        },
        today: day('2027-12-31'),
      }),
    ).toBe(false);
  });
});

describe('a Church deleted whole through operator delete-account (#1850)', () => {
  let log: MockInstance;

  beforeEach(() => {
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    log.mockRestore();
  });

  it('keeps its Bills with an amount, drops the rest of its Billing, and cleans the provider after the commit', async () => {
    const arranged = await arrangeSoleOwner();
    const aprilLines = await db
      .select({ id: billLine.id })
      .from(billLine)
      .where(eq(billLine.billId, arranged.april))
      .orderBy(asc(billLine.id));
    const aprilHistory = await historyOf(arranged.april);
    expect(aprilLines).not.toEqual([]);
    expect(aprilHistory).not.toEqual([]);

    at('2027-05-03 10:00');
    await operatorDeletes({
      userId: OWNER,
      accountDeletion: server.root.operatorAccountDeletion,
      deleteChurches: [CHURCH],
    });

    expect(log.mock.calls.flat().join('\n')).toContain(
      `Account ${OWNER} deleted. Churches deleted whole: ${CHURCH}.`,
    );
    // Kept, with no Church: the Bills with an amount, with their lines,
    // payment history and payer (owner, 2026-12-22). February's was settled
    // before the Billing Profile was saved, so it has no payer.
    const payer = { legalName: 'Igreja Semente', document: '11222333000181' };
    for (const [kept, keptPayer] of [
      [arranged.february, { legalName: null, document: null }],
      [arranged.april, payer],
      [arranged.may, payer],
    ] as const) {
      // list-order: a lookup by primary key
      const [row] = await db
        .select({
          churchId: bill.churchId,
          legalName: bill.payerLegalName,
          document: bill.payerDocument,
        })
        .from(bill)
        .where(eq(bill.id, kept));
      expect(row).toEqual({ churchId: null, ...keptPayer });
    }
    expect(await billStateOf(arranged.april)).toMatchObject({
      status: 'paid',
      paidOn: '2027-04-05',
    });
    expect(
      await db
        .select({ id: billLine.id })
        .from(billLine)
        .where(eq(billLine.billId, arranged.april))
        .orderBy(asc(billLine.id)),
    ).toEqual(aprilLines);
    expect(await historyOf(arranged.april)).toEqual(aprilHistory);
    // Gone with the Church: the R$ 0 Bill, the Billed months, the payment
    // hint, the Billing Profile, the customer row and the authorization row.
    expect(await billStateOf(arranged.january)).toBeUndefined();
    expect(
      await db
        .select()
        .from(billedMonth)
        .where(eq(billedMonth.churchId, CHURCH)),
    ).toEqual([]);
    expect(await db.select().from(paymentHint)).toEqual([]);
    expect(
      await db
        .select()
        .from(billingProfile)
        .where(eq(billingProfile.churchId, CHURCH)),
    ).toEqual([]);
    expect(await db.select().from(providerCustomer)).toEqual([]);
    expect(await db.select().from(pixAutomaticAuthorization)).toEqual([]);
    // Nothing at the provider yet: that is after the commit.
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(false);

    await tick('2027-05-03 10:02');

    expect((await fake.getAuthorization(arranged.authorization))?.status).toBe(
      'cancelled',
    );
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(true);
    expect(await cleanUps()).toEqual([]);
  });

  it('rolls everything back when the deletion fails after Billing’s step, leaving no clean-up', async () => {
    const arranged = await arrangeSoleOwner();
    const failing = createCompositionRoot({
      objectStorage: new InMemoryObjectStorage(),
      emailSender: server.emailSender,
      paymentProvider: steerable.provider,
      accountDeletionRepository: new FailingAfterChurchRepository({ db }),
      webShell: {
        publicOrigin: env.CORS_ORIGIN,
        readIndexHtml: async () => '',
      },
    }).operatorAccountDeletion;
    const before = await snapshotDatabase();

    at('2027-05-03 10:00');
    await expect(
      operatorDeletes({
        userId: OWNER,
        accountDeletion: failing,
        deleteChurches: [CHURCH],
      }),
    ).rejects.toThrow('The deletion failed after Billing’s step.');

    expect(await snapshotDatabase()).toEqual(before);
    expect(await cleanUps()).toEqual([]);
    await tick('2027-05-03 10:02');
    expect(await fakeCustomerDeleted(arranged.customer)).toBe(false);
    expect(
      (await fake.getAuthorization(arranged.authorization))?.status,
    ).not.toBe('cancelled');
  });
});
