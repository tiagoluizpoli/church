import type { CalendarDay, Instant } from '@lunalabs/time';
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
 * Why a Module may not be turned on now; it is the refusal's code. Billing
 * adds `TERMS_NOT_ACCEPTED` and, later, overdue.
 */
export type TurnOnRefusalReason = 'MODULE_PRICE_MISSING';

export type MayTurnOnAnswer =
  | { allowed: true }
  | { allowed: false; reason: TurnOnRefusalReason };

/** Asked for the Modules screen, inside a change's transaction or outside any. */
export interface FindListPricesInput {
  churchId: ChurchId;
  /** The paid Modules to price. */
  modules: readonly string[];
  at: Instant;
  tx?: TransactionContext;
}

/** A Member Range by the members it holds; `upTo` null for the last one. */
export interface MemberRangeView {
  from: number;
  upTo: number | null;
}

export interface ModuleListPrice {
  module: string;
  /** Per month, in whole reais, tax included; null with no price in effect. */
  priceReais: number | null;
}

export interface ListPrices {
  memberCount: number;
  memberRange: MemberRangeView;
  /** One for each Module asked about, in the same order. */
  modules: ModuleListPrice[];
}

/** Asked for the Modules screen, inside a change's transaction or outside any. */
export interface FindTrialsInput {
  churchId: ChurchId;
  /** The paid Modules asked about. */
  modules: readonly string[];
  tx?: TransactionContext;
}

/** A paid Module's Trial and charging, in the Church's days. */
export interface ModuleTrialView {
  module: string;
  /** Null before the Module was ever turned on. */
  trial: { startedAt: Instant; lastDay: CalendarDay } | null;
  /** The day the Module costs money from; null with no Trial. */
  chargeableFrom: CalendarDay | null;
}

/**
 * The Module switch's billing extension point (ADR-0022): what Core's switch
 * asks Billing, which implements it, so Core imports nothing from Billing.
 */
export interface IModuleSwitchBilling {
  /** The Church's member count, its Member Range and each Module's list price. */
  findListPrices(input: FindListPricesInput): Promise<ListPrices>;
  /** Each Module's Trial and the day it costs money from, in the same order. */
  findTrials(input: FindTrialsInput): Promise<ModuleTrialView[]>;
  /** Whether this Church may turn this Module on now. */
  mayTurnOn(input: ModuleSwitchBillingInput): Promise<MayTurnOnAnswer>;
  /** The earliest a turn-off asked for at `at` may apply. */
  findEarliestTurnOff(input: ModuleSwitchBillingInput): Promise<Instant>;
  /**
   * The Module was turned on: in the same transaction, so a failure undoes it.
   * Starts its Trial if it has none; never starts one again.
   */
  onTurnedOn(input: ModuleSwitchBillingInput): Promise<void>;
}
