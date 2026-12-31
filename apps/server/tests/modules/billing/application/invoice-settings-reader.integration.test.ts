import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { truncateAll } from '@/tests/integration/repositories/setup';
import { storeInvoiceSettings } from '@/tests/test-support/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';
import { buildTestFake } from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const FROM = '2027-03-01';
const { issRate: _left, ...WITHOUT_ISS_RATE } = MADE_UP_TAX_VALUES;

let on: UserHeaderApp;
let off: UserHeaderApp;

beforeAll(async () => {
  on = await startUserHeaderApp({ paymentProvider: buildTestFake() });
  // BILLING_PROVIDER=off: no payment provider, so no invoice provider.
  off = await startUserHeaderApp({ paymentProvider: null });
});

afterAll(async () => {
  await on.app.close();
  await off.app.close();
});

beforeEach(async () => {
  await truncateAll();
});

describe('the invoice settings, as the composition root reads them', () => {
  it.each([
    {
      name: 'neither row',
      stored: {},
      expected: {
        isOn: false,
        opensOn: null,
        startDateProblem: null,
        taxValues: null,
        taxValueProblems: [
          { setting: 'billing_invoice_tax_values', why: 'is missing' },
        ],
      },
    },
    {
      name: 'complete values and no start date',
      stored: { taxValues: MADE_UP_TAX_VALUES },
      expected: {
        isOn: false,
        opensOn: null,
        startDateProblem: null,
        taxValues: MADE_UP_TAX_VALUES,
        taxValueProblems: [],
      },
    },
    {
      name: 'a start date and issRate missing',
      stored: { opensOn: FROM, taxValues: WITHOUT_ISS_RATE },
      expected: {
        isOn: false,
        opensOn: FROM,
        startDateProblem: null,
        taxValues: null,
        taxValueProblems: [{ setting: 'issRate', why: 'is missing' }],
      },
    },
    {
      name: 'a start date and complete values',
      stored: { opensOn: FROM, taxValues: MADE_UP_TAX_VALUES },
      expected: {
        isOn: true,
        opensOn: FROM,
        startDateProblem: null,
        taxValues: MADE_UP_TAX_VALUES,
        taxValueProblems: [],
      },
    },
    {
      name: 'a malformed start date and complete values',
      stored: { opensOn: '01/03/2027', taxValues: MADE_UP_TAX_VALUES },
      expected: {
        isOn: false,
        opensOn: null,
        startDateProblem: {
          setting: 'billing_invoices_from',
          why: 'must be a day, yyyy-MM-dd',
        },
        taxValues: MADE_UP_TAX_VALUES,
        taxValueProblems: [],
      },
    },
  ])('$name', async ({ stored, expected }) => {
    await storeInvoiceSettings(stored);
    expect(await on.root.invoiceSettings.read({})).toEqual({
      provider: 'fake',
      ...expected,
    });
  });

  it('is off with BILLING_PROVIDER=off, whatever the rows say', async () => {
    await storeInvoiceSettings({
      opensOn: FROM,
      taxValues: MADE_UP_TAX_VALUES,
    });
    expect(off.root.invoiceProvider).toBeNull();
    expect(await off.root.invoiceSettings.read({})).toMatchObject({
      isOn: false,
      provider: null,
      opensOn: FROM,
    });
  });

  it('reads both rows each time, never cached', async () => {
    const isOn = async () => (await on.root.invoiceSettings.read({})).isOn;
    expect(await isOn()).toBe(false);
    await storeInvoiceSettings({
      opensOn: FROM,
      taxValues: MADE_UP_TAX_VALUES,
    });
    expect(await isOn()).toBe(true);
    await storeInvoiceSettings({ taxValues: MADE_UP_TAX_VALUES });
    expect(await isOn()).toBe(false);
  });
});
