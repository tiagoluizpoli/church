import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  ModuleTurnOffKind,
  RetentionWarning,
} from '../../entities/church-module';
import type { ModulesChangeRefusalReason } from '../../services/modules/modules-change-clearance.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Asked inside the change's transaction, after the Church lock is taken. */
export interface ModuleSwitchBillingInput {
  churchId: ChurchId;
  module: string;
  /** The change's instant: for a turn-off, when it was asked for. */
  at: Instant;
  tx: TransactionContext;
}

/** A waiting turn-off that applied, and who it was for. */
export interface TurnOffAppliedInput extends ModuleSwitchBillingInput {
  kind: ModuleTurnOffKind;
}

/** Asked inside a request's transaction, or outside any. */
export interface MaySeeBillingInput {
  churchId: ChurchId;
  /** The caller. */
  actorId: UserId;
  tx?: TransactionContext;
}

export interface MayTurnOnInput extends ModuleSwitchBillingInput {
  /** The Terms version the Owner accepts with the change; never another's. */
  acceptedTermsVersion?: string;
}

/** Why a Module may not be turned on now; it is the refusal's code. */
export type TurnOnRefusalReason =
  | 'TERMS_NOT_ACCEPTED'
  | 'MODULE_PRICE_MISSING'
  | 'BILL_OVERDUE';

/** Asked for the Modules screen, inside a change's transaction or outside any. */
export interface IsTurnOnBlockedInput {
  churchId: ChurchId;
  at: Instant;
  tx?: TransactionContext;
}

export type MayTurnOnAnswer =
  | { allowed: true }
  | { allowed: false; reason: TurnOnRefusalReason };

/**
 * Asked inside the change's transaction, after the Church lock is taken,
 * before every write of the Church's Modules or its time zone.
 */
export interface BeforeModulesChangeInput {
  churchId: ChurchId;
  /** The change's instant. */
  at: Instant;
  tx: TransactionContext;
}

export type BeforeModulesChangeAnswer =
  | {
      ready: true;
      /**
       * Paid Modules Billing asks Core to turn off automatically, from now,
       * before the change; absent or empty, none (spec #1552, section 8).
       */
      turnOffAutomatically?: readonly string[];
    }
  | { ready: false; reason: ModulesChangeRefusalReason };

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

/** A Module's price at one Member Range. */
export interface ModuleRangePrice extends MemberRangeView {
  /** Per month, in whole reais, tax included; null with no price in effect. */
  priceReais: number | null;
}

export interface ModuleListPrice {
  module: string;
  /** At the Church's own Member Range: always its entry of `rangePrices`. */
  priceReais: ModuleRangePrice['priceReais'];
  /** At every Member Range, smallest first. */
  rangePrices: ModuleRangePrice[];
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
  /**
   * It costs nothing for now: to `lastDay`, in the Church's time zone, or
   * with no end set (null). Null when it is charged as usual.
   */
  free: { lastDay: CalendarDay | null } | null;
}

/** Asked for the Modules screen, inside a change's transaction or outside any. */
export interface FindTermsInput {
  churchId: ChurchId;
  at: Instant;
  tx?: TransactionContext;
}

/** A newer Terms version, announced ahead of the day it takes effect. */
export interface AnnouncedTermsView {
  version: string;
  effectiveFrom: Instant;
}

/** The Terms of Use in effect, and whether the Church accepted them. */
export interface ChurchTermsView {
  version: string;
  isAccepted: boolean;
  /** The next version to take effect; null with none announced. */
  announced: AnnouncedTermsView | null;
}

/** Asked under the Church lock, once every change may apply. */
export interface AcceptTermsInput {
  churchId: ChurchId;
  /** Only the Owner's. */
  actorId: UserId;
  version: string;
  correlationId: string;
  at: Instant;
  tx: TransactionContext;
}

/** Asked by the retention job under the Church lock, in its transaction. */
export interface QueueRetentionWarningInput {
  churchId: ChurchId;
  module: string;
  /** `first`, 30 days before the day; `last`, 7 days before. */
  warning: RetentionWarning;
  /** When the Module went off: the time off the warning is for. */
  offSince: Instant;
  /** The day the data is deleted if the warning is stored today. */
  deletionOn: CalendarDay;
  at: Instant;
  tx: TransactionContext;
}

/**
 * The Module switch's billing extension point (ADR-0022): what Core's switch
 * asks Billing, which implements it, so Core imports nothing from Billing.
 */
export interface IModuleSwitchBilling {
  /**
   * Before this Church's Modules or time zone change: Billing issues the
   * Church's missing Bill for the month that has started, as of its first
   * instant minus one, from the state as it still stands (spec #1551, section
   * 4). Not ready stops the change: once it went through, the state that Bill
   * needed would be gone. Ready may name Modules to turn off automatically:
   * Core asks those turn-offs first, under the same clearance.
   */
  beforeModulesChange(
    input: BeforeModulesChangeInput,
  ): Promise<BeforeModulesChangeAnswer>;
  /** The Church's member count, its Member Range and each Module's list price. */
  findListPrices(input: FindListPricesInput): Promise<ListPrices>;
  /** Each Module's Trial and the day it costs money from, in the same order. */
  findTrials(input: FindTrialsInput): Promise<ModuleTrialView[]>;
  /** The Terms in effect and whether the Church accepted them; null with none. */
  findTerms(input: FindTermsInput): Promise<ChurchTermsView | null>;
  /**
   * Whether this Church may turn this Module on now: never while a Bill is
   * overdue, and only with the Terms in effect accepted, before or with this
   * change.
   */
  mayTurnOn(input: MayTurnOnInput): Promise<MayTurnOnAnswer>;
  /**
   * Whether no Module of this Church may be turned on now, whatever its Terms
   * and price: while a Bill is overdue (#1552). It names no reason.
   */
  isTurnOnBlocked(input: IsTurnOnBlockedInput): Promise<boolean>;
  /**
   * The Owner accepts the Terms, in the change's transaction. A version that
   * isn't the one in effect, or one already accepted, changes nothing.
   */
  acceptTerms(input: AcceptTermsInput): Promise<void>;
  /** The earliest a turn-off asked for at `at` may apply. */
  findEarliestTurnOff(input: ModuleSwitchBillingInput): Promise<Instant>;
  /**
   * The Module was turned on: in the same transaction, so a failure undoes it.
   * Starts its Trial if it has none; never starts one again.
   */
  onTurnedOn(input: ModuleSwitchBillingInput): Promise<void>;
  /**
   * A turn-off that waited (for the month's end, or for a running block) was
   * applied: in the same transaction. One applied in its request is never
   * told: the person just did it. `at` is when it applied; `kind`, whether a
   * person asked for it or Billing did.
   */
  onTurnOffApplied(input: TurnOffAppliedInput): Promise<void>;
  /**
   * A waiting Lock was applied: in the same transaction, once per Module it
   * locked. One cleared by a turn-off applying with it is never told.
   */
  onLockApplied(input: ModuleSwitchBillingInput): Promise<void>;
  /**
   * Queues a retention warning (spec #1555) to the Owner and every Finance
   * holder, in the job's transaction. Its Owner's bell, once stored, counts.
   */
  queueRetentionWarning(input: QueueRetentionWarningInput): Promise<void>;
  /**
   * May this caller see the Church's billing? Core picks the words of an answer
   * by it and never says why.
   */
  maySeeBilling(input: MaySeeBillingInput): Promise<boolean>;
}
