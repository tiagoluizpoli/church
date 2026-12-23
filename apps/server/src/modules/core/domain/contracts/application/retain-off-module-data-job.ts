import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { ModuleRetentionShare } from './module-retention-share';
import type { IModuleSwitchBilling } from './module-switch-billing';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type {
  ChurchModuleRepository,
  OffModuleRecord,
} from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** A line the job writes, never a person's data. */
export type RetentionLog = (message: string) => void;

export interface RetainOffModuleDataJobDependencies {
  churchModuleRepository: ChurchModuleRepository;
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findModuleRetentionMonths' | 'findModuleRetentionPaused'
  >;
  /** Billing queues the warnings to the Owner and Finance. */
  billing: Pick<IModuleSwitchBilling, 'queueRetentionWarning'>;
  /** Every switchable Module's retention share. */
  shares: readonly ModuleRetentionShare[];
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
  at: Instant;
}
