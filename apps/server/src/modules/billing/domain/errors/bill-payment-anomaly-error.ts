import type { PaymentAnomaly } from '../services/payment/charge-payment.types';

export interface BillPaymentAnomalyErrorInput {
  anomaly: PaymentAnomaly;
  billId: string;
  /** The provider's id for the charge the money came on. */
  chargeReference: string;
}

/**
 * Money arrived where none was owed: a Bill paid twice, or a payment or
 * refund on a Bill that owes nothing (spec #1551 section 6; #1554 rule 2).
 * It is recorded, and the Platform Operator refunds by hand in the
 * provider. Names the Bill and the charge only, never the payer.
 */
export class BillPaymentAnomalyError extends Error {
  readonly anomaly: PaymentAnomaly;
  readonly billId: string;
  readonly chargeReference: string;

  constructor({
    anomaly,
    billId,
    chargeReference,
  }: BillPaymentAnomalyErrorInput) {
    super(
      anomaly === 'paid-twice'
        ? `Bill ${billId} was paid twice: charge ${chargeReference} is an extra payment.`
        : `Bill ${billId} owes nothing, and charge ${chargeReference} moved money on it.`,
    );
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
