import { serviceInvoice } from '@church/db';
import {
  addMilliseconds,
  parseCalendarDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { InvoicePayer } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { DbFakeInvoiceProvider } from '@/modules/billing/infrastructure/services/fake-invoice-provider';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  buildPerson,
  CHURCH,
  HOUR_MS,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { insertBill } from '@/tests/test-support/invoice-bills';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import { insertServiceInvoice } from '@/tests/test-support/service-invoices';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const day = (value: string) => parseCalendarDay({ value });
const hoursAgo = (hours: number) =>
  addMilliseconds({ instant: NOW, milliseconds: -hours * HOUR_MS });

const NOVEMBER = day('2026-11-01');
const OCTOBER = day('2026-10-01');
const SEPTEMBER = day('2026-09-01');
const AUGUST = day('2026-08-01');
const START_DATE = '2026-09-10';

const PAID = {
  churchId: CHURCH,
  status: 'paid',
  totalCentavos: 9900,
  paidOn: day('2026-10-05'),
} as const;

/** A made-up payer: the CNPJ is the documentation's example. */
const MADE_UP_PAYER: InvoicePayer = {
  legalName: 'Igreja Inventada',
  documentType: 'cnpj',
  document: '11222333000181',
  address: {
    street: 'Rua das Flores',
    number: '120',
    complement: null,
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
    cep: '13010001',
  },
};

const fakeInvoices = new DbFakeInvoiceProvider({ db: testDb });

const notCalled = (): never => {
  throw new Error('The download only reads.');
};
const unusedCalls = { issue: notCalled, list: notCalled, cancel: notCalled };

let server: UserHeaderApp;
/** The same app with BILLING_PROVIDER=off. */
let offServer: UserHeaderApp;

const get = (path: string, as = 'fin') =>
  server.call({ as, church: CHURCH, method: 'GET', path });

const turnInvoicesOn = () =>
  storeInvoiceSettings({ opensOn: START_DATE, taxValues: MADE_UP_TAX_VALUES });

interface ReadBill {
  month: string;
  serviceInvoice: unknown;
}

/** Whether Fatura atual shows invoices, and what its Bill says of its own. */
async function currentOf(app = server) {
  const res = await app.call({
    as: 'fin',
    church: CHURCH,
    method: 'GET',
    path: '/billing',
  });
  expect(res.statusCode).toBe(200);
  const { showsServiceInvoices, currentBill } = res.json();
  return { showsServiceInvoices, serviceInvoice: currentBill?.serviceInvoice };
}

/** The same for Faturas anteriores, by month. */
async function pastOf(app = server, query = '') {
  const res = await app.call({
    as: 'fin',
    church: CHURCH,
    method: 'GET',
    path: `/billing/bills${query}`,
  });
  expect(res.statusCode).toBe(200);
  const { showsServiceInvoices, bills } = res.json();
  return {
    showsServiceInvoices,
    byMonth: Object.fromEntries(
      bills.map(({ month, serviceInvoice }: ReadBill) => [
        month,
        serviceInvoice,
      ]),
    ),
  };
}

beforeAll(async () => {
  server = await startUserHeaderApp();
  offServer = await startUserHeaderApp({ paymentProvider: null });
});

afterAll(async () => {
  await server.app.close();
  await offServer.app.close();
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

describe('the state of a Bill’s Service Invoice', () => {
  const ISSUING = { state: 'issuing', canDownload: false };
  const READY = { state: 'ready', canDownload: true };
  const LATE = { state: 'late', canDownload: false };
  const CANCELLED = { state: 'cancelled', canDownload: false };

  it.each([
    {
      name: 'waiting for under 24 h',
      state: 'waiting',
      age: 23.99,
      shown: ISSUING,
    },
    { name: 'sent for under 24 h', state: 'sent', age: 23.99, shown: ISSUING },
    { name: 'waiting for 24 h', state: 'waiting', age: 24, shown: LATE },
    { name: 'sent for 24 h', state: 'sent', age: 24, shown: LATE },
    { name: 'authorised', state: 'authorised', age: 1, shown: READY },
    {
      name: 'authorised long ago',
      state: 'authorised',
      age: 500,
      shown: READY,
    },
    { name: 'refused at once', state: 'refused', age: 0, shown: LATE },
    { name: 'cancelled', state: 'cancelled', age: 500, shown: CANCELLED },
  ] as const)('$name reads $shown.state, as Fatura atual and in Faturas anteriores', async ({
    state,
    age,
    shown,
  }) => {
    for (const month of [NOVEMBER, OCTOBER]) {
      const billId = await insertBill({ ...PAID, month });
      await insertServiceInvoice({
        billId,
        state,
        provider: 'fake',
        createdAt: hoursAgo(age),
      });
    }

    expect(await currentOf()).toEqual({
      showsServiceInvoices: true,
      serviceInvoice: shown,
    });
    expect(await pastOf()).toEqual({
      showsServiceInvoices: true,
      byMonth: { [OCTOBER]: shown },
    });
  });

  it('stays ready while a cancellation is asked, and after it is denied', async () => {
    const asked = await insertBill({ ...PAID, month: OCTOBER });
    const denied = await insertBill({ ...PAID, month: SEPTEMBER });
    const requested = {
      cancelRequestedAt: new Date('2026-10-30T12:00:00.000Z'),
    };
    const row = {
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(100),
    } as const;
    await insertServiceInvoice({ ...row, ...requested, billId: asked });
    await insertServiceInvoice({
      ...row,
      ...requested,
      billId: denied,
      cancelDeniedAt: new Date('2026-10-31T12:00:00.000Z'),
    });

    expect((await pastOf()).byMonth).toEqual({
      [OCTOBER]: READY,
      [SEPTEMBER]: READY,
    });
  });

  it('counts the newest row: a refused one replaced and authorised is ready', async () => {
    const billId = await insertBill({ ...PAID, month: OCTOBER });
    // The newer row is written first: its age decides, not its place.
    await insertServiceInvoice({
      billId,
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(2),
    });
    await insertServiceInvoice({
      billId,
      state: 'refused',
      provider: 'fake',
      createdAt: hoursAgo(60),
    });

    expect((await pastOf()).byMonth).toEqual({ [OCTOBER]: READY });
  });

  it.each([
    { newer: 'refused' },
    { newer: 'cancelled' },
  ] as const)('counts an older valid one before a newer $newer one', async ({
    newer,
  }) => {
    for (const month of [NOVEMBER, OCTOBER]) {
      const billId = await insertBill({ ...PAID, month });
      const row = { billId, provider: 'fake' } as const;
      await insertServiceInvoice({
        ...row,
        state: 'authorised',
        createdAt: hoursAgo(60),
      });
      await insertServiceInvoice({
        ...row,
        state: newer,
        createdAt: hoursAgo(30),
      });
    }

    expect((await currentOf()).serviceInvoice).toEqual(READY);
    expect((await pastOf()).byMonth).toEqual({ [OCTOBER]: READY });
  });

  it('keeps the invoice of a refunded, waived Bill, whose standing is nothing to pay', async () => {
    const billId = await insertBill({
      ...PAID,
      month: OCTOBER,
      status: 'forgiven',
      forgivenReason: 'waived',
    });
    await insertServiceInvoice({
      billId,
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(60),
    });

    const { bills } = (await get('/billing/bills')).json();

    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({
      standing: 'nothing-to-pay',
      forgivenReason: 'waived',
      serviceInvoice: READY,
    });
  });

  it.each([
    { name: 'refunded', bill: { status: 'unpaid', paidOn: null } },
    {
      name: 'refunded and waived',
      bill: { status: 'forgiven', forgivenReason: 'waived', paidOn: null },
    },
  ] as const)('reads by its try alone on a Bill $name', async ({ bill }) => {
    await turnInvoicesOn();
    const tries = [
      { month: OCTOBER, state: 'waiting', age: 1 },
      { month: SEPTEMBER, state: 'refused', age: 60 },
      { month: AUGUST, state: 'sent', age: 1 },
      { month: day('2026-07-01'), state: 'authorised', age: 60 },
      { month: day('2026-06-01'), state: 'cancelled', age: 60 },
    ] as const;
    for (const { month, state, age } of tries) {
      const billId = await insertBill({ ...PAID, ...bill, month });
      await insertServiceInvoice({
        billId,
        state,
        provider: 'fake',
        createdAt: hoursAgo(age),
      });
    }

    expect((await pastOf()).byMonth).toEqual({
      [OCTOBER]: null,
      [SEPTEMBER]: null,
      [AUGUST]: ISSUING,
      '2026-07-01': READY,
      '2026-06-01': CANCELLED,
    });
  });

  it('reads issuing for a qualifying Bill with no row yet, and nothing for any other', async () => {
    await turnInvoicesOn();
    await insertBill({ ...PAID, month: NOVEMBER, paidOn: day('2026-11-01') });
    await insertBill({ ...PAID, month: OCTOBER, paidOn: day(START_DATE) });
    await insertBill({ ...PAID, month: SEPTEMBER, paidOn: day('2026-09-09') });
    await insertBill({
      ...PAID,
      month: AUGUST,
      status: 'unpaid',
      paidOn: null,
    });

    expect(await currentOf()).toEqual({
      showsServiceInvoices: true,
      serviceInvoice: ISSUING,
    });
    expect(await pastOf()).toEqual({
      showsServiceInvoices: true,
      byMonth: { [OCTOBER]: ISSUING, [SEPTEMBER]: null, [AUGUST]: null },
    });
  });

  it('shows nothing while invoices are off and the Church has none', async () => {
    await insertBill({ ...PAID, month: NOVEMBER });
    await insertBill({ ...PAID, month: OCTOBER });
    // Another Church's invoice says nothing of this one.
    const others = await insertBill({
      ...PAID,
      churchId: OTHER_CHURCH,
      month: OCTOBER,
    });
    await insertServiceInvoice({
      billId: others,
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(1),
    });
    // A start date alone doesn't switch them on.
    await storeInvoiceSettings({ opensOn: START_DATE });

    expect(await currentOf()).toEqual({
      showsServiceInvoices: false,
      serviceInvoice: null,
    });
    expect(await pastOf()).toEqual({
      showsServiceInvoices: false,
      byMonth: { [OCTOBER]: null },
    });
  });

  it('shows invoices once one Bill has the operator’s, on every page', async () => {
    await insertBill({ ...PAID, month: NOVEMBER });
    await insertBill({ ...PAID, month: OCTOBER });
    const billId = await insertBill({ ...PAID, month: SEPTEMBER });
    await insertServiceInvoice({
      billId,
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(1),
    });

    expect(await currentOf()).toEqual({
      showsServiceInvoices: true,
      serviceInvoice: null,
    });
    expect(await pastOf(server, '?limit=1')).toEqual({
      showsServiceInvoices: true,
      byMonth: { [OCTOBER]: null },
    });
    expect((await pastOf()).byMonth).toEqual({
      [OCTOBER]: null,
      [SEPTEMBER]: READY,
    });
  });

  it('with billing off shows the last saved state, with no download', async () => {
    await turnInvoicesOn();
    const ready = await insertBill({ ...PAID, month: OCTOBER });
    await insertServiceInvoice({
      billId: ready,
      state: 'authorised',
      provider: 'fake',
      createdAt: hoursAgo(60),
    });
    // It qualifies, but with no provider nobody is issuing it.
    await insertBill({ ...PAID, month: SEPTEMBER });

    expect(await pastOf(offServer)).toEqual({
      showsServiceInvoices: true,
      byMonth: {
        [OCTOBER]: { state: 'ready', canDownload: false },
        [SEPTEMBER]: null,
      },
    });
  });

  it('offers no download of another provider’s invoice', async () => {
    const billId = await insertBill({ ...PAID, month: OCTOBER });
    await insertServiceInvoice({
      billId,
      state: 'authorised',
      provider: 'asaas',
      createdAt: hoursAgo(60),
    });

    expect((await pastOf()).byMonth).toEqual({
      [OCTOBER]: { state: 'ready', canDownload: false },
    });
  });
});

describe('downloading a Service Invoice', () => {
  const linkOf = (invoiceId: string) =>
    `https://fake-invoices.invalid/${invoiceId}.pdf`;
  const downloadPath = (billId: string) =>
    `/billing/bills/${billId}/service-invoice`;

  interface AuthorisedBill {
    billId: string;
    invoiceId: string;
  }

  /** A paid Bill whose invoice the fake city authorised, as our row says too. */
  async function authorisedBill(churchId = CHURCH): Promise<AuthorisedBill> {
    const billId = await insertBill({ ...PAID, churchId, month: OCTOBER });
    const { invoiceId } = await fakeInvoices.issue({
      reference: `church-nfse-${billId}`,
      customer: {
        reference: `church-nfse-payer-${billId}`,
        customerId: null,
        payer: MADE_UP_PAYER,
      },
      amountCentavos: 9900,
      issueOn: day('2026-10-05'),
      description: 'Descrição inventada',
      observations: 'Observação inventada',
      taxValues: MADE_UP_TAX_VALUES,
    });
    await fakeInvoices.authorise({ invoiceId });
    await insertServiceInvoice({
      billId,
      state: 'authorised',
      provider: 'fake',
      providerInvoiceId: invoiceId,
      createdAt: hoursAgo(60),
    });
    return { billId, invoiceId };
  }

  it('gives the Owner and Finance the provider’s link, not to be cached', async () => {
    const { billId, invoiceId } = await authorisedBill();

    for (const as of ['olga', 'fin']) {
      const res = await get(downloadPath(billId), as);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ billId, pdfUrl: linkOf(invoiceId) });
      expect(res.headers['cache-control']).toBe('private, no-store');
    }
  });

  it.each([
    { newer: 'refused' },
    { newer: 'cancelled' },
  ] as const)('gives the older valid one beside a newer $newer one', async ({
    newer,
  }) => {
    const { billId, invoiceId } = await authorisedBill();
    await insertServiceInvoice({
      billId,
      state: newer,
      provider: 'fake',
      createdAt: hoursAgo(30),
    });

    const res = await get(downloadPath(billId));

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ billId, pdfUrl: linkOf(invoiceId) });
  });

  it('asks the provider again each time', async () => {
    const { billId } = await authorisedBill();
    let reads = 0;
    const fresh = await startUserHeaderApp({
      invoiceProvider: {
        ...unusedCalls,
        provider: 'fake',
        read: async ({ invoiceId }) => {
          const read = await fakeInvoices.read({ invoiceId });
          reads += 1;
          return (
            read && { ...read, pdfUrl: `https://made-up.invalid/${reads}` }
          );
        },
      },
    });
    const ask = async () => {
      const res = await fresh.call({
        as: 'fin',
        church: CHURCH,
        method: 'GET',
        path: downloadPath(billId),
      });
      return res.json().pdfUrl;
    };

    expect([await ask(), await ask()]).toEqual([
      'https://made-up.invalid/1',
      'https://made-up.invalid/2',
    ]);
    await fresh.app.close();
  });

  it('never writes the link to the log or to our row', async () => {
    const { billId, invoiceId } = await authorisedBill();
    server.logLines.length = 0;

    const res = await get(downloadPath(billId));

    expect(res.statusCode).toBe(200);
    // The request itself is logged, so the log was on.
    expect(JSON.stringify(server.logLines)).toContain(billId);
    expect(JSON.stringify(server.logLines)).not.toContain(linkOf(invoiceId));
    const rows = await testDb.select().from(serviceInvoice);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(linkOf(invoiceId));
  });

  it('refuses an Admin without Finance and a member', async () => {
    const { billId } = await authorisedBill();

    for (const as of ['ada', 'pat']) {
      const res = await get(downloadPath(billId), as);

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'FORBIDDEN' });
    }
  });

  it('finds no Bill of another Church, nor one that doesn’t exist', async () => {
    const { billId } = await authorisedBill(OTHER_CHURCH);

    for (const id of [billId, 'c1957000-0000-4000-8000-000000000001']) {
      const res = await get(downloadPath(id));

      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: 'NOT_FOUND' });
    }
  });

  it.each([
    'waiting',
    'sent',
    'refused',
    'cancelled',
  ] as const)('refuses a Bill whose newest invoice is %s', async (state) => {
    const billId = await insertBill({ ...PAID, month: OCTOBER });
    await insertServiceInvoice({
      billId,
      state,
      provider: 'fake',
      createdAt: hoursAgo(1),
    });

    const res = await get(downloadPath(billId));

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'SERVICE_INVOICE_NOT_AVAILABLE',
    });
  });

  it('refuses a qualifying Bill with no invoice yet', async () => {
    await turnInvoicesOn();
    const billId = await insertBill({ ...PAID, month: OCTOBER });

    const res = await get(downloadPath(billId));

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'SERVICE_INVOICE_NOT_AVAILABLE',
    });
  });

  it('refuses one cancelled at the provider before our row learnt it', async () => {
    const { billId, invoiceId } = await authorisedBill();
    await fakeInvoices.finishCancellation({ invoiceId });

    const res = await get(downloadPath(billId));

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'SERVICE_INVOICE_NOT_AVAILABLE',
    });
  });

  it('refuses one the provider doesn’t know, and one of another provider', async () => {
    const unknown = await insertBill({ ...PAID, month: OCTOBER });
    const others = await insertBill({ ...PAID, month: SEPTEMBER });
    const row = { state: 'authorised', createdAt: hoursAgo(60) } as const;
    await insertServiceInvoice({ ...row, billId: unknown, provider: 'fake' });
    await insertServiceInvoice({ ...row, billId: others, provider: 'asaas' });

    for (const billId of [unknown, others]) {
      const res = await get(downloadPath(billId));

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        error: 'SERVICE_INVOICE_NOT_AVAILABLE',
      });
    }
  });

  it('refuses a ready one while billing is off', async () => {
    const { billId } = await authorisedBill();

    const res = await offServer.call({
      as: 'fin',
      church: CHURCH,
      method: 'GET',
      path: downloadPath(billId),
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'SERVICE_INVOICE_NOT_AVAILABLE',
    });
  });
});
