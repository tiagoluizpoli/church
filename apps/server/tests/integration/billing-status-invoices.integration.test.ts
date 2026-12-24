import { church } from '@church/db';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { setUpOperator } from '@/tests/test-support/bill-waiver';
import {
  ANA,
  INVOICE_CHURCH,
  invoicesHarness,
} from '@/tests/test-support/invoice-jobs';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import {
  INVOICE_REASON,
  invoiceOperator,
} from '@/tests/test-support/operator-invoices';

// Spec #1553, section 10. March 2027's Bill of R$ 99,00, paid Fri 05/03. Every
// tax value is made up.
const {
  fake,
  at,
  issueAt,
  paidBill,
  refund,
  waive,
  insertRow,
  onlyAtProvider,
} = invoicesHarness();

const DELETED = 'Invoices to look at on Bills of deleted Churches:';
const SENT = {
  sentAt: new Date('2027-03-05T15:10:00Z'),
  providerInvoiceId: 'made-up-1',
};

async function report(invoiceProvider: 'fake' | null = 'fake') {
  const { exit, printed } = await invoiceOperator({
    argv: ['billing-status'],
    invoiceProvider,
  });
  expect(exit).toBe(0);
  const footer = printed.findIndex((line) => line.includes('overdue total'));
  return {
    printed,
    review: printed.slice(1, footer).map((line) => {
      const cells = line.split('|');
      return cells.length < 9 ? '' : (cells[8] ?? '').trim();
    }),
    invoices: printed[footer + 1],
    after: printed.slice(footer + 2),
  };
}

const reviewCell = async () => (await report()).review;

const march = (over: Omit<Parameters<typeof insertRow>[0], 'createdAt'>) =>
  insertRow({ createdAt: '2027-03-05 12:10', ...over });

beforeEach(async () => {
  await setUpOperator();
  at('2027-03-08 10:00');
});

describe('whether invoices are on', () => {
  const { issRate: _missing, ...incomplete } = MADE_UP_TAX_VALUES;
  const from = '2027-03-01';

  it.each([
    [{ opensOn: from, taxValues: MADE_UP_TAX_VALUES }, 'on from 2027-03-01'],
    [{ taxValues: MADE_UP_TAX_VALUES }, 'off, no start date'],
    [
      { opensOn: from, taxValues: incomplete },
      'off; missing a value: issRate is missing',
    ],
    [
      { taxValues: incomplete },
      'off, no start date; missing a value: issRate is missing',
    ],
    [
      {},
      'off, no start date; missing a value: billing_invoice_tax_values is missing',
    ],
  ])('%j', async (settings, text) => {
    await storeInvoiceSettings(settings);
    expect((await report()).invoices).toBe(`Invoices: ${text}`);
  });

  it('a start date that is no day names the setting', async () => {
    await storeInvoiceSettings({
      opensOn: 'march',
      taxValues: MADE_UP_TAX_VALUES,
    });
    expect((await report()).invoices).toMatch(
      /^Invoices: off, billing_invoices_from /,
    );
  });

  it('no provider: off, and what is stored is still listed', async () => {
    await march({ billId: await paidBill(), state: 'refused' });
    const { invoices, review } = await report(null);
    expect(invoices).toBe(
      'Invoices: off, no invoice provider: see BILLING_PROVIDER',
    );
    expect(review).toEqual(['2027-03 invoice refused']);
  });
});

describe('the Review of invoices', () => {
  it('lists a refused one, until a new one is asked for', async () => {
    const billId = await paidBill();
    await march({ billId, state: 'refused' });
    expect(await reviewCell()).toEqual(['2027-03 invoice refused']);
    await insertRow({ billId, createdAt: '2027-03-08 09:00' });
    expect(await reviewCell()).toEqual(['']);
  });

  it('not a refused one on a Bill no longer paid', async () => {
    const billId = await paidBill();
    await march({ billId, state: 'refused' });
    await refund(billId, '2027-03-06 10:00');
    expect(await reviewCell()).toEqual(['']);
  });

  it.each([
    'waiting',
    'sent',
  ] as const)('lists one %s for 24 hours, not a minute less', async (state) => {
    const over = state === 'sent' ? SENT : {};
    await march({ billId: await paidBill(), state, over });
    at('2027-03-06 12:09');
    expect(await reviewCell()).toEqual(['']);
    at('2027-03-06 12:10');
    expect(await reviewCell()).toEqual([
      '2027-03 invoice late, since 2027-03-05',
    ]);
  });

  it('lists a valid one on an unpaid Bill, then with its cancellation asked', async () => {
    const billId = await paidBill();
    await march({ billId, state: 'authorised', over: SENT });
    expect(await reviewCell()).toEqual(['']);
    await refund(billId, '2027-03-06 10:00');
    expect(await reviewCell()).toEqual(['2027-03 invoice valid, Bill unpaid']);
    await invoiceOperator({
      argv: [
        'cancel-invoice',
        '--bill',
        billId,
        '--reason',
        INVOICE_REASON,
        '--confirm',
      ],
    });
    expect(await reviewCell()).toEqual([
      '2027-03 invoice valid, Bill unpaid, cancellation asked',
    ]);
  });

  it('lists a valid one on a waived Bill', async () => {
    const billId = await paidBill();
    await march({ billId, state: 'authorised', over: SENT });
    await waive(billId);
    expect(await reviewCell()).toEqual(['2027-03 invoice valid, Bill waived']);
  });

  it('lists a denied cancellation, on a paid Bill and on an unpaid one', async () => {
    const billId = await paidBill();
    await issueAt('2027-03-05 12:10');
    const { id: invoiceId } = await onlyAtProvider();
    await fake.authorise({ invoiceId });
    await issueAt('2027-03-05 12:20');
    await invoiceOperator({
      argv: [
        'cancel-invoice',
        '--bill',
        billId,
        '--reason',
        INVOICE_REASON,
        '--confirm',
      ],
    });
    await issueAt('2027-03-05 12:30');
    await fake.denyCancellation({ invoiceId });
    await issueAt('2027-03-05 12:40');
    expect(await reviewCell()).toEqual(['2027-03 invoice cancellation denied']);
    await refund(billId, '2027-03-06 10:00');
    expect(await reviewCell()).toEqual([
      '2027-03 invoice cancellation denied, Bill unpaid',
    ]);
  });

  it('lists each Bill once, by month', async () => {
    await march({ billId: await paidBill(), state: 'refused' });
    const february = await paidBill({ month: '2027-02-01' });
    await march({ billId: february, state: 'refused' });
    await insertRow({
      billId: february,
      state: 'refused',
      createdAt: '2027-03-06 12:00',
    });
    expect(await reviewCell()).toEqual([
      '2027-02 invoice refused; 2027-03 invoice refused',
    ]);
  });

  it("lists a deleted Church's by Bill id, and prints no payer", async () => {
    const billId = await paidBill({ payer: ANA });
    await march({ billId, state: 'refused' });
    await db.delete(church).where(eq(church.id, INVOICE_CHURCH));
    const { printed, review, after } = await report();
    expect(review).toEqual([]);
    expect(after).toEqual([DELETED, `Bill ${billId}: 2027-03 invoice refused`]);
    const secrets = [
      ANA.payerLegalName,
      ANA.payerDocument,
      ANA.payerEmail,
      ANA.payerStreet,
      ANA.payerCep,
      INVOICE_REASON,
    ];
    for (const secret of secrets) {
      expect(printed.join('\n')).not.toContain(secret);
    }
  });
});
