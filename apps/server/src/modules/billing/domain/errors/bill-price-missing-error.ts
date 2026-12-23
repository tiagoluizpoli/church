import { DomainError } from '@lunalabs/building-blocks';

export interface BillPriceMissingErrorInput {
  module: string;
  /** The Member Range's position, from 1. */
  memberRange: number;
}

/**
 * A Bill needs a price the Price Table doesn't have for its Module and Member
 * Range on the Bill's 1st: the Bill is never issued without it (spec #1551,
 * section 4). Names the Module and Range only.
 */
export class BillPriceMissingError extends DomainError {
  readonly code = 'BILL_PRICE_MISSING' as const;
  readonly module: string;
  readonly memberRange: number;

  constructor({ module, memberRange }: BillPriceMissingErrorInput) {
    super(`No price in effect for ${module} in Member Range ${memberRange}.`);
    this.module = module;
    this.memberRange = memberRange;
  }
}

/** The error report's tag naming the Bill's month, for the Platform Operator. */
export const BILL_MONTH_TAG = 'billing_bill_month';
