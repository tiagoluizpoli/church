import { type CalendarDay, parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { ProviderChargeState } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import { chargePaymentOf } from '@/modules/billing/domain/services/payment/charge-payment';
import type {
  ChargePaymentInput,
  RecordedPayment,
} from '@/modules/billing/domain/services/payment/charge-payment.types';

const day = (value: string): CalendarDay => parseCalendarDay({ value });

/** April's Bill: R$ 99, one charge of it. */
const AMOUNT = 9900;
const CHARGE = 'charge-a';
const OTHER_CHARGE = 'charge-b';
const PAID_ON = day('2027-04-08');
const LEARNT_ON = day('2027-04-09');
const REFUNDED_ON = day('2027-04-20');
const LOST_ON = day('2027-05-02');

const paid: ProviderChargeState = { status: 'paid', paidOn: PAID_ON };

const of = (
  state: ProviderChargeState,
  history: RecordedPayment[] = [],
  billStatus: ChargePaymentInput['billStatus'] = 'unpaid',
) =>
  chargePaymentOf({
    billStatus,
    chargeId: CHARGE,
    amountCentavos: AMOUNT,
    state,
    history,
    learntOn: LEARNT_ON,
  });

const recorded = (
  kind: RecordedPayment['kind'],
  chargeId = CHARGE,
  amountCentavos = AMOUNT,
): RecordedPayment => ({ chargeId, kind, amountCentavos });

const refunded = (
  refundedCents: number,
  refundedOn: CalendarDay | null = REFUNDED_ON,
): ProviderChargeState => ({
  status: 'refunded',
  paidOn: PAID_ON,
  refundedOn,
  refundedCents,
  whole: refundedCents === AMOUNT,
});

describe('what a charge’s state does to its Bill', () => {
  describe('paid', () => {
    it('pays the Bill on the day the payer paid, recording the payment once', () => {
      expect(of(paid)).toEqual({
        record: [{ kind: 'paid', amountCentavos: AMOUNT, happenedOn: PAID_ON }],
        changes: [{ kind: 'paid', paidOn: PAID_ON }],
        anomalies: [],
      });
    });

    it('does nothing when the payment is already recorded', () => {
      expect(of(paid, [recorded('paid')], 'paid')).toEqual({
        record: [],
        changes: [],
        anomalies: [],
      });
    });

    it('does nothing for a payable or a cancelled charge', () => {
      const nothing = { record: [], changes: [], anomalies: [] };

      expect(of({ status: 'payable' })).toEqual(nothing);
      expect(of({ status: 'cancelled' })).toEqual(nothing);
    });

    it('records a second payment as paid twice, leaves the Bill paid and reports it', () => {
      expect(of(paid, [recorded('paid', OTHER_CHARGE)], 'paid')).toEqual({
        record: [
          { kind: 'paid-twice', amountCentavos: AMOUNT, happenedOn: PAID_ON },
        ],
        changes: [],
        anomalies: ['paid-twice'],
      });
    });

    it('catches up a charge first learnt refunded: paid, then refunded and reopened', () => {
      expect(of(refunded(AMOUNT))).toEqual({
        record: [
          { kind: 'paid', amountCentavos: AMOUNT, happenedOn: PAID_ON },
          { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: REFUNDED_ON },
        ],
        changes: [{ kind: 'paid', paidOn: PAID_ON }, { kind: 'reopened' }],
        anomalies: [],
      });
    });
  });

  describe('refunds', () => {
    it('reopens the Bill on a whole refund, on the day the money returned', () => {
      expect(of(refunded(AMOUNT), [recorded('paid')], 'paid')).toEqual({
        record: [
          { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: REFUNDED_ON },
        ],
        changes: [{ kind: 'reopened' }],
        anomalies: [],
      });
    });

    it('records a partial refund and keeps the Bill paid', () => {
      expect(of(refunded(2000), [recorded('paid')], 'paid')).toEqual({
        record: [
          {
            kind: 'partial-refund',
            amountCentavos: 2000,
            happenedOn: REFUNDED_ON,
          },
        ],
        changes: [],
        anomalies: [],
      });
    });

    it('records only what returned since, and reopens when the rest returns', () => {
      // R$ 20 returned first, then the other R$ 79: 9900 − 2000 = 7900.
      const history = [
        recorded('paid'),
        recorded('partial-refund', CHARGE, 2000),
      ];

      expect(of(refunded(2000), history, 'paid').record).toEqual([]);
      expect(of(refunded(AMOUNT), history, 'paid')).toEqual({
        record: [
          { kind: 'refunded', amountCentavos: 7900, happenedOn: REFUNDED_ON },
        ],
        changes: [{ kind: 'reopened' }],
        anomalies: [],
      });
    });

    it('keeps the day it first learnt of a refund the provider gives no day for', () => {
      expect(
        of(refunded(AMOUNT, null), [recorded('paid')], 'paid').record,
      ).toEqual([
        { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: LEARNT_ON },
      ]);
    });

    it('never records a whole refund twice, so a stored day is never overwritten', () => {
      const history = [recorded('paid'), recorded('refunded')];

      expect(of(refunded(AMOUNT, null), history, 'unpaid')).toEqual({
        record: [],
        changes: [],
        anomalies: [],
      });
    });
  });

  describe('rule 1: a whole refund reopens only when no other payment stands', () => {
    it('leaves the Bill paid when the extra payment of a Bill paid twice is refunded', () => {
      const history = [recorded('paid', OTHER_CHARGE), recorded('paid-twice')];

      expect(of(refunded(AMOUNT), history, 'paid')).toEqual({
        record: [
          { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: REFUNDED_ON },
        ],
        changes: [],
        anomalies: [],
      });
    });

    it('leaves the Bill paid when the first payment is refunded and the second stands', () => {
      const history = [recorded('paid'), recorded('paid-twice', OTHER_CHARGE)];

      expect(of(refunded(AMOUNT), history, 'paid').changes).toEqual([]);
    });

    it('reopens once the other payment was refunded too', () => {
      const history = [
        recorded('paid'),
        recorded('paid-twice', OTHER_CHARGE),
        recorded('refunded', OTHER_CHARGE),
      ];

      expect(of(refunded(AMOUNT), history, 'paid').changes).toEqual([
        { kind: 'reopened' },
      ]);
    });

    it('reopens when the extra payment is refunded after the first one was', () => {
      const history = [
        recorded('paid', OTHER_CHARGE),
        recorded('paid-twice'),
        recorded('refunded', OTHER_CHARGE),
      ];

      expect(of(refunded(AMOUNT), history, 'paid')).toEqual({
        record: [
          { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: REFUNDED_ON },
        ],
        changes: [{ kind: 'reopened' }],
        anomalies: [],
      });
    });

    it('reopens when the extra payment is lost to a chargeback after the first was refunded', () => {
      const state: ProviderChargeState = {
        status: 'chargeback-lost',
        paidOn: PAID_ON,
        lostOn: LOST_ON,
      };
      const history = [
        recorded('paid', OTHER_CHARGE),
        recorded('paid-twice'),
        recorded('refunded', OTHER_CHARGE),
      ];

      expect(of(state, history, 'paid')).toEqual({
        record: [
          {
            kind: 'chargeback-lost',
            amountCentavos: AMOUNT,
            happenedOn: LOST_ON,
          },
        ],
        changes: [{ kind: 'reopened' }],
        anomalies: [],
      });
    });
  });

  describe('chargebacks', () => {
    it('records a chargeback request on the day we learnt it and keeps the Bill paid', () => {
      const state: ProviderChargeState = {
        status: 'chargeback-requested',
        paidOn: PAID_ON,
      };

      expect(of(state, [recorded('paid')], 'paid')).toEqual({
        record: [
          {
            kind: 'chargeback-requested',
            amountCentavos: AMOUNT,
            happenedOn: LEARNT_ON,
          },
        ],
        changes: [],
        anomalies: [],
      });
      expect(
        of(state, [recorded('paid'), recorded('chargeback-requested')], 'paid')
          .record,
      ).toEqual([]);
    });

    it('reopens the Bill when the chargeback is lost, on the day the money was gone', () => {
      const state: ProviderChargeState = {
        status: 'chargeback-lost',
        paidOn: PAID_ON,
        lostOn: LOST_ON,
      };
      const history = [recorded('paid'), recorded('chargeback-requested')];

      expect(of(state, history, 'paid')).toEqual({
        record: [
          {
            kind: 'chargeback-lost',
            amountCentavos: AMOUNT,
            happenedOn: LOST_ON,
          },
        ],
        changes: [{ kind: 'reopened' }],
        anomalies: [],
      });
      expect(
        of(state, [...history, recorded('chargeback-lost')], 'unpaid'),
      ).toEqual({ record: [], changes: [], anomalies: [] });
    });

    it('leaves the Bill paid when a lost chargeback is on its extra payment', () => {
      const state: ProviderChargeState = {
        status: 'chargeback-lost',
        paidOn: PAID_ON,
        lostOn: LOST_ON,
      };
      const history = [recorded('paid', OTHER_CHARGE), recorded('paid-twice')];

      expect(of(state, history, 'paid').changes).toEqual([]);
    });
  });

  describe('rule 2: money learnt on a forgiven Bill never changes its status', () => {
    it('records a payment and reports it, leaving the Bill forgiven', () => {
      expect(of(paid, [], 'forgiven')).toEqual({
        record: [{ kind: 'paid', amountCentavos: AMOUNT, happenedOn: PAID_ON }],
        changes: [],
        anomalies: ['forgiven-bill-payment'],
      });
    });

    it('records a whole refund and reports it, leaving the Bill forgiven', () => {
      expect(of(refunded(AMOUNT), [recorded('paid')], 'forgiven')).toEqual({
        record: [
          { kind: 'refunded', amountCentavos: AMOUNT, happenedOn: REFUNDED_ON },
        ],
        changes: [],
        anomalies: ['forgiven-bill-payment'],
      });
    });

    it('records a partial refund and reports it, leaving the Bill forgiven', () => {
      expect(of(refunded(2000), [recorded('paid')], 'forgiven')).toEqual({
        record: [
          {
            kind: 'partial-refund',
            amountCentavos: 2000,
            happenedOn: REFUNDED_ON,
          },
        ],
        changes: [],
        anomalies: ['forgiven-bill-payment'],
      });
    });

    it('treats a R$ 0 Bill the same way', () => {
      expect(of(paid, [], 'nothing-to-pay').anomalies).toEqual([
        'forgiven-bill-payment',
      ]);
    });

    it('reports nothing again for what is already recorded', () => {
      expect(of(paid, [recorded('paid')], 'forgiven').anomalies).toEqual([]);
    });
  });
});
