import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  billStandingOf,
  canPayBill,
} from '@/modules/billing/domain/services/bill/bill-standing';

const day = (value: string): CalendarDay => parseCalendarDay({ value });
const DUE = day('2027-04-10');

const unpaidOn = (today: string, hasPayer = true) =>
  billStandingOf({ status: 'unpaid', dueOn: DUE, hasPayer, today: day(today) });

describe('a Bill’s standing', () => {
  it('is open before and on its due day', () => {
    expect(unpaidOn('2027-04-01')).toBe('open');
    expect(unpaidOn('2027-04-10')).toBe('open');
  });

  it('is overdue from the day after its due day', () => {
    expect(unpaidOn('2027-04-11')).toBe('overdue');
  });

  it('reads Sem dados de cobrança while unpaid with no payer, even past its due day', () => {
    expect(unpaidOn('2027-04-01', false)).toBe('no-payer');
    expect(unpaidOn('2027-05-01', false)).toBe('no-payer');
  });

  it.each([
    ['paid', 'paid'],
    ['nothing-to-pay', 'nothing-to-pay'],
    ['forgiven', 'nothing-to-pay'],
  ] as const)('a %s Bill reads %s, past its due day too', (status, standing) => {
    expect(
      billStandingOf({
        status,
        dueOn: DUE,
        hasPayer: true,
        today: day('2027-05-01'),
      }),
    ).toBe(standing);
  });
});

describe('Pagar agora', () => {
  it('is offered on an unpaid Bill with a payable charge', () => {
    expect(
      canPayBill({
        status: 'unpaid',
        totalCentavos: 9900,
        hasPayableCharge: true,
      }),
    ).toBe(true);
  });

  it('is not offered before the charge exists', () => {
    expect(
      canPayBill({
        status: 'unpaid',
        totalCentavos: 9900,
        hasPayableCharge: false,
      }),
    ).toBe(false);
  });

  it('is never offered on a R$ 0 Bill, even with a charge', () => {
    expect(
      canPayBill({
        status: 'unpaid',
        totalCentavos: 0,
        hasPayableCharge: true,
      }),
    ).toBe(false);
  });

  it.each([
    'paid',
    'nothing-to-pay',
    'forgiven',
  ] as const)('is never offered on a %s Bill, even with a charge', (status) => {
    expect(
      canPayBill({ status, totalCentavos: 9900, hasPayableCharge: true }),
    ).toBe(false);
  });
});
