import type { Instant } from '@lunalabs/time';
import type { BillStatus } from '../payment/charge-payment.types';

/**
 * Which "Bill issued" the Owner and Finance get (spec #1551 section 9): with
 * the payment link, with "adicione os dados de cobrança", or without the link
 * once the provider stayed down too long ("o link chega em seguida").
 */
export type BillIssuedLink = 'ready' | 'no-profile' | 'later';

/** A Bill as the "Bill issued" step reads it, under its lock. */
export interface BillIssuedFacts {
  /** Null once the Church was deleted whole (Q24). */
  churchId: string | null;
  status: BillStatus;
  totalCentavos: number;
  issuedAt: Instant;
  /** The payer snapshot at issue held a Billing Profile. */
  hadPayer: boolean;
  /** The Bill has a payable charge now. */
  hasCharge: boolean;
  /** When the Owner and Finance were told; null before. */
  toldAt: Instant | null;
  /** When the billing email's Transactional email was queued or skipped; null before. */
  emailedAt: Instant | null;
}

export interface BillIssuedStepInput {
  bill: BillIssuedFacts;
  at: Instant;
  /** `billing.billIssuedFallbackHours`. */
  fallbackHours: number;
}

/** What is owed now: the Owner and Finance's notice, and the billing email's. */
export interface BillIssuedStep {
  tell: BillIssuedLink | null;
  email: boolean;
}

export interface SendsMoneyNoticesInput {
  bill: Pick<BillIssuedFacts, 'churchId' | 'totalCentavos'>;
}
