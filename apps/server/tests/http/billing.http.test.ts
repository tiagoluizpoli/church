import { randomUUID } from 'node:crypto';
import { bill, billLine, charge, churchModule, priceTable } from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { setHighestCount } from '@/tests/test-support/bills';
import {
  buildModuleChurches,
  buildPerson,
  CHURCH,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;

const get = (as: string, path: string) =>
  server.call({ as, church: CHURCH, method: 'GET', path });

const PAYER = {
  payerLegalName: 'Igreja Semente',
  payerDocumentType: 'cnpj',
  payerDocument: '11222333000181',
  payerEmail: 'tesouraria@semente.test',
  payerStreet: 'Rua das Flores',
  payerNumber: '120',
  payerBairro: 'Centro',
  payerCity: 'Campinas',
  payerUf: 'SP',
  payerCep: '13010001',
};

interface BillRow {
  month: string;
  status?: 'unpaid' | 'paid' | 'nothing-to-pay' | 'forgiven';
  /** The day its payment counts. */
  paidOn?: string;
  paidWith?: 'pix' | 'boleto' | 'card';
  totalCentavos?: number;
  hasPayer?: boolean;
  charged?: boolean;
  /** A charge cancelled at the provider (its boleto ran out), written before any payable one. */
  cancelledCharge?: boolean;
  forgivenReason?: 'below_minimum' | 'waived';
  churchId?: string;
}

/** A Bill as `billing.issue-bills` writes it: issued on its 1st (03:00Z in São Paulo), due on the 10th. */
async function issueBill({
  month,
  status = 'unpaid',
  paidOn,
  paidWith,
  totalCentavos = 9900,
  hasPayer = true,
  charged = false,
  cancelledCharge = false,
  forgivenReason,
  churchId = CHURCH,
}: BillRow): Promise<string> {
  const id = randomUUID();
  const dueOn = `${month.slice(0, 8)}10`;
  await db.insert(bill).values({
    id,
    churchId,
    month: new Date(`${month}T00:00:00.000Z`),
    issuedAt: new Date(`${month}T03:00:00.000Z`),
    dueOn: new Date(`${dueOn}T00:00:00.000Z`),
    memberCount: 200,
    memberRange: 2,
    memberRangeFrom: 151,
    memberRangeUpTo: 500,
    totalCentavos,
    churchName: 'modules-a',
    ...(hasPayer && PAYER),
    status,
    paidOn: paidOn ? new Date(`${paidOn}T00:00:00.000Z`) : null,
    paidWith: paidWith ?? null,
    forgivenReason: forgivenReason ?? null,
  });
  if (totalCentavos > 0) {
    await db.insert(billLine).values({
      billId: id,
      module: 'scheduling',
      kind: 'full',
      firstDay: new Date(`${month}T00:00:00.000Z`),
      lastDay: new Date(`${month.slice(0, 8)}28T00:00:00.000Z`),
      days: 28,
      unitPriceReais: 99,
      amountCentavos: totalCentavos,
    });
  }
  if (cancelledCharge) {
    await db.insert(charge).values({
      billId: id,
      provider: 'fake',
      reference: randomUUID(),
      kind: 'ordinary',
      state: 'cancelled',
      createdAt: new Date(`${month}T03:01:00.000Z`),
      stateReadAt: new Date(`${month}T03:01:00.000Z`),
    });
  }
  if (charged) {
    await db.insert(charge).values({
      billId: id,
      provider: 'fake',
      reference: randomUUID(),
      kind: 'ordinary',
      state: 'payable',
      createdAt: new Date(`${month}T03:01:00.000Z`),
      stateReadAt: new Date(`${month}T03:01:00.000Z`),
    });
  }
  return id;
}

const NOVEMBER = '2026-11-01';

/** What `getBilling` and `listBills` answer for an `issueBill` row. */
const shown = (
  id: string,
  month: string,
  standing: string,
  canPay: boolean,
  extra: {
    totalCentavos?: number;
    forgivenReason?: string | null;
    paidOn?: string;
    paidWith?: string;
  } = {},
) => {
  const totalCentavos = extra.totalCentavos ?? 9900;
  return {
    id,
    month,
    issuedAt: `${month}T03:00:00.000Z`,
    dueOn: `${month.slice(0, 8)}10`,
    totalCentavos,
    standing,
    paidOn: extra.paidOn ?? null,
    paidWith: extra.paidWith ?? null,
    forgivenReason: extra.forgivenReason ?? null,
    canPay,
    canOpenReceipt: false,
    serviceInvoice: null,
    lines:
      totalCentavos > 0
        ? [
            {
              module: 'scheduling',
              kind: 'full',
              firstDay: month,
              lastDay: `${month.slice(0, 8)}28`,
              days: 28,
              unitPriceReais: 99,
              amountCentavos: totalCentavos,
            },
          ]
        : [],
  };
};

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  await buildPerson({ key: 'fin', roles: ['finance'] });
});

afterEach(() => {
  resetClock();
});

describe('getBilling', () => {
  it('answers no current Bill before the month’s is issued, with the payment method', async () => {
    const res = await get('fin', '/billing');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      isBillingOff: false,
      currentBill: null,
      billCounts: { open: 0, overdue: 0 },
      paymentMethod: 'pix-or-boleto-monthly',
      // The app's own settings: Pix Automático is off, so it has no state.
      pixAutomatic: null,
      alerts: [],
      courtesy: null,
      showsServiceInvoices: false,
    });
  });

  it('reads Em aberto with Pagar agora through the two clearing days after Tue 10/11, and Vencida from Fri 13/11', async () => {
    const id = await issueBill({ month: NOVEMBER, charged: true });

    // 10/11, 12/11 and 13/11 at 09:00 in São Paulo: the overdue rule (#1552, O1).
    setTestClock({
      instant: parseInstant({ value: '2026-11-10T12:00:00.000Z' }),
    });
    const onDueDay = await get('olga', '/billing');
    setTestClock({
      instant: parseInstant({ value: '2026-11-12T12:00:00.000Z' }),
    });
    const lastClearingDay = await get('olga', '/billing');
    setTestClock({
      instant: parseInstant({ value: '2026-11-13T12:00:00.000Z' }),
    });
    const overdueDay = await get('olga', '/billing');

    expect(onDueDay.statusCode).toBe(200);
    expect(onDueDay.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'open', true),
    );
    expect(lastClearingDay.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'open', true),
    );
    expect(overdueDay.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'overdue', true),
    );
  });

  it('reads Em aberto, never Vencida, for a payer’s Bill that has no charge yet', async () => {
    const id = await issueBill({ month: NOVEMBER });
    setTestClock({
      instant: parseInstant({ value: '2026-11-20T12:00:00.000Z' }),
    });

    const res = await get('olga', '/billing');

    expect(res.json().currentBill).toEqual(shown(id, NOVEMBER, 'open', false));
  });

  it('reads Vencida at once, Wed 11/11, for a Bill reopened by a refund learnt that day', async () => {
    const id = await issueBill({ month: NOVEMBER, charged: true });
    await db
      .update(bill)
      .set({ backToUnpaidAt: new Date('2026-11-11T13:00:00.000Z') })
      .where(eq(bill.id, id));
    setTestClock({
      instant: parseInstant({ value: '2026-11-11T14:00:00.000Z' }),
    });

    const res = await get('olga', '/billing');

    expect(res.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'overdue', true),
    );
  });

  it('offers no Pagar agora before the Bill’s charge is created', async () => {
    const id = await issueBill({ month: NOVEMBER });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toEqual(shown(id, NOVEMBER, 'open', false));
  });

  it('offers no Pagar agora on a Bill whose only charge is cancelled', async () => {
    const id = await issueBill({ month: NOVEMBER, cancelledCharge: true });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toEqual(shown(id, NOVEMBER, 'open', false));
  });

  it('shows a Bill with a cancelled and a payable charge once, with Pagar agora', async () => {
    const id = await issueBill({
      month: NOVEMBER,
      cancelledCharge: true,
      charged: true,
    });
    const october = await issueBill({
      month: '2026-10-01',
      cancelledCharge: true,
      charged: true,
    });

    const current = await get('fin', '/billing');
    const past = await get('fin', '/billing/bills');

    expect(current.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'open', true),
    );
    expect(past.json().bills).toEqual([
      shown(october, '2026-10-01', 'overdue', true),
    ]);
  });

  it('reads Sem dados de cobrança for an unpaid Bill with no payer', async () => {
    const id = await issueBill({ month: NOVEMBER, hasPayer: false });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toEqual(
      shown(id, NOVEMBER, 'no-payer', false),
    );
  });

  it('reads Paga for a paid Bill, with no Pagar agora even if a charge were left payable', async () => {
    const id = await issueBill({
      month: NOVEMBER,
      status: 'paid',
      charged: true,
    });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toEqual(shown(id, NOVEMBER, 'paid', false));
  });

  it('reads Nada a pagar for a R$ 0 Bill and for a forgiven one, with its reason', async () => {
    const zero = await issueBill({
      month: NOVEMBER,
      status: 'nothing-to-pay',
      totalCentavos: 0,
    });
    const zeroRes = await get('fin', '/billing');
    await db.delete(bill).where(eq(bill.id, zero));
    const forgiven = await issueBill({
      month: NOVEMBER,
      status: 'forgiven',
      totalCentavos: 450,
      forgivenReason: 'below_minimum',
      charged: true,
    });
    const forgivenRes = await get('fin', '/billing');

    expect(zeroRes.json().currentBill).toEqual(
      shown(zero, NOVEMBER, 'nothing-to-pay', false, { totalCentavos: 0 }),
    );
    expect(forgivenRes.json().currentBill).toEqual(
      shown(forgiven, NOVEMBER, 'nothing-to-pay', false, {
        totalCentavos: 450,
        forgivenReason: 'below_minimum',
      }),
    );
  });

  it('takes this month in the Church’s time zone: October still, at 23:30 on 31/10 in São Paulo', async () => {
    const october = await issueBill({ month: '2026-10-01', charged: true });
    await issueBill({ month: NOVEMBER });
    setTestClock({
      instant: parseInstant({ value: '2026-11-01T02:30:00.000Z' }),
    });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toEqual(
      shown(october, '2026-10-01', 'overdue', true),
    );
  });

  it('counts every unpaid Bill once, as open or overdue, whatever its month', async () => {
    // Late by the overdue rule: two past ones, one of them with no payer.
    await issueBill({ month: '2026-08-01', charged: true });
    await issueBill({ month: '2026-09-01', hasPayer: false });
    // Past its due day with no charge yet: its badge reads Em aberto.
    await issueBill({ month: '2026-10-01' });
    await issueBill({ month: NOVEMBER, charged: true });
    // None of these is owed, and one is another Church's.
    await issueBill({ month: '2026-07-01', status: 'paid' });
    await issueBill({
      month: '2026-06-01',
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    await issueBill({
      month: '2026-05-01',
      status: 'nothing-to-pay',
      totalCentavos: 0,
    });
    await issueBill({ month: '2026-08-01', churchId: OTHER_CHURCH });

    const before = await get('fin', '/billing');
    // Fri 13/11: November's clearing days are over.
    setTestClock({
      instant: parseInstant({ value: '2026-11-13T12:00:00.000Z' }),
    });
    const after = await get('fin', '/billing');

    expect(before.json().billCounts).toEqual({ open: 2, overdue: 2 });
    expect(after.json().billCounts).toEqual({ open: 1, overdue: 3 });
  });

  it('never shows another Church’s Bill', async () => {
    await issueBill({ month: NOVEMBER, churchId: OTHER_CHURCH });

    const res = await get('fin', '/billing');

    expect(res.json().currentBill).toBeNull();
  });

  it('alerts that the count nears the next Range: 135 of 150', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: '2026-10-01' }),
      count: 120,
    });
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 135,
    });

    const res = await get('fin', '/billing');

    expect(res.json().alerts).toEqual([
      {
        kind: 'approaching',
        nextRange: { from: 151, upTo: 500 },
        // The launch prices of the two Ranges.
        modules: [{ module: 'scheduling', priceReais: 50, nextPriceReais: 99 }],
      },
    ]);
  });

  it('prices the next Range as the next Bill does: a price that starts next month counts', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 135,
    });
    // 01/12 at 00:00 in São Paulo.
    const effectiveFrom = new Date('2026-12-01T03:00:00.000Z');
    await db.insert(priceTable).values({
      module: 'scheduling',
      memberRange: 2,
      priceReais: 120,
      effectiveFrom,
      announcedAt: new Date('2026-10-20T12:00:00.000Z'),
    });

    const res = await get('fin', '/billing');

    expect(res.json().alerts[0].modules).toEqual([
      { module: 'scheduling', priceReais: 50, nextPriceReais: 120 },
    ]);
  });

  it('leaves out a Module with no price in the next Range, and one whose price stays the same', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 135,
    });
    const nextRangePrice = and(
      eq(priceTable.module, 'scheduling'),
      eq(priceTable.memberRange, 2),
    );
    await db.update(priceTable).set({ priceReais: 50 }).where(nextRangePrice);
    const same = await get('fin', '/billing');
    await db.delete(priceTable).where(nextRangePrice);
    const none = await get('fin', '/billing');

    for (const res of [same, none]) {
      expect(res.json().alerts).toEqual([
        {
          kind: 'approaching',
          nextRange: { from: 151, upTo: 500 },
          modules: [],
        },
      ]);
    }
  });

  it('says nothing of a next Range in the last one', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: '2026-10-01' }),
      count: 90_000,
    });
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 99_000,
    });

    const res = await get('fin', '/billing');

    expect(res.json().alerts).toEqual([]);
  });

  it('alerts that the count moved into a higher Range than last month’s', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: '2026-10-01' }),
      count: 140,
    });
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 200,
    });

    const res = await get('fin', '/billing');

    expect(res.json().alerts).toEqual([
      {
        kind: 'crossed',
        memberRange: { from: 151, upTo: 500 },
        previousRange: { from: 0, upTo: 150 },
      },
    ]);
  });

  it('alerts nothing below the ratio, nor with no paid Module on', async () => {
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: '2026-10-01' }),
      count: 100,
    });
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 134,
    });
    const below = await get('fin', '/billing');
    await setHighestCount({
      churchId: CHURCH,
      month: parseCalendarDay({ value: NOVEMBER }),
      count: 200,
    });
    await db
      .update(churchModule)
      .set({ isOn: false, changedAt: new Date() })
      .where(eq(churchModule.churchId, CHURCH));
    const allOff = await get('fin', '/billing');

    expect(below.json().alerts).toEqual([]);
    expect(allOff.json().alerts).toEqual([]);
  });
});

describe('listBills', () => {
  it('lists the Bills before this month, latest first, a page at a time', async () => {
    await issueBill({ month: NOVEMBER, charged: true });
    const october = await issueBill({ month: '2026-10-01', charged: true });
    const september = await issueBill({ month: '2026-09-01', status: 'paid' });
    const august = await issueBill({ month: '2026-08-01', hasPayer: false });
    await issueBill({ month: '2026-07-01', churchId: OTHER_CHURCH });

    const first = await get('fin', '/billing/bills?limit=2');
    const second = await get(
      'fin',
      `/billing/bills?limit=2&cursor=${first.json().nextCursor}`,
    );

    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({
      bills: [
        shown(october, '2026-10-01', 'overdue', true),
        shown(september, '2026-09-01', 'paid', false),
      ],
      nextCursor: '2026-09-01',
      showsServiceInvoices: false,
    });
    expect(second.json()).toEqual({
      bills: [shown(august, '2026-08-01', 'overdue', false)],
      showsServiceInvoices: false,
    });
  });

  it('says the day a paid Bill’s payment counts and what it was paid with, and neither for a Bill back to unpaid or with no day kept', async () => {
    const october = await issueBill({
      month: '2026-10-01',
      status: 'paid',
      paidOn: '2026-10-08',
      paidWith: 'boleto',
    });
    const september = await issueBill({ month: '2026-09-01', status: 'paid' });
    const august = await issueBill({
      month: '2026-08-01',
      charged: true,
      paidOn: '2026-08-07',
      paidWith: 'pix',
    });

    const res = await get('fin', '/billing/bills');

    expect(res.json().bills).toEqual([
      shown(october, '2026-10-01', 'paid', false, {
        paidOn: '2026-10-08',
        paidWith: 'boleto',
      }),
      shown(september, '2026-09-01', 'paid', false),
      shown(august, '2026-08-01', 'overdue', true),
    ]);
  });

  it("never lists this month's Bill, whatever the cursor", async () => {
    await issueBill({ month: NOVEMBER, charged: true });
    const october = await issueBill({ month: '2026-10-01', charged: true });

    for (const cursor of ['2026-11-02', '2027-01-01']) {
      const res = await get('fin', `/billing/bills?cursor=${cursor}`);

      expect(res.json()).toEqual({
        bills: [shown(october, '2026-10-01', 'overdue', true)],
        showsServiceInvoices: false,
      });
    }
  });

  it('answers an empty page with no Bills', async () => {
    const res = await get('olga', '/billing/bills');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ bills: [], showsServiceInvoices: false });
  });

  it('refuses a page larger than 48 Bills', async () => {
    const res = await get('fin', '/billing/bills?limit=49');

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'VALIDATION_ERROR' });
  });
});

describe('getBillStatus', () => {
  it('follows the Bill from unpaid to paid', async () => {
    const id = await issueBill({ month: NOVEMBER, charged: true });

    const before = await get('fin', `/billing/bills/${id}/status`);
    await db.update(bill).set({ status: 'paid' }).where(eq(bill.id, id));
    const after = await get('fin', `/billing/bills/${id}/status`);

    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ status: 'unpaid' });
    expect(after.json()).toEqual({ status: 'paid' });
  });

  it('doesn’t find another Church’s Bill, nor one that isn’t there', async () => {
    const other = await issueBill({ month: NOVEMBER, churchId: OTHER_CHURCH });

    for (const id of [other, randomUUID()]) {
      const res = await get('olga', `/billing/bills/${id}/status`);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: 'NOT_FOUND' });
    }
  });

  it('refuses an Admin and a member', async () => {
    const id = await issueBill({ month: NOVEMBER });

    for (const as of ['ada', 'pat']) {
      const res = await get(as, `/billing/bills/${id}/status`);
      expect(res.statusCode).toBe(403);
    }
  });
});

describe('who may read Faturamento', () => {
  it.each([
    '/billing',
    '/billing/bills',
  ])('an Admin and a member are refused %s', async (path) => {
    for (const as of ['ada', 'pat']) {
      const res = await get(as, path);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
    }
  });
});
