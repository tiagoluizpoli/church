import type { Instant } from '@lunalabs/time';
import type { IBillMoneyNotices } from '@/modules/billing/domain/contracts/application/bill-money-notices';
import type { IBillSettler } from '@/modules/billing/domain/contracts/application/bill-settler';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  ProviderCharge,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ProviderCleanUpRepository } from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ApplyChargeInput {
  /** The charge as the provider read it just now. */
  charge: ProviderCharge;
  /**
   * When the caller began the read, noted before it asked the provider: an
   * older read than the one the charge holds changes nothing.
   */
  readAt: Instant;
}

/**
 * Applied to its Bill; of no Bill we have, or not kept for the one it names
 * (another system's charge, or one the operator is told of); or older than
 * the read the charge holds, so nothing changed.
 */
export type ApplyChargeOutcome = 'applied' | 'not-ours' | 'stale';

export interface CancelAtProviderInput {
  /** The provider's id for the charge. */
  reference: string;
}

/**
 * Applies a charge's state, read again from the provider, to its Bill
 * (spec #1551 sections 6 and 7). A webhook never changes state by itself.
 */
export interface IPaymentApplier {
  /** Safe to apply again with the same state: it then changes nothing. */
  apply(input: ApplyChargeInput): Promise<ApplyChargeOutcome>;
  /**
   * Cancels a charge at the provider; a charge we keep is kept cancelled.
   * True when cancelled. "Already paid" reads it again and applies its state
   * (it may have been refunded since): false.
   */
  cancel(input: CancelAtProviderInput): Promise<boolean>;
}

export interface PaymentApplierDependencies {
  paymentProvider: Pick<
    PaymentProvider,
    'provider' | 'cancelCharge' | 'getCharge'
  >;
  chargeRepository: ChargeRepository;
  /** Taken before the Bill's lock, as every path that settles takes them. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** The settle step, after every change to the Bill, in its transaction. */
  billSettler: IBillSettler;
  /** A payable charge left beside the payment that settled its Bill is queued for cancelling. */
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'queueCleanUp' | 'removeCleanUp'
  >;
  unitOfWork: UnitOfWork;
  errorReporter: ErrorReporter;
  /** "Payment confirmed", queued in the transaction that marks the Bill paid. */
  moneyNotices: Pick<IBillMoneyNotices, 'tellPaymentConfirmed'>;
}

export interface StoredChargeOfInput {
  charge: ProviderCharge;
  readAt: Instant;
}

/** A payable charge beside the payment that settled its Bill, and its clean-up row. */
export interface SiblingCharge {
  reference: string;
  /** Null when the same cancel was queued already: the job owns that row. */
  cleanUpId: string | null;
}

export interface CancelSiblingInput {
  sibling: SiblingCharge;
}
