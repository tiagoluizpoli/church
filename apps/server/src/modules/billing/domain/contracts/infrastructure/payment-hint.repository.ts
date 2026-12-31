import type { Instant } from '@lunalabs/time';
import type {
  PaymentHint,
  PaymentHintTarget,
  PaymentProviderName,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';

export interface StoreHintInput {
  provider: PaymentProviderName;
  hint: PaymentHint;
  /** The Church of the charge or authorization, when it is ours; the hint goes with it. */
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

export interface FindChurchOfAuthorizationInput {
  provider: PaymentProviderName;
  /** The provider's id for the Pix Automático authorization. */
  reference: string;
}

/** A hint not yet applied: the charge or the authorization to read again. */
export interface StoredPaymentHint extends StoredHintCursor {
  target: PaymentHintTarget;
}

export interface MarkHintProcessedInput {
  id: string;
  at: Instant;
}

/**
 * Webhook hints (spec #1551 section 7): which charge or Pix Automático
 * authorization to read again, never the payload. One per provider event id.
 */
export interface PaymentHintRepository {
  /** True when stored; false for an event id already stored, which stores nothing. */
  store(input: StoreHintInput): Promise<boolean>;
  /** The Church whose Bill the charge is of; null for a charge we don't have or a Bill with no Church. */
  findChurchOfCharge(input: FindChurchOfChargeInput): Promise<ChurchId | null>;
  /** The Church of the Pix Automático authorization; null for one we don't have. */
  findChurchOfAuthorization(
    input: FindChurchOfAuthorizationInput,
  ): Promise<ChurchId | null>;
  /** Hints not yet processed, of charges and of authorizations, oldest first. */
  listUnprocessed(
    input: ListUnprocessedHintsInput,
  ): Promise<StoredPaymentHint[]>;
  markProcessed(input: MarkHintProcessedInput): Promise<void>;
}
