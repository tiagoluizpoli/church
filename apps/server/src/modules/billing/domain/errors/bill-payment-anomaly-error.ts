import type {
  ChargeAdoptionAnomaly,
  PaymentAnomaly,
} from '../services/payment/charge-payment.types';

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

/** The error report's tags naming the Bill and the charge, for the Platform Operator. */
export const BILL_TAG = 'billing_bill';
export const CHARGE_TAG = 'billing_charge';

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
