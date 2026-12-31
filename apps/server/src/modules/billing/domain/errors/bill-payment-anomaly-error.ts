import type { CalendarDay } from '@lunalabs/time';
import type {
  ChargeAdoptionAnomaly,
  PaymentAnomaly,
} from '../services/payment/charge-payment.types';
import { BILL_MONTH_TAG } from './bill-price-missing-error';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ErrorReport } from '@/shared/domain/contracts/infrastructure/error-reporter';

/** Money where none was owed, or a charge naming a Bill it can't be kept for. */
export type BillPaymentAnomaly = PaymentAnomaly | ChargeAdoptionAnomaly;

/** Why a charge naming the Bill was not kept, as the message says it. */
const NOT_KEPT_BECAUSE: Record<ChargeAdoptionAnomaly, string> = {
  'church-gone': "the Bill's Church was deleted",
  'other-customer': "it is not the customer's we hold for the Bill's Church",
  'other-amount': "its amount is not the Bill's total",
};

export interface BillPaymentAnomalyErrorInput {
  anomaly: BillPaymentAnomaly;
  billId: string;
  /** The provider's id for the charge the money came on. */
  chargeReference: string;
}

export interface BillPaymentAnomalyReportInput
  extends BillPaymentAnomalyErrorInput {
  /** Null once the Church was deleted whole. */
  churchId: ChurchId | null;
  /** The Bill's month, its 1st. */
  month: CalendarDay;
}

/**
 * Money arrived where none was owed: a Bill paid twice, or a payment or
 * refund on a Bill that owes nothing (spec #1551 section 6; #1554 rule 2).
 * It is recorded, and the Platform Operator refunds by hand in the
 * provider. Or a charge we never kept names a Bill it can't be kept for:
 * nothing is stored, and the Platform Operator looks at it in the provider.
 * Names the Bill and the charge only, never the payer.
 */
export class BillPaymentAnomalyError extends Error {
  readonly anomaly: BillPaymentAnomaly;
  readonly billId: string;
  readonly chargeReference: string;

  constructor({
    anomaly,
    billId,
    chargeReference,
  }: BillPaymentAnomalyErrorInput) {
    super(messageOf({ anomaly, billId, chargeReference }));
    this.name = 'BillPaymentAnomalyError';
    this.anomaly = anomaly;
    this.billId = billId;
    this.chargeReference = chargeReference;
  }
}

/**
 * The error report's tags naming the Bill, the charge and the anomaly, for the
 * Platform Operator; the Bill's month goes as `BILL_MONTH_TAG`. Core's privacy
 * allowlist keeps each one only in its form (ADR 0014).
 */
export const BILL_TAG = 'billing_bill';
export const CHARGE_TAG = 'billing_charge';
export const ANOMALY_TAG = 'billing_anomaly';

/** The error report of an anomaly, with all four tags: Bill, charge, month and kind. */
export function billPaymentAnomalyReport({
  anomaly,
  billId,
  chargeReference,
  churchId,
  month,
}: BillPaymentAnomalyReportInput): ErrorReport {
  return {
    error: new BillPaymentAnomalyError({ anomaly, billId, chargeReference }),
    churchId: churchId ?? undefined,
    tags: {
      [BILL_TAG]: billId,
      [CHARGE_TAG]: chargeReference,
      [BILL_MONTH_TAG]: month,
      [ANOMALY_TAG]: anomaly,
    },
  };
}

function messageOf({
  anomaly,
  billId,
  chargeReference,
}: BillPaymentAnomalyErrorInput): string {
  if (anomaly === 'paid-twice') {
    return `Bill ${billId} was paid twice: charge ${chargeReference} is an extra payment.`;
  }
  if (anomaly === 'forgiven-bill-payment') {
    return `Bill ${billId} owes nothing, and charge ${chargeReference} moved money on it.`;
  }
  return `Charge ${chargeReference} names Bill ${billId}, but ${NOT_KEPT_BECAUSE[anomaly]}: it was not kept.`;
}
