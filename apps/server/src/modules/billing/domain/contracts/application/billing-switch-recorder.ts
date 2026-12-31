import type { TimedJob } from '@lunalabs/timed-work';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

export interface BillingSwitchRecorderDependencies {
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'saveBillingOff' | 'saveBillingBackOn'
  >;
  /** `billing.open-locks-while-off`; null when billing is on. */
  openLocks: Pick<TimedJob, 'run'> | null;
  errorReporter: ErrorReporter;
}

/** Records whether billing is on as the server starts (#1912). */
export interface IBillingSwitchRecorder {
  /** Before any job, request or delivery. Safe to repeat: a restart moves nothing. */
  recordStart(): Promise<void>;
}
