import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { decideInvoiceSend } from '@/modules/billing/domain/services/invoice/invoice-decision';
import { readInvoiceSettings } from '@/modules/billing/domain/services/invoice/invoice-settings';
import { MADE_UP_TAX_VALUES } from '@/tests/test-support/invoice-tax-values';

const day = (value: string) => parseCalendarDay({ value });
const PAID = {
  status: 'paid',
  totalCentavos: 9900,
  paidOn: day('2027-03-05'),
} as const;
const settings = (storedOpensOn: unknown, storedTaxValues: unknown) =>
  readInvoiceSettings({ provider: 'fake', storedOpensOn, storedTaxValues });

const ON = settings('2027-03-01', MADE_UP_TAX_VALUES);
const NO_DATE = settings(undefined, MADE_UP_TAX_VALUES);
const LATER_DATE = settings('2027-04-01', MADE_UP_TAX_VALUES);
const BAD_DATE = settings('01/03/2027', MADE_UP_TAX_VALUES);
const NO_VALUES = settings('2027-03-01', undefined);
const NOTHING = settings(undefined, undefined);

describe('whether a waiting row may be sent', () => {
  it.each([
    ['job', 'on', ON, PAID, 'send'],
    ['job', 'no date', NO_DATE, PAID, 'never'],
    ['job', 'a later date', LATER_DATE, PAID, 'never'],
    ['job', 'a malformed date', BAD_DATE, PAID, 'wait'],
    ['job', 'no tax values', NO_VALUES, PAID, 'wait'],
    ['job', 'nothing set', NOTHING, PAID, 'never'],
    ['operator', 'on', ON, PAID, 'send'],
    ['operator', 'no date', NO_DATE, PAID, 'send'],
    ['operator', 'a later date', LATER_DATE, PAID, 'send'],
    ['operator', 'a malformed date', BAD_DATE, PAID, 'send'],
    ['operator', 'no tax values', NO_VALUES, PAID, 'wait'],
    ['operator', 'nothing set', NOTHING, PAID, 'wait'],
    ['job', 'on, unpaid', ON, { ...PAID, status: 'unpaid' }, 'never'],
    ['operator', 'on, unpaid', ON, { ...PAID, status: 'unpaid' }, 'never'],
    ['operator', 'on, waived', ON, { ...PAID, status: 'forgiven' }, 'never'],
    ['operator', 'on, R$ 0', ON, { ...PAID, totalCentavos: 0 }, 'never'],
    [
      'job',
      'bad date, unpaid',
      BAD_DATE,
      { ...PAID, status: 'unpaid' },
      'never',
    ],
  ] as const)("%s's row, %s", (origin, _name, given, bill, expected) => {
    expect(decideInvoiceSend({ origin, bill, settings: given })).toBe(expected);
  });
});
