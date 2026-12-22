import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Asked inside the change's transaction, after the Church lock is taken. */
export interface ModuleSwitchBillingInput {
  churchId: ChurchId;
  module: string;
  /** The change's instant: for a turn-off, when it was asked for. */
  at: Instant;
  tx: TransactionContext;
}

/**
 * Why a Module may not be turned on now; it is the refusal's code. None yet:
 * Billing adds `TERMS_NOT_ACCEPTED`, `MODULE_PRICE_MISSING` and, later, overdue.
 */
export type TurnOnRefusalReason = never;

export type MayTurnOnAnswer =
  | { allowed: true }
  | { allowed: false; reason: TurnOnRefusalReason };

/**
 * The Module switch's billing extension point (ADR-0022): what Core's switch
 * asks Billing, which implements it, so Core imports nothing from Billing.
 */
export interface IModuleSwitchBilling {
  /** Whether this Church may turn this Module on now. */
  mayTurnOn(input: ModuleSwitchBillingInput): Promise<MayTurnOnAnswer>;
  /** The earliest a turn-off asked for at `at` may apply. */
  findEarliestTurnOff(input: ModuleSwitchBillingInput): Promise<Instant>;
  /** The Module was turned on: in the same transaction, so a failure undoes it. */
  onTurnedOn(input: ModuleSwitchBillingInput): Promise<void>;
}
