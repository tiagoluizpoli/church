import type { AppConfig } from '@church/app-config';
import type { CalendarDay } from '@lunalabs/time';
import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type {
  ChargeableBill,
  ChargeRepository,
  StoredCharge,
} from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type {
  PaymentProvider,
  ProviderCustomerReference,
} from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';
import type { ProviderCleanUpRepository } from '@/modules/billing/domain/contracts/infrastructure/provider-clean-up.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ChargeBillInput {
  bill: ChargeableBill;
}

export interface EnsureCustomerInput {
  bill: ChargeableBill;
}

export interface ReplaceChargeInput {
  /** The Bill's payable charge whose validity ran out. */
  charge: StoredCharge;
}

/** A new payable charge, or the Bill turned out not payable (paid, waived). */
export type ReplaceChargeOutcome = 'replaced' | 'not-payable';

/**
 * Charges a Bill at the provider, one payable charge at a time (spec #1551
 * section 6): the old charge is cancelled, and the cancel confirmed, before
 * a new one is created; "already paid" creates nothing.
 */
export interface IBillCharger {
  /**
   * Ensures the Church's customer from the Bill's payer snapshot, then
   * creates the charge, due on the later of today and our due day. A Bill
   * that stopped being owed while the provider answered gets its new charge
   * cancelled (#1554 rule 3). A charge created beside one another request
   * kept is queued for cancelling in the transaction that keeps the other,
   * then cancelled at once; its row goes once that succeeded.
   *
   * It goes through the Church's Pix Automático authorization, due on our
   * due day, while the setting is on, the authorization is active, the Bill
   * never had a Pix Automático charge cancelled, and today is before the
   * second business day before the due day (spec #1551 section 8);
   * otherwise it is an ordinary charge.
   */
  chargeBill(input: ChargeBillInput): Promise<void>;
  /**
   * The Church's customer at the provider, from the Bill's payer snapshot,
   * kept. Null when the Church was deleted meanwhile: the customer is queued
   * for removal.
   */
  ensureCustomer(
    input: EnsureCustomerInput,
  ): Promise<ProviderCustomerReference | null>;
  /**
   * Cancels the charge, confirmed, then charges the Bill anew, due today,
   * while it is still chargeable. It answers from the Bill's payable charge,
   * whoever stored it.
   */
  replaceCharge(input: ReplaceChargeInput): Promise<ReplaceChargeOutcome>;
  /**
   * Cancels the Bill's payable charge, confirmed, when nobody owes the Bill:
   * it is not unpaid, or its Church was deleted. "Already paid" is applied.
   */
  cancelUnowedCharge(input: CancelUnowedChargeInput): Promise<void>;
  /**
   * Cancels the charge at the provider and keeps it cancelled once the cancel
   * is confirmed: true. "Already paid" goes through the apply step: false.
   */
  cancelCharge(input: CancelChargeOfInput): Promise<boolean>;
}

export interface BillChargerDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: ChargeRepository;
  pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'findLiveAuthorization' | 'hasCancelledPixAutomaticCharge'
  >;
  paymentApplier: IPaymentApplier;
  providerCleanUpRepository: Pick<
    ProviderCleanUpRepository,
    'queueCleanUp' | 'removeCleanUp'
  >;
  unitOfWork: UnitOfWork;
  policy: Pick<AppConfig['billing'], 'pixAutomaticEnabled'>;
}

export interface ChargeRouteInput {
  bill: ChargeableBill;
  /** Today in the Church's time zone. */
  day: CalendarDay;
}

/** How the charge is created: ordinary, or through the authorization. */
export type ChargeRoute =
  | { kind: 'ordinary' }
  | { kind: 'pix-automatic'; authorizationId: string; reference: string };

export interface CancelChargeOfInput {
  charge: StoredCharge;
}

export interface CancelUnowedChargeInput {
  /** A payable charge, as reconciliation read it. */
  charge: StoredCharge;
}

export interface CancelUnkeptChargeInput {
  /** The provider's id for the charge no Bill keeps. */
  reference: string;
  /** Its clean-up row; null when the same cancel was queued already. */
  cleanUpId: string | null;
}
