import type { IPaymentApplier } from '@/modules/billing/domain/contracts/application/payment-applier';
import type {
  ChargeableBill,
  ChargeRepository,
  StoredCharge,
} from '@/modules/billing/domain/contracts/infrastructure/charge.repository';
import type { PaymentProvider } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface ChargeBillInput {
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
   * cancelled (#1554 rule 3).
   */
  chargeBill(input: ChargeBillInput): Promise<void>;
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
}

export interface BillChargerDependencies {
  paymentProvider: PaymentProvider;
  chargeRepository: ChargeRepository;
  paymentApplier: IPaymentApplier;
  unitOfWork: UnitOfWork;
}

export interface CancelChargeOfInput {
  charge: StoredCharge;
}

export interface CancelUnowedChargeInput {
  /** A payable charge, as reconciliation read it. */
  charge: StoredCharge;
}

export interface CancelAtProviderInput {
  /** The provider's id for the charge. */
  chargeId: string;
}
