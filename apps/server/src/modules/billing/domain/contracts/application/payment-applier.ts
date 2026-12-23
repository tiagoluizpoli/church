import type { IBillMoneyNotices } from '@/modules/billing/domain/contracts/application/bill-money-notices';
import type { IBillSettler } from '@/modules/billing/domain/contracts/application/bill-settler';
import type { ChargeRepository } from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  ProviderCharge,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ApplyChargeInput {
  /** The charge as the provider read it just now. */
  charge: ProviderCharge;
}

/** Applied to its Bill, or of no Bill we have (another system's charge). */
export type ApplyChargeOutcome = 'applied' | 'not-ours';

/**
 * Applies a charge's state, read again from the provider, to its Bill
 * (spec #1551 sections 6 and 7). A webhook never changes state by itself.
 */
export interface IPaymentApplier {
  /** Safe to apply again with the same state: it then changes nothing. */
  apply(input: ApplyChargeInput): Promise<ApplyChargeOutcome>;
}

export interface PaymentApplierDependencies {
  paymentProvider: Pick<PaymentProvider, 'provider'>;
  chargeRepository: ChargeRepository;
  /** Taken before the Bill's lock, as every path that settles takes them. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** The settle step, after every change to the Bill, in its transaction. */
  billSettler: IBillSettler;
  unitOfWork: UnitOfWork;
  errorReporter: ErrorReporter;
  /** "Payment confirmed", queued in the transaction that marks the Bill paid. */
  moneyNotices: Pick<IBillMoneyNotices, 'tellPaymentConfirmed'>;
}

export interface StoredChargeOfInput {
  charge: ProviderCharge;
}
