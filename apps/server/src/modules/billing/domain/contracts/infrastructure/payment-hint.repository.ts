import type { Instant } from '@lunalabs/time';
import type {
  PaymentHint,
  PaymentProviderName,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

export interface StoreHintInput {
  provider: PaymentProviderName;
  hint: PaymentHint;
  /** The Church of the charge, when the charge is ours; the hint goes with it. */
  churchId: ChurchId | null;
  receivedAt: Instant;
}

export interface FindChurchOfChargeInput {
  provider: PaymentProviderName;
  /** The provider's id for the charge. */
  reference: string;
}

export interface ListUnprocessedHintsInput {
  provider: PaymentProviderName;
  limit: number;
  /** The last hint of the batch before; omitted for the first batch. */
  after?: StoredHintCursor;
}

/** Where a batch of hints ended: hints are read by when they arrived, then id. */
export interface StoredHintCursor {
  receivedAt: Instant;
  id: string;
}

/** A charge's hint not yet applied. */
export interface StoredChargeHint extends StoredHintCursor {
  /** The provider's id for the charge to read again. */
  chargeReference: string;
}

export interface MarkHintProcessedInput {
  id: string;
  at: Instant;
}

/**
 * Webhook hints (spec #1551 section 7): which charge to read again, never the
 * payload. One per provider event id.
 */
export interface PaymentHintRepository {
  /** True when stored; false for an event id already stored, which stores nothing. */
  store(input: StoreHintInput): Promise<boolean>;
  /** The Church whose Bill the charge is of; null for a charge we don't have or a Bill with no Church. */
  findChurchOfCharge(input: FindChurchOfChargeInput): Promise<ChurchId | null>;
  /** Charge hints not yet processed, oldest first. */
  listUnprocessed(
    input: ListUnprocessedHintsInput,
  ): Promise<StoredChargeHint[]>;
  markProcessed(input: MarkHintProcessedInput): Promise<void>;
}
