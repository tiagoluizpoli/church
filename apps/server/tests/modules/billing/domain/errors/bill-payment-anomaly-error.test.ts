import { describe, expect, it } from 'vitest';
import { BillPaymentAnomalyError } from '@/modules/billing/domain/errors/bill-payment-anomaly-error';

const BILL = 'b111c0de-0000-4000-8000-0000000000a1';

describe('BillPaymentAnomalyError', () => {
  it('names a Bill paid twice and the extra charge, never the payer', () => {
    const error = new BillPaymentAnomalyError({
      anomaly: 'paid-twice',
      billId: BILL,
      chargeReference: 'pay_2',
    });

    expect(error.name).toBe('BillPaymentAnomalyError');
    expect(error.message).toBe(
      `Bill ${BILL} was paid twice: charge pay_2 is an extra payment.`,
    );
    expect(error).toMatchObject({
      anomaly: 'paid-twice',
      billId: BILL,
      chargeReference: 'pay_2',
    });
  });

  it('names money moved on a Bill that owes nothing', () => {
    const error = new BillPaymentAnomalyError({
      anomaly: 'forgiven-bill-payment',
      billId: BILL,
      chargeReference: 'pay_1',
    });

    expect(error.message).toBe(
      `Bill ${BILL} owes nothing, and charge pay_1 moved money on it.`,
    );
  });
});
