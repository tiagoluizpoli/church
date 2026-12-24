import { describe, expect, it, vi } from 'vitest';
import type { ProviderInvoiceState } from '@/modules/billing/domain/contracts/infrastructure/invoice-provider';
import { DrizzleServiceInvoiceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-service-invoice.repository';
import { saoPaulo } from '@/tests/test-support/bills';
import { invoicesHarness } from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

const {
  fake,
  steerable,
  reporter,
  at,
  issueAt,
  checkAt,
  paidBill,
  refund,
  payAgain,
  insertRow,
  requestCancel,
  rows,
  states,
  atProvider,
  onlyAtProvider,
  reports,
} = invoicesHarness();

const date = (wallClock: string) => new Date(saoPaulo(wallClock));
/** What the tracker groups by: one that repeats makes no new issue or alert. */
const fingerprints = () => reporter.reports.map((sent) => sent.fingerprint);
const NOBODYS = 'b1955000-0000-4000-8000-00000000dead';

/** One made at the provider with no job of ours; amounts are made up. */
async function madeAtProvider(
  reference: string,
  state: ProviderInvoiceState = 'issuing',
) {
  const { invoiceId } = await fake.issue({
    reference,
    customer: {
      reference: 'made-up-customer',
      customerId: null,
      payer: {} as never,
    },
    amountCentavos: 100,
    issueOn: '2027-03-05' as never,
    description: '',
    observations: '',
    taxValues: MADE_UP_TAX_VALUES,
  });
  if (state === 'refused') await fake.refuse({ invoiceId });
  if (state !== 'issuing' && state !== 'refused') {
    await fake.authorise({ invoiceId });
  }
  if (state === 'cancelling') await fake.cancel({ invoiceId });
  if (state === 'cancelled') await fake.finishCancellation({ invoiceId });
  if (state === 'cancel-denied') await fake.denyCancellation({ invoiceId });
  return invoiceId;
}

async function sentBill() {
  const billId = await paidBill();
  await issueAt('2027-03-05 12:10');
  const { id: invoiceId } = await onlyAtProvider();
  const [row] = await rows();
  return { billId, invoiceId, rowId: row?.id ?? '' };
}

async function authorisedBill() {
  const sent = await sentBill();
  await fake.authorise({ invoiceId: sent.invoiceId });
  await issueAt('2027-03-05 12:20');
  return sent;
}

describe('billing.check-invoices, on invoices we sent', () => {
  it('goes on following one open for over 24 hours, which the other job leaves', async () => {
    const { invoiceId } = await sentBill();
    await fake.authorise({ invoiceId });
    steerable.reset();
    await checkAt('2027-03-06 12:09');
    expect(steerable.inputsOf('read')).toEqual([]);
    steerable.reset();
    await issueAt('2027-03-06 12:11');
    expect(steerable.inputsOf('read')).toEqual([]);
  });

  it('reads one older than 24 hours and carries out its cancellation', async () => {
    const { billId, invoiceId, rowId } = await sentBill();
    steerable.reset();
    steerable.steer('list', async () => []);
    await fake.authorise({ invoiceId });
    await checkAt('2027-03-07 03:00');
    expect(steerable.inputsOf('read')).toEqual([{ invoiceId }]);
    expect(await states()).toEqual(['authorised']);

    await refund(billId, '2027-03-08 09:00');
    await requestCancel(rowId, '2027-03-08 10:00');
    await checkAt('2027-03-10 03:00');
    expect((await fake.read({ invoiceId }))?.state).toBe('cancelling');
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-11 03:00');
    expect(await states()).toEqual(['cancelled']);
  });

  it('learns of a cancellation in the panel from the list, as of when it saw it', async () => {
    const { billId, invoiceId } = await authorisedBill();
    await refund(billId, '2027-03-08 09:00');
    await fake.finishCancellation({ invoiceId });
    await payAgain(billId, '2027-03-08 10:00');
    await checkAt('2027-03-09 03:00');
    expect(await rows()).toMatchObject([
      { state: 'cancelled', cancelRequestedAt: date('2027-03-09 03:00') },
    ]);
    // Learnt before we saw the cancellation: no new one. After it: one.
    await issueAt('2027-03-09 03:10');
    expect(await atProvider()).toHaveLength(1);
    await refund(billId, '2027-03-10 09:00');
    await payAgain(billId, '2027-03-10 10:00');
    await issueAt('2027-03-10 10:10');
    expect(await atProvider()).toHaveLength(2);
  });

  it('asks for the last 180 days, by the day in São Paulo', async () => {
    await sentBill();
    steerable.reset();
    // 23:50 on 01/09 in São Paulo is 02/09 in UTC; 180 days before 01/09 is 05/03.
    await checkAt('2027-09-01 23:50');
    expect(steerable.inputsOf('list')).toEqual([
      { by: 'day', issuedSince: '2027-03-05' },
    ]);
  });

  it('writes a later cancelled one with no time left, past an older one with nothing new', async () => {
    const { invoiceId: older } = await authorisedBill();
    const laterBill = await paidBill({ month: '2027-02-01' });
    await issueAt('2027-03-05 12:30');
    const later = (await atProvider())[1]?.id ?? '';
    await fake.authorise({ invoiceId: later });
    await issueAt('2027-03-05 12:40');
    await fake.finishCancellation({ invoiceId: later });
    steerable.steer('list', async (input) => {
      const listed = await fake.list(input);
      // The list alone took longer than a run may.
      at('2027-03-06 03:30');
      return listed;
    });
    await checkAt('2027-03-06 03:00');
    expect(await rows()).toMatchObject([
      { state: 'authorised', providerInvoiceId: older },
      { billId: laterBill, state: 'cancelled', providerInvoiceId: later },
    ]);
  });

  it('writes a listed answer on a row whose own was lost', async () => {
    const billId = await paidBill();
    const rowId = await insertRow({
      billId,
      origin: 'job',
      createdAt: '2027-03-05 12:05',
      over: { triedAt: date('2027-03-05 12:05') },
    });
    const invoiceId = await madeAtProvider(`church-nfse-${rowId}`);
    await checkAt('2027-03-05 12:10');
    expect(await rows()).toMatchObject([
      { state: 'sent', providerInvoiceId: invoiceId },
    ]);
    expect(reports()).toEqual([]);
  });

  it('takes the live one of two listed for a row whose answers were lost', async () => {
    const billId = await paidBill();
    const rowId = await insertRow({
      billId,
      origin: 'job',
      createdAt: '2027-03-05 11:00',
      over: { triedAt: date('2027-03-05 11:20') },
    });
    at('2027-03-05 11:05');
    await madeAtProvider(`church-nfse-${rowId}`, 'refused');
    at('2027-03-05 11:20');
    const live = await madeAtProvider(`church-nfse-${rowId}`, 'authorised');
    await checkAt('2027-03-05 12:10');
    expect(await rows()).toMatchObject([
      { state: 'authorised', providerInvoiceId: live },
    ]);
    expect(reports()).toEqual([]);
  });

  it('still reports a refusal when a later step fails', async () => {
    const { billId, invoiceId } = await sentBill();
    await fake.refuse({ invoiceId });
    vi.spyOn(
      DrizzleServiceInvoiceRepository.prototype,
      'listLate',
    ).mockRejectedValueOnce(new Error('connection lost'));
    await expect(checkAt('2027-03-05 20:00')).rejects.toThrow(
      'connection lost',
    );
    expect(reports()).toEqual([{ kind: 'refused', named: [billId] }]);
  });

  it('reports one refused that it learns of, once', async () => {
    const { billId, invoiceId } = await sentBill();
    await fake.refuse({ invoiceId });
    await checkAt('2027-03-05 20:00');
    await checkAt('2027-03-05 20:10');
    expect(await states()).toEqual(['refused']);
    expect(reports()).toEqual([{ kind: 'refused', named: [billId] }]);
  });

  it('adopts one our row calls refused that the list shows valid', async () => {
    const billId = await paidBill();
    const rowId = await insertRow({
      billId,
      state: 'refused',
      createdAt: '2027-03-05 12:05',
    });
    const invoiceId = await madeAtProvider(
      `church-nfse-${rowId}`,
      'authorised',
    );
    await checkAt('2027-03-05 13:00');
    expect(await rows()).toMatchObject([
      { id: rowId, state: 'authorised', providerInvoiceId: invoiceId },
    ]);
  });
});

describe('what billing.check-invoices reports', () => {
  it('names one with our prefix that we do not know, never one without it', async () => {
    await sentBill();
    await madeAtProvider('other-work-1');
    await madeAtProvider(`church-nfse-${NOBODYS}`);
    await checkAt('2027-03-05 13:00');
    await checkAt('2027-03-06 11:00');
    const unknown = { kind: 'unknown', named: [`church-nfse-${NOBODYS}`] };
    expect(reports()).toEqual([unknown, unknown]);
  });

  it.each([
    ['issuing', 1],
    ['authorised', 1],
    ['cancelling', 1],
    ['cancel-denied', 1],
    ['refused', 0],
    ['cancelled', 0],
  ] as const)('of an unknown one that is %s, sends %i', async (state, count) => {
    await madeAtProvider(`church-nfse-${NOBODYS}`, state);
    await checkAt('2027-03-05 13:00');
    expect(reports()).toHaveLength(count);
  });

  it('ends its report once an unknown one is cancelled at the provider', async () => {
    const invoiceId = await madeAtProvider(
      `church-nfse-${NOBODYS}`,
      'authorised',
    );
    await checkAt('2027-03-05 13:00');
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-06 13:00');
    expect(reports()).toHaveLength(1);
  });

  it('names a Bill with two live invoices of one reference', async () => {
    const { billId, rowId, invoiceId } = await authorisedBill();
    const second = await madeAtProvider(`church-nfse-${rowId}`);
    await checkAt('2027-03-05 13:00');
    expect(reports()).toEqual([{ kind: 'two-live', named: [billId] }]);
    expect(await rows()).toMatchObject([{ providerInvoiceId: invoiceId }]);

    await fake.refuse({ invoiceId: second });
    await checkAt('2027-03-06 11:00');
    expect(reports()).toHaveLength(1);
  });

  it('takes over the second of one reference once ours is cancelled, and names nothing', async () => {
    const { rowId, invoiceId } = await authorisedBill();
    const second = await madeAtProvider(`church-nfse-${rowId}`);
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-05 13:00');
    expect(await rows()).toMatchObject([
      { state: 'sent', providerInvoiceId: second, cancelRequestedAt: null },
    ]);
    expect(reports()).toEqual([]);
  });

  it('names the second as unknown while a waiting replacement keeps our row from it', async () => {
    const { billId, rowId, invoiceId } = await sentBill();
    await fake.refuse({ invoiceId });
    await issueAt('2027-03-05 12:20');
    await insertRow({ billId, createdAt: '2027-03-05 12:30' });
    await madeAtProvider(`church-nfse-${rowId}`);
    await checkAt('2027-03-05 13:00');
    expect(await states()).toEqual(['refused', 'waiting']);
    expect(reports().slice(1)).toEqual([
      { kind: 'unknown', named: [`church-nfse-${rowId}`] },
    ]);
  });

  it('reports one taken over on a Bill already reported unpaid, once', async () => {
    const { billId, rowId, invoiceId } = await authorisedBill();
    await refund(billId, '2027-03-05 12:30');
    await issueAt('2027-03-05 12:40');
    const valid = { kind: 'valid-on-unpaid-bill', named: [billId] };
    expect(reports()).toEqual([valid]);

    const second = await madeAtProvider(`church-nfse-${rowId}`, 'authorised');
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-05 13:00');
    expect(await rows()).toMatchObject([
      { state: 'authorised', providerInvoiceId: second },
    ]);
    await issueAt('2027-03-05 13:10');
    await issueAt('2027-03-05 13:20');
    expect(reports()).toEqual([valid, valid]);
    expect(steerable.inputsOf('cancel')).toEqual([]);
  });

  it('names a Bill whose replaced invoice turns out valid', async () => {
    const billId = await paidBill();
    const old = await insertRow({
      billId,
      state: 'refused',
      createdAt: '2027-03-05 10:00',
    });
    await insertRow({ billId, createdAt: '2027-03-05 11:00' });
    await issueAt('2027-03-05 12:10');
    // Listed only after the replacement was sent.
    await madeAtProvider(`church-nfse-${old}`, 'authorised');
    await checkAt('2027-03-05 13:00');
    expect(reports()).toEqual([{ kind: 'two-live', named: [billId] }]);
    expect(await states()).toEqual(['refused', 'sent']);
  });

  it('lists every late one in one report, each day until solved', async () => {
    const still = await sentBill();
    const waiting = await paidBill({ month: '2027-01-01' });
    await insertRow({ billId: waiting, createdAt: '2027-03-05 13:00' });
    const refused = await paidBill({ month: '2026-12-01' });
    await insertRow({
      billId: refused,
      state: 'refused',
      createdAt: '2027-03-05 14:00',
    });

    await checkAt('2027-03-06 12:09');
    expect(reports()).toEqual([]);
    const late = {
      kind: 'late',
      named: [still.billId, waiting, refused],
    };
    await checkAt('2027-03-06 15:00');
    await checkAt('2027-03-07 15:00');
    expect(reports()).toEqual([late, late]);

    await fake.authorise({ invoiceId: still.invoiceId });
    await checkAt('2027-03-08 15:00');
    expect(reports()[2]).toEqual({ kind: 'late', named: [waiting, refused] });
  });

  it('never calls late a cancelled one, a replaced refusal or one of an unpaid Bill', async () => {
    const cancelled = await paidBill();
    await insertRow({
      billId: cancelled,
      state: 'cancelled',
      createdAt: '2027-03-05 10:00',
      over: { cancelRequestedAt: date('2027-03-05 11:00') },
    });
    const replaced = await paidBill({ month: '2027-02-01' });
    await insertRow({
      billId: replaced,
      state: 'refused',
      createdAt: '2027-03-05 10:00',
    });
    await insertRow({
      billId: replaced,
      state: 'authorised',
      createdAt: '2027-03-05 11:00',
      over: {
        sentAt: date('2027-03-05 11:00'),
        providerInvoiceId: 'made-up-id',
      },
    });
    const unpaid = await paidBill({ month: '2027-01-01' });
    await insertRow({
      billId: unpaid,
      state: 'refused',
      createdAt: '2027-03-05 10:00',
    });
    await refund(unpaid, '2027-03-05 11:00');
    await checkAt('2027-03-08 03:00');
    expect(reports()).toEqual([]);
  });

  it('never calls late a newer refusal beside an older one that is valid', async () => {
    const billId = await paidBill();
    const refused = { billId, state: 'refused' } as const;
    const older = await insertRow({
      ...refused,
      createdAt: '2027-03-05 10:00',
    });
    await insertRow({ ...refused, createdAt: '2027-03-05 11:00' });
    await insertRow({ billId, createdAt: '2027-03-05 12:00' });
    await madeAtProvider(`church-nfse-${older}`, 'authorised');
    await issueAt('2027-03-05 12:10');
    expect(await states()).toEqual(['authorised', 'refused']);
    await checkAt('2027-03-07 03:00');
    await checkAt('2027-03-08 03:00');
    expect(reports()).toEqual([]);
  });

  it('still reports the late ones, and fails, when the list cannot be read', async () => {
    const { billId } = await sentBill();
    steerable.steer('list', () =>
      Promise.reject(new TypeError('fetch failed')),
    );
    await expect(checkAt('2027-03-07 03:00')).rejects.toThrow('fetch failed');
    expect(reports()).toEqual([{ kind: 'late', named: [billId] }]);
  });

  it('gives a retry on the same São Paulo day the same issues, and the next day new ones', async () => {
    const { rowId } = await sentBill();
    await madeAtProvider(`church-nfse-${rowId}`);
    await madeAtProvider(`church-nfse-${NOBODYS}`);
    steerable.steer('read', () =>
      Promise.reject(new TypeError('fetch failed')),
    );
    const issuesOf = (dayStart: string) => [
      ['billing-invoices', 'late', dayStart],
      ['billing-invoices', 'two-live', dayStart],
      ['billing-invoices', 'unknown', dayStart],
    ];
    const failsAt = async (wallClock: string) => {
      reporter.reports.length = 0;
      await expect(checkAt(wallClock)).rejects.toThrow('fetch failed');
      return fingerprints();
    };
    const seventh = issuesOf('2027-03-07T03:00:00.000Z');
    expect(await failsAt('2027-03-07 00:00')).toEqual(seventh);
    // Already the 8th in UTC.
    expect(await failsAt('2027-03-07 23:50')).toEqual(seventh);
    expect(await failsAt('2027-03-08 00:10')).toEqual(
      issuesOf('2027-03-08T03:00:00.000Z'),
    );
  });

  it('gives two refusals found on one day an issue each', async () => {
    const first = await sentBill();
    await paidBill({ month: '2027-02-01' });
    await issueAt('2027-03-05 12:20');
    const second = (await atProvider())[1]?.id ?? '';
    await fake.refuse({ invoiceId: first.invoiceId });
    await checkAt('2027-03-05 20:00');
    await fake.refuse({ invoiceId: second });
    await checkAt('2027-03-05 20:02');
    expect(fingerprints()).toEqual([
      ['billing-invoices', 'refused', '2027-03-05T23:00:00.000Z'],
      ['billing-invoices', 'refused', '2027-03-05T23:02:00.000Z'],
    ]);
  });
});

describe('billing.check-invoices with invoices off', () => {
  it('calls no provider when we hold none', async () => {
    await storeInvoiceSettings({});
    await paidBill();
    await checkAt('2027-03-05 13:00');
    expect(steerable.calls).toEqual([]);
    expect(reporter.reports).toEqual([]);
  });

  it('still checks those we hold', async () => {
    const { invoiceId } = await authorisedBill();
    await storeInvoiceSettings({});
    await fake.finishCancellation({ invoiceId });
    await checkAt('2027-03-06 03:00');
    expect(await states()).toEqual(['cancelled']);
  });
});
