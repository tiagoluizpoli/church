import { describe, expect, it } from 'vitest';
import {
  billStandingOf,
  canPayBill,
} from '@/modules/billing/domain/services/bill/bill-standing';

const unpaid = (isOverdue: boolean, hasPayer = true) =>
  billStandingOf({ status: 'unpaid', hasPayer, isOverdue });

describe('a Bill’s standing', () => {
  it('is open while the overdue rule says it is not overdue', () => {
    expect(unpaid(false)).toBe('open');
  });

  it('is overdue when the overdue rule says so', () => {
    expect(unpaid(true)).toBe('overdue');
  });

  it('reads Sem dados de cobrança while unpaid with no payer, until it is overdue', () => {
    expect(unpaid(false, false)).toBe('no-payer');
    expect(unpaid(true, false)).toBe('overdue');
  });

  it.each([
    ['paid', 'paid'],
    ['nothing-to-pay', 'nothing-to-pay'],
    ['forgiven', 'nothing-to-pay'],
  ] as const)('a %s Bill reads %s, whatever the overdue rule says', (status, standing) => {
    expect(billStandingOf({ status, hasPayer: true, isOverdue: true })).toBe(
      standing,
    );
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
