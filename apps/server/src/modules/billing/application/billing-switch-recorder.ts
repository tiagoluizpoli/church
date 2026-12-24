import { now } from '@lunalabs/time';
import type {
  BillingSwitchRecorderDependencies,
  IBillingSwitchRecorder,
} from '../domain/contracts/application/billing-switch-recorder';

/**
 * Keeps `BILLING_PROVIDER`'s changes (#1912), which the environment alone
 * can't tell: that billing is off, or the moment it came back on. Off opens
 * every Lock at once; a failure there is reported and left to the job, while a
 * record that can't be written stops the start.
 */
export class BillingSwitchRecorder implements IBillingSwitchRecorder {
  private readonly platformSettingsRepository: BillingSwitchRecorderDependencies['platformSettingsRepository'];
  private readonly openLocks: BillingSwitchRecorderDependencies['openLocks'];
  private readonly errorReporter: BillingSwitchRecorderDependencies['errorReporter'];

  constructor({
    platformSettingsRepository,
    openLocks,
    errorReporter,
  }: BillingSwitchRecorderDependencies) {
    this.platformSettingsRepository = platformSettingsRepository;
    this.openLocks = openLocks;
    this.errorReporter = errorReporter;
  }

  async recordStart(): Promise<void> {
    if (!this.openLocks) {
      await this.platformSettingsRepository.saveBillingBackOn({ at: now() });
      return;
    }
    await this.platformSettingsRepository.saveBillingOff();
    try {
      await this.openLocks.run();
    } catch (error) {
      this.errorReporter.report({ error });
    }
  }
}
