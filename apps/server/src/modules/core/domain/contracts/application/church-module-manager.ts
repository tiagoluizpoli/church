import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { ChurchModule, ModuleTurnOff } from '../../entities/church-module';
import type { ModulesChangeRefusalReason } from '../../services/modules/modules-change-clearance.types';
import type { IAuthorityManager } from './authority-manager';
import type { ModuleRetentionShare } from './module-retention-share';
import type {
  ChurchTermsView,
  IModuleSwitchBilling,
  MemberRangeView,
  ModuleListPrice,
  ModuleTrialView,
  TurnOnRefusalReason,
} from './module-switch-billing';
import type { IRunningTimeBlockReader } from './running-time-block-reader';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { ModulesChangeClearance } from '@/modules/core/domain/services/modules/modules-change-clearance.types';
import type { RetentionView } from '@/modules/core/domain/services/retention/retention-rule.types';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface GetChurchModulesInput {
  churchId: ChurchId;
  /** Who reads: the Terms say whether they may accept them. */
  actorId: UserId;
}

/** A waiting turn-off as its Church's Admins read it. */
export interface ChurchModuleTurnOffView
  extends Pick<ModuleTurnOff, 'kind' | 'requestedAt' | 'appliesNotBefore'> {
  /** As stored, or, before a look found it due, its earliest plus the cap. */
  latestAt: Instant;
}

/** One Module as its Church's Admins read it. */
export interface ChurchModuleView
  extends Pick<ChurchModule, 'module' | 'isOn'>,
    Pick<ModuleTrialView, 'trial' | 'chargeableFrom' | 'free'> {
  turningOff: ChurchModuleTurnOffView | null;
  /** Read-only now (spec #1552). */
  locked: boolean;
  /** A Lock waits for a running time block. */
  lockWaiting: boolean;
  listPriceReais: ModuleListPrice['priceReais'];
  rangePrices: ModuleListPrice['rangePrices'];
  /**
   * How long its data is kept while off, and when it goes (spec #1555); null
   * for a Module with no retention share.
   */
  dataRetention: RetentionView | null;
}

export interface OpenCycleView {
  name: string;
  endDate: CalendarDay;
}

/** The Terms of Use in effect, as the reader sees them. */
export interface ChurchModulesTermsView extends ChurchTermsView {
  /** Only the Owner accepts them. */
  mayAccept: boolean;
}

export interface ChurchModulesView {
  /** The Church's members, counted live, and the Member Range they fall in. */
  memberCount: number;
  memberRange: MemberRangeView;
  /** Every Module a Church can turn on or off, in the app's fixed order. */
  modules: ChurchModuleView[];
  /** Open Cycles that haven't ended in the Church's own day, newest first. */
  openCycles: OpenCycleView[];
  /** Null with no version in effect: then no paid Module turns on. */
  terms: ChurchModulesTermsView | null;
  /** Billing's neutral answer: no Module may be turned on now (#1552). */
  turnOnBlocked: boolean;
}

export interface ModuleChange {
  module: string;
  isOn: boolean;
}

interface ChurchModuleRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
}

export interface UpdateChurchModulesRequest extends ChurchModuleRequest {
  /** At most one for each Module. */
  changes: ModuleChange[];
  /** The Terms version accepted with the changes, honoured only from the Owner. */
  acceptedTermsVersion?: string;
  /** The server's logger, told of a wait the operator set wrong. */
  logError: (message: string) => void;
}

export type UpdateChurchModulesOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-switchable' }
  /**
   * Billing refused to turn `module` on: nothing changed. An overdue Bill is
   * `MODULE_TURN_ON_BLOCKED` to a caller who may not see the Church's billing.
   */
  | {
      kind: 'refused';
      module: string;
      reason: TurnOnRefusalReason | 'MODULE_TURN_ON_BLOCKED';
    }
  /** This month's Bill couldn't be issued first: nothing changed. */
  | { kind: 'bill-not-issued'; reason: ModulesChangeRefusalReason }
  | { kind: 'applied'; view: ChurchModulesView };

export interface CancelModuleTurnOffRequest extends ChurchModuleRequest {
  module: string;
}

export type CancelModuleTurnOffOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-switchable' }
  | { kind: 'not-pending' }
  /** Billing's turn-off: never cancelled here; the words depend on the caller. */
  | { kind: 'automatic'; maySeeBilling: boolean }
  /** A person's turn-off, due while the Module is locked: only the payment lets it be cancelled. */
  | { kind: 'held-by-lock'; maySeeBilling: boolean }
  /** This month's Bill couldn't be issued first: the turn-off still waits. */
  | { kind: 'bill-not-issued'; reason: ModulesChangeRefusalReason }
  | { kind: 'applied' };

export interface ClearBeforeChangeInput {
  churchId: ChurchId;
  at: Instant;
  tx: TransactionContext;
}

/** Billing's answer to "before this Church's Modules change", as Core keeps it. */
export type ModulesChangeClearanceAnswer =
  | { kind: 'cleared'; clearance: ModulesChangeClearance }
  | { kind: 'refused'; reason: ModulesChangeRefusalReason };

export interface ApplyModuleTurnOffsInput {
  churchId: ChurchId;
}

export interface ReadChurchModulesInput extends GetChurchModulesInput {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface FindMaxTurnOffWaitInput
  extends Partial<Pick<UpdateChurchModulesRequest, 'logError'>> {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/**
 * Billing's commands (spec #1552). Each runs in Billing's own transaction,
 * which may already hold the Church lock, takes that lock and asks "before this
 * Church's Modules change" as every change does.
 */
interface BillingCommandInput {
  churchId: ChurchId;
  /** The asking run's instant. */
  at: Instant;
  tx: TransactionContext;
}

export type RequestLockInput = BillingCommandInput;

export type UnlockInput = BillingCommandInput;

export interface UnlockAnswer {
  /** Whether any of its Modules was locked, not just waiting for the Lock. */
  hadLock: boolean;
}

export interface TurnOffAutomaticallyInput extends BillingCommandInput {
  /** The paid Modules to turn off. */
  modules: readonly string[];
}

export interface AskAutomaticTurnOffsInput extends TurnOffAutomaticallyInput {
  /** The change's clearance: the issue-first question was asked. */
  clearance: ModulesChangeClearance;
}

export interface MayChangeModulesInput extends ChurchModuleRequest {
  tx: TransactionContext;
}

export interface IsOwnerInput extends ChurchModuleRequest {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface IChurchModuleManager {
  getModules(input: GetChurchModulesInput): Promise<ChurchModulesView>;
  /** All of the changes or none. Asking for what already is changes nothing. */
  update(
    input: UpdateChurchModulesRequest,
  ): Promise<UpdateChurchModulesOutcome>;
  /** Cancels a turn-off that waits. It never turns a Module on. */
  cancelTurnOff(
    input: CancelModuleTurnOffRequest,
  ): Promise<CancelModuleTurnOffOutcome>;
  /**
   * Applies the Church's waiting turn-offs and Locks, in one transaction: each
   * one whose latest time has passed, and all of them when no time block is
   * running. A due turn-off with no latest time gets it here, once: the run's
   * time plus the longest wait. A Lock never applies over a turn-off that
   * applies or an automatic one that waits. Does nothing with none waiting.
   */
  applyTurnOffs(input: ApplyModuleTurnOffsInput): Promise<void>;
  /**
   * Asks a Lock on every Module of the Church that is on, the cap counted from
   * `at`. One locked or already waiting is left as it is.
   */
  requestLock(input: RequestLockInput): Promise<void>;
  /**
   * Clears the Lock, the waiting Lock and the automatic turn-off of every
   * Module. A requested turn-off stays; a Module that is off stays off.
   */
  unlock(input: UnlockInput): Promise<UnlockAnswer>;
  /**
   * An automatic turn-off of each Module named that is on, applying from `at`.
   * One with a turn-off already waiting keeps it.
   */
  turnOffAutomatically(input: TurnOffAutomaticallyInput): Promise<void>;
}

/** What Billing may ask of Core's Module switch (ADR-0022). */
export type ModuleLockCommands = Pick<
  IChurchModuleManager,
  'requestLock' | 'unlock' | 'turnOffAutomatically'
>;

export interface DbChurchModuleManagerDependencies {
  authorityManager: IAuthorityManager;
  churchAccessRepository: ChurchAccessRepository;
  churchModuleRepository: ChurchModuleRepository;
  churchRepository: ChurchRepository;
  cycleRepository: CycleRepository;
  platformSettingsRepository: PlatformSettingsRepository;
  runningTimeBlockReader: IRunningTimeBlockReader;
  unitOfWork: UnitOfWork;
  /** Billing's answers, asked under the Church lock. */
  billing: IModuleSwitchBilling;
  /** The Modules a Church turns on or off; the others are always on. */
  switchableModules: readonly string[];
  /** The Modules whose data is counted towards deletion while off. */
  retentionShares: readonly ModuleRetentionShare[];
  config: Pick<AppConfig, 'moduleTurnOff'>;
}
