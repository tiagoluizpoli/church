import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  bill,
  billingProfile,
  charge,
  churchModule,
  member,
  operatorAction,
  organization,
  outboxMessage,
  runtimeConfiguration,
  serviceInvoice,
  user,
} from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { CountMembersJob } from '@/modules/billing/application/count-members-job';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { ProviderChargeState } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleBillingStatusRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-status.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { buildChurch } from '@/seeds/builders/church';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import { dateAt } from '@/tests/test-support/billing-lock';
import { buildBillingStanding } from '@/tests/test-support/billing-standing';
import {
  buildBillChurch,
  buildPrices,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import { buildPerson } from '@/tests/test-support/church-modules';
import {
  COURTESY_REASON,
  courtesyCommands,
  operator,
} from '@/tests/test-support/courtesy';
import { insertBill } from '@/tests/test-support/invoice-bills';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { buildPayments, buildTestFake } from '@/tests/test-support/payments';
import { countStatementsOf } from '@/tests/test-support/statement-count';

// Spec #1554, section 7, 2027 in America/Sao_Paulo, Escala R$ 99,00.
// Read Mon 19/04. March due Wed 10/03, overdue Sat 13/03; April due Sat 10/04,
// overdue Thu 15/04. Days count from the Grace timeline's start, as the app
// counts them: 10/03 → 19/04 is 40, 10/04 → 19/04 is 9. The 90-day listing of
// partial refunds reaches back to 19/01 (12 + 28 + 31 + 19).

const READ_AT = '2027-04-19 10:00';
const day = (value: string) => parseCalendarDay({ value });
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });

const payments = buildPayments({
  provider: buildTestFake(),
  errorReporter: new RecordingErrorReporter(),
});

const billingStatus = () =>
  operator('billing-status', '--environment', 'staging');

const COLUMNS = [
  'church',
  'state',
  'overdue',
  'lock',
  'courtesy',
  'modules',
  'members',
  'near',
  'review',
] as const;
type Row = Record<(typeof COLUMNS)[number], string>;

/** The printed table as rows by column, its footer and the lines after it apart. */
async function report() {
  const lines = await billingStatus();
  const end = lines.findIndex((line) => line.includes('; overdue total '));
  const footer = lines[end];
  // `operator` runs with no invoice provider: the line is always this one.
  expect(lines[end + 1]).toMatch(/^Invoices: off, BILLING_PROVIDER=off/);
  const after = lines.slice(end + 2);
  const rows = lines.slice(1, end).map((line) => {
    const cells = line.split('|').map((cell) => cell.trim());
    return Object.fromEntries(
      COLUMNS.map((column, index) => [column, cells[index] ?? '']),
    ) as Row;
  });
  return { rows, footer, after };
}

const rowOf = async (slug: string): Promise<Row> => {
  const { rows } = await report();
  const row = rows.find(({ church }) => church === `${slug} (${slug})`);
  if (!row) throw new Error(`No row of ${slug}`);
  return row;
};

const row = (slug: string, cells: Partial<Row>): Row => ({
  church: `${slug} (${slug})`,
  state: 'Paying',
  overdue: '',
  lock: '',
  courtesy: '',
  modules: 'scheduling: on',
  members: '',
  near: '',
  review: '',
  ...cells,
});

interface ChurchOfInput {
  slug: string;
  /** Long past by default: its Trial is over. */
  trialStartDay?: string;
}

async function churchOf({
  slug,
  trialStartDay = '2026-11-01',
}: ChurchOfInput): Promise<string> {
  const id = randomUUID();
  await buildBillChurch({ id, slug, trialStartDay: day(trialStartDay) });
  return id;
}

const setScheduling = (
  churchId: string,
  values: Partial<typeof churchModule.$inferInsert>,
) =>
  db
    .update(churchModule)
    .set(values)
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );

const marchOf = (churchId: string) =>
  insertDueBill({
    churchId,
    month: '2027-03-01',
    dueOn: '2027-03-10',
    chargedAt: saoPaulo('2027-03-01 00:01'),
  });

/** A second charge of the Bill: the old boleto beside the Pix. */
async function secondCharge(billId: string): Promise<string> {
  const reference = `old-boleto-${billId}`;
  await db.insert(charge).values({
    billId,
    provider: 'fake',
    reference,
    kind: 'ordinary',
    state: 'cancelled',
    createdAt: dateAt('2027-03-01 00:02'),
    stateReadAt: dateAt('2027-03-01 00:02'),
  });
  return reference;
}

interface LearnInput {
  billId: string;
  /** Omitted: the Bill's first charge. */
  chargeId?: string;
  on: string;
  state: ProviderChargeState;
}

/** The provider's state of a charge, applied by Billing's own rule (#1789). */
async function learn({
  billId,
  chargeId = `charge-${billId}`,
  on,
  state,
}: LearnInput) {
  at(on);
  await payments.paymentApplier.apply({
    charge: {
      chargeId,
      customer: 'customer',
      reference: billId,
      amountCents: 9900,
      dueDay: day('2027-03-10'),
      state,
      paidWith: null,
      receiptUrl: null,
    },
    readAt: saoPaulo(on),
  });
  at(READ_AT);
}

const paid = (paidOn: string): ProviderChargeState => ({
  status: 'paid',
  paidOn: day(paidOn),
});

const refunded = (
  refundedOn: string,
  refundedCents = 9900,
): ProviderChargeState => ({
  status: 'refunded',
  paidOn: day('2027-03-08'),
  refundedOn: day(refundedOn),
  refundedCents,
  whole: refundedCents === 9900,
});

const statusOfBill = async (billId: string) => {
  const [stored] = await db
    .select({ status: bill.status })
    .from(bill)
    .where(eq(bill.id, billId));
  return stored?.status;
};

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  await setUpOperator();
  at(READ_AT);
});

afterEach(() => {
  resetClock();
});

describe('operator billing-status', () => {
  it('one Church in each State, the footer, the app agreeing on the overdue one, and nothing written', async () => {
    const locked = await churchOf({ slug: 'a-locked' });
    await marchOf(locked);
    await setScheduling(locked, {
      lockedSince: dateAt('2027-03-25 00:00'),
    });
    const overdue = await churchOf({ slug: 'b-overdue' });
    await insertDueBill({
      churchId: overdue,
      month: '2027-04-01',
      dueOn: '2027-04-10',
      chargedAt: saoPaulo('2027-04-01 00:01'),
    });
    await churchOf({ slug: 'c-courtesy' });
    at('2027-03-01 10:00');
    await courtesyCommands('c-courtesy').grant('2027-06-30');
    at(READ_AT);
    await churchOf({ slug: 'd-trial', trialStartDay: '2027-04-01' });
    const paying = await churchOf({ slug: 'e-paying' });
    await setHighestCount({
      churchId: paying,
      month: day('2027-04-01'),
      count: 200,
    });
    const free = await churchOf({ slug: 'f-free' });
    await setScheduling(free, { isOn: false });
    const written = async () => ({
      actions: await db.select().from(operatorAction),
      messages: await db.select().from(outboxMessage),
    });
    const before = await written();

    const { rows, footer } = await report();

    expect(rows).toEqual([
      row('a-locked', {
        state: 'Locked',
        overdue: '1, R$ 99.00, 40 days',
        lock: 'locked since 2027-03-25 00:00',
        modules: 'scheduling: locked',
      }),
      row('b-overdue', {
        state: 'Overdue',
        overdue: '1, R$ 99.00, 9 days',
      }),
      row('c-courtesy', { state: 'Courtesy', courtesy: 'until 2027-06-30' }),
      row('d-trial', {
        state: 'Trial',
        modules: 'scheduling: Trial until 2027-04-30',
      }),
      row('e-paying', { members: '200, 151–500' }),
      row('f-free', { state: 'No paid module', modules: 'scheduling: off' }),
    ]);
    expect(footer).toBe(
      'Locked 1, Overdue 1, Courtesy 1, Trial 1, Paying 1, No paid module 1; overdue total R$ 198.00',
    );
    expect(await written()).toEqual(before);

    const standing = await buildBillingStanding().getStanding({
      churchId: ChurchId.from(overdue),
      logError: () => {},
    });
    expect(
      standing.overdueBills.map(({ amountCentavos, daysLate }) => ({
        amountCentavos,
        daysLate,
      })),
    ).toEqual([{ amountCentavos: 9900, daysLate: 9 }]);
  });

  it('two overdue Bills of one Church: both counted, days since the oldest', async () => {
    const churchId = await churchOf({ slug: 'two' });
    await marchOf(churchId);
    await insertDueBill({
      churchId,
      month: '2027-04-01',
      dueOn: '2027-04-10',
      chargedAt: saoPaulo('2027-04-01 00:01'),
    });

    expect(await rowOf('two')).toEqual(
      row('two', { state: 'Overdue', overdue: '2, R$ 198.00, 40 days' }),
    );
  });

  it('still lists every debt while billing is off, and counts from the day it came back (#1912)', async () => {
    await marchOf(await churchOf({ slug: 'owes' }));
    const overdue = row('owes', {
      state: 'Overdue',
      overdue: '1, R$ 99.00, 40 days',
    });
    const setSwitch = (value: unknown) =>
      db
        .insert(runtimeConfiguration)
        .values({ code: 'billing_switch', value })
        .onConflictDoUpdate({
          target: runtimeConfiguration.code,
          set: { value },
        });

    await setSwitch('off');
    expect(await rowOf('owes')).toEqual(overdue);

    // Back on Mon 05/04: late from Thu 08/04, 14 days on 19/04.
    await setSwitch({ onSince: saoPaulo('2027-04-05 10:00') });
    expect(await rowOf('owes')).toEqual({
      ...overdue,
      overdue: '1, R$ 99.00, 14 days',
    });
  });

  it('prints a Church name without its control characters', async () => {
    const churchId = await churchOf({ slug: 'typed' });
    await db
      .update(organization)
      .set({ name: 'Igreja\nNova\u001b[31m' })
      .where(eq(organization.id, churchId));

    const { rows } = await report();

    expect(rows.map(({ church }) => church)).toEqual([
      'Igreja Nova [31m (typed)',
    ]);
  });

  it('a Church under a Courtesy and locked reads Locked', async () => {
    const churchId = await churchOf({ slug: 'both' });
    await courtesyCommands('both').grant();
    await setScheduling(churchId, {
      lockedSince: dateAt('2027-03-25 00:00'),
    });

    expect(await rowOf('both')).toEqual(
      row('both', {
        state: 'Locked',
        courtesy: 'open',
        lock: 'locked since 2027-03-25 00:00',
        modules: 'scheduling: locked',
      }),
    );
  });

  it('a Waiver committed between two statements: still locked with its Bill overdue', async () => {
    const churchId = await churchOf({ slug: 'waived' });
    const billId = await marchOf(churchId);
    await setScheduling(churchId, { lockedSince: dateAt('2027-03-25 00:00') });
    const { listUnpaidBills } = DrizzleBillingStatusRepository.prototype;
    const spy = vi
      .spyOn(DrizzleBillingStatusRepository.prototype, 'listUnpaidBills')
      .mockImplementationOnce(async function (
        this: DrizzleBillingStatusRepository,
        ...input
      ) {
        // The Modules are read already; the Waiver ends the Lock with the debt.
        await db.transaction(async (tx) => {
          await tx
            .update(bill)
            .set({ status: 'forgiven', forgivenReason: 'waived' })
            .where(eq(bill.id, billId));
          await tx
            .update(churchModule)
            .set({ lockedSince: null })
            .where(eq(churchModule.churchId, churchId));
        });
        return listUnpaidBills.apply(this, input);
      });

    try {
      expect(await rowOf('waived')).toEqual(
        row('waived', {
          state: 'Locked',
          overdue: '1, R$ 99.00, 40 days',
          lock: 'locked since 2027-03-25 00:00',
          modules: 'scheduling: locked',
        }),
      );
    } finally {
      spy.mockRestore();
    }
    expect(await rowOf('waived')).toEqual(row('waived', {}));
  });

  it('a Lock that waits: asked Sun 31/01 21:45 during the vigil, read 23:00', async () => {
    const churchId = await churchOf({ slug: 'vigil' });
    await setScheduling(churchId, {
      lockRequestedAt: dateAt('2027-01-31 21:45'),
      lockLatestAt: dateAt('2027-02-01 21:45'),
    });
    at('2027-01-31 23:00');

    expect(await rowOf('vigil')).toEqual(
      row('vigil', { lock: 'waiting until 2027-02-01 21:45' }),
    );
  });

  it('a turn-off that waits for the month end', async () => {
    const churchId = await churchOf({ slug: 'leaving' });
    await setScheduling(churchId, {
      offRequestedAt: dateAt('2027-04-05 10:00'),
      offAppliesNotBefore: dateAt('2027-05-01 00:00'),
    });

    expect(await rowOf('leaving')).toEqual(
      row('leaving', {
        modules: 'scheduling: turning off on 2027-05-01',
      }),
    );
  });
});

describe('the Review', () => {
  let churchId: string;
  let billId: string;
  beforeEach(async () => {
    churchId = await churchOf({ slug: 'review' });
    billId = await marchOf(churchId);
  });
  const reviewCell = async () => (await rowOf('review')).review;

  it('paid twice, by Pix Mon 08/03 and the old boleto Tue 09/03, until a refund of one is learnt; the Bill stays paid', async () => {
    const boleto = await secondCharge(billId);
    await learn({ billId, on: '2027-03-08 12:00', state: paid('2027-03-08') });
    await learn({
      billId,
      chargeId: boleto,
      on: '2027-03-09 12:00',
      state: paid('2027-03-09'),
    });
    expect(await reviewCell()).toBe('2027-03 paid twice, R$ 99.00 to refund');

    await learn({
      billId,
      on: '2027-03-10 12:00',
      state: refunded('2027-03-10'),
    });

    expect(await reviewCell()).toBe('');
    expect(await statusOfBill(billId)).toBe('paid');
  });

  it('paid twice with R$ 20,00 returned on one payment: R$ 79,00 left, and the partial refund keeps its own line', async () => {
    const boleto = await secondCharge(billId);
    await learn({ billId, on: '2027-03-08 12:00', state: paid('2027-03-08') });
    await learn({
      billId,
      chargeId: boleto,
      on: '2027-03-09 12:00',
      state: paid('2027-03-09'),
    });
    await learn({
      billId,
      on: '2027-04-12 12:00',
      state: refunded('2027-04-12', 2000),
    });

    expect(await reviewCell()).toBe(
      '2027-03 paid twice, R$ 79.00 to refund; 2027-03 partial refund R$ 20.00 on 2027-04-12',
    );
  });

  it('paid after a Waiver (P1), until its refund is learnt', async () => {
    await db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
    await learn({ billId, on: '2027-03-12 10:00', state: paid('2027-03-10') });
    expect(await reviewCell()).toBe(
      '2027-03 paid after a Waiver, R$ 99.00 to refund',
    );

    await learn({
      billId,
      on: '2027-03-15 10:00',
      state: refunded('2027-03-15'),
    });

    expect(await reviewCell()).toBe('');
  });

  const NO_CHURCH_FOOTER =
    'Locked 0, Overdue 0, Courtesy 0, Trial 0, Paying 0, No paid module 0; overdue total R$ 0.00';
  const waive = () =>
    db
      .update(bill)
      .set({ status: 'forgiven', forgivenReason: 'waived' })
      .where(eq(bill.id, billId));
  const deleteChurch = () =>
    db.delete(organization).where(eq(organization.id, churchId));

  it('paid after a Waiver and its Church deleted before the refund: listed apart by Bill ID, month and amount, no name, outside the live totals', async () => {
    await waive();
    await learn({ billId, on: '2027-03-12 10:00', state: paid('2027-03-10') });
    await deleteChurch();

    expect(await report()).toEqual({
      rows: [],
      footer: NO_CHURCH_FOOTER,
      after: [
        'To refund on Bills of deleted Churches:',
        `Bill ${billId}: 2027-03 paid after a Waiver, R$ 99.00 to refund`,
      ],
    });

    await learn({
      billId,
      on: '2027-03-15 10:00',
      state: refunded('2027-03-15'),
    });
    expect((await report()).after).toEqual([]);
  });

  it('a payment of a waived Bill learnt after its Church was deleted: listed apart', async () => {
    await waive();
    await deleteChurch();
    await learn({ billId, on: '2027-03-12 10:00', state: paid('2027-03-10') });

    expect(await report()).toEqual({
      rows: [],
      footer: NO_CHURCH_FOOTER,
      after: [
        'To refund on Bills of deleted Churches:',
        `Bill ${billId}: 2027-03 paid after a Waiver, R$ 99.00 to refund`,
      ],
    });
  });

  it.each([
    ['2027-04-12', '2027-03 partial refund R$ 20.00 on 2027-04-12'],
    ['2027-01-19', '2027-03 partial refund R$ 20.00 on 2027-01-19'],
    ['2027-01-18', ''],
  ])('a partial refund of %s', async (refundedOn, line) => {
    await learn({ billId, on: '2027-03-08 12:00', state: paid('2027-03-08') });
    await learn({
      billId,
      on: '2027-04-12 12:00',
      state: refunded(refundedOn, 2000),
    });

    expect(await reviewCell()).toBe(line);
  });
});

describe('the near flag', () => {
  it('flags 136 members, the count the "approaching" notice went for', async () => {
    const churchId = await churchOf({ slug: 'near' });
    // The Owner and the Admin are two of the 136.
    for (let index = 0; index < 134; index += 1) {
      await buildPerson({ key: `near-${index}`, church: churchId });
    }
    const job = new CountMembersJob({
      churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
      memberCountRepository: new DrizzleMemberCountRepository({ db }),
      courtesyRepository: new DrizzleCourtesyRepository({ db }),
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
      priceTableRepository: new DrizzlePriceTableRepository({ db }),
      notifications: new ChurchNotifications({
        outboxRepository: new DrizzleOutboxRepository({ db }),
        churchIdentity: nullChurchIdentity,
        schemas: billingNotificationRequestDataSchemas,
        namedFields: notificationNamedFields,
      }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      policy: appConfig.billing,
    });

    await job.run();

    const messages = await db.select().from(outboxMessage);
    expect(
      messages.map(({ payload }) => (payload as { kind: string }).kind),
    ).toContain('member_range_approaching');
    expect(await rowOf('near')).toEqual(
      row('near', { members: '136, 0–150', near: '⚑' }),
    );
  });
});

describe('what it reads and prints', () => {
  it('runs the same number of statements for 3 Churches and for 300', async () => {
    const build = async (from: number, to: number) => {
      for (let index = from; index < to; index += 1) {
        const churchId = randomUUID();
        await buildChurch({
          db,
          id: churchId,
          name: `church-${index}`,
          slug: `church-${index}`,
          timezone: 'America/Sao_Paulo',
          trialStartDay: day('2026-11-01'),
        });
        const billId = await insertBill({
          churchId,
          month: day('2027-03-01'),
          status: 'paid',
          totalCentavos: 9900,
          paidOn: day('2027-03-05'),
        });
        await db.insert(serviceInvoice).values({
          billId,
          provider: 'fake',
          state: 'refused',
          origin: 'job',
          createdAt: dateAt('2027-03-05 12:10'),
        });
      }
    };
    await build(0, 3);
    const small = await countStatementsOf({ work: billingStatus });

    await build(3, 300);
    const large = await countStatementsOf({ work: billingStatus });

    // Header, footer and the invoices line beside a row per Church.
    expect(large.result).toHaveLength(303);
    const listed = large.result.filter((line) =>
      line.endsWith('| 2027-03 invoice refused'),
    );
    expect(listed).toHaveLength(300);
    expect(large.statements).toBe(small.statements);
  }, 60_000);

  it('prints no payer, document, billing email, person or Operator Action reason', async () => {
    const cnpj = await churchOf({ slug: 'cnpj' });
    await marchOf(cnpj);
    const cpf = await churchOf({ slug: 'cpf' });
    await marchOf(cpf);
    await db.insert(billingProfile).values({
      churchId: cpf,
      legalName: 'Joana Pagadora',
      documentType: 'cpf',
      document: '52998224725',
      email: 'joana@pagadora.test',
      street: 'Rua Secreta',
      number: '7',
      bairro: 'Centro',
      city: 'Campinas',
      uf: 'SP',
      cep: '13010001',
      savedAt: dateAt('2027-02-01 10:00'),
    });
    await db
      .update(bill)
      .set({
        payerLegalName: 'Joana Pagadora',
        payerDocumentType: 'cpf',
        payerDocument: '52998224725',
        payerEmail: 'joana@pagadora.test',
      })
      .where(eq(bill.churchId, cpf));
    await courtesyCommands('cpf').grant();
    const people = await db
      .select({ name: user.name, email: user.email })
      .from(user)
      .innerJoin(member, eq(member.userId, user.id));

    const output = (await billingStatus()).join('\n');

    const secrets = [
      // `insertDueBill`'s CNPJ payer.
      'Igreja Pagadora',
      '11222333000181',
      'financeiro@pagadora.test',
      'Joana Pagadora',
      '52998224725',
      'joana@pagadora.test',
      'Rua Secreta',
      COURTESY_REASON,
      ...people.flatMap(({ name, email }) => [name, email]),
    ];
    expect(people).toHaveLength(4);
    for (const secret of secrets) expect(output).not.toContain(secret);
  });

  it.each([
    [['--environment', 'staging', '--enviroment', 'staging'], 'is not a flag'],
    [['--environment', 'staging', '--environment', 'staging'], 'given twice'],
    [['--environment'], 'Missing required input: --environment'],
    [['--environment', 'staging', 'now'], 'A value without its flag'],
    [[], 'Missing required input: --environment'],
  ])('refuses %j', async (argv, refusal) => {
    await expect(operator('billing-status', ...argv)).rejects.toThrow(refusal);
  });
});
