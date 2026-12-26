import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { IModuleRetentionDeletionShare } from './module-retention-share';
import type { IModuleSwitchBilling } from './module-switch-billing';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type {
  ChurchModuleRepository,
  OffModuleRecord,
} from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** A line the job writes, never a person's data. */
export type RetentionLog = (message: string) => void;

export interface RetainOffModuleDataJobDependencies {
  churchModuleRepository: ChurchModuleRepository;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  /** Holds the calendar lock, as Cycle, Event and Scheduling writers take it. */
  cycleRepository: Pick<CycleRepository, 'acquireChurchLock'>;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findModuleRetentionSettings'
  >;
  /** Billing queues the warnings to the Owner and Finance. */
  billing: Pick<IModuleSwitchBilling, 'queueRetentionWarning'>;
  /** Every switchable Module's retention share, with its deletion. */
  shares: readonly IModuleRetentionDeletionShare[];
  unitOfWork: UnitOfWork;
  policy: AppConfig['moduleRetention'];
  logInfo: RetentionLog;
  logError: RetentionLog;
}

export interface RetentionSettingsInput {
  tx?: TransactionContext;
  /** Only the run's first read reports a setting it can't use. */
  report: boolean;
}

/** The settings one run reads, already checked. */
export interface RetentionSettings {
  months: number;
  paused: boolean;
}

export interface RetainOneInput {
  candidate: OffModuleRecord;
  months: number;
  /** The run's instant, only to pick: the decision reads the clock again. */
  at: Instant;
}

export interface DeleteOneInput {
  candidate: OffModuleRecord;
  share: IModuleRetentionDeletionShare;
}

/** What the deletion's log line names, once its transaction committed. */
export interface ModuleDataDeleted {
  offSince: Instant;
  timeZone: string;
}
