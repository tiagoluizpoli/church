import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { ChurchModule, ModuleTurnOff } from '../../entities/church-module';
import type { ModulesChangeRefusalReason } from '../../services/modules/modules-change-clearance.types';
import type { IAuthorityManager } from './authority-manager';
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
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface GetChurchModulesInput {
  churchId: ChurchId;
  /** Who reads: the Terms say whether they may accept them. */
  actorId: UserId;
}

/** One Module as its Church's Admins read it. */
export interface ChurchModuleView
  extends Pick<ChurchModule, 'module' | 'isOn'>,
    Pick<ModuleTrialView, 'trial' | 'chargeableFrom'> {
  turningOff: Pick<
    ModuleTurnOff,
    'requestedAt' | 'appliesNotBefore' | 'latestAt'
  > | null;
  listPriceReais: ModuleListPrice['priceReais'];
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
  /** Billing refused to turn `module` on: nothing changed. */
  | { kind: 'refused'; module: string; reason: TurnOnRefusalReason }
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
  extends Pick<UpdateChurchModulesRequest, 'logError'> {
  tx: TransactionContext;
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
   * Applies the Church's waiting turn-offs, in one transaction: each one whose
   * latest time has passed, and all of them when no time block is running. Does
   * nothing with none waiting.
   */
  applyTurnOffs(input: ApplyModuleTurnOffsInput): Promise<void>;
}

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
  config: Pick<AppConfig, 'moduleTurnOff'>;
}
