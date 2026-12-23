import { now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { ModuleRetentionShare } from '../domain/contracts/application/module-retention-share';
import type { IModuleSwitchBilling } from '../domain/contracts/application/module-switch-billing';
import type {
  RetainOffModuleDataJobDependencies,
  RetainOneInput,
  RetentionLog,
  RetentionSettings,
  RetentionSettingsInput,
} from '../domain/contracts/application/retain-off-module-data-job';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  ChurchModuleRepository,
  OffModuleRecord,
} from '../domain/contracts/infrastructure/church-module.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import { decideRetention } from '../domain/services/retention/retention-rule';
import {
  MAX_RETENTION_MONTHS,
  MIN_RETENTION_MONTHS,
  parseRetentionMonths,
  parseRetentionPaused,
} from '../domain/services/retention/retention-settings';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * Counts each off Module's time off towards the deletion of its data (spec
 * #1555): it queues the two warnings when they are due, by the one rule, asked
 * again under the Church lock before any write. It deletes nothing: ticket 3
 * adds that step. A run reads every batch, because a warning due today must not
 * wait for later runs; only a due one writes. Each Church has its own
 * transaction; one that fails is passed over, and the run then fails with the
 * first error. Paused, it does nothing and says so once.
 */
export class RetainOffModuleDataJob implements TimedJob {
  readonly name = 'modules.retain-off-data';
  readonly intervalMs: number;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findModuleRetentionMonths' | 'findModuleRetentionPaused'
  >;
  private readonly billing: Pick<IModuleSwitchBilling, 'queueRetentionWarning'>;
  private readonly shares: readonly ModuleRetentionShare[];
  private readonly unitOfWork: UnitOfWork;
  private readonly batchSize: number;
  private readonly logInfo: RetentionLog;
  private readonly logError: RetentionLog;

  constructor({
    churchModuleRepository,
    churchAccessRepository,
    platformSettingsRepository,
    billing,
    shares,
    unitOfWork,
    policy,
    logInfo,
    logError,
  }: RetainOffModuleDataJobDependencies) {
    this.churchModuleRepository = churchModuleRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.billing = billing;
    this.shares = shares;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.intervalMs;
    this.batchSize = policy.batchSize;
    this.logInfo = logInfo;
    this.logError = logError;
  }

  async run(): Promise<void> {
    const at = now();
    const { months, paused } = await this.readSettings({ report: true });
    if (paused) {
      this.logInfo(
        '[ModuleRetention] paused by module_retention_paused: no warning sent, nothing deleted',
      );
      return;
    }
    const failures: unknown[] = [];
    let after: OffModuleRecord | undefined;
    do {
      const batch = await this.churchModuleRepository.listOff({
        limit: this.batchSize,
        after,
      });
      for (const candidate of batch) {
        try {
          await this.retainOne({ candidate, months, at });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /** Decides outside the lock to pick, then again under it before writing. */
  private async retainOne({ candidate, months, at }: RetainOneInput) {
    const { churchId, module, timeZone } = candidate;
    const hasShare = this.shares.some((share) => share.module === module);
    const picked = decideRetention({
      hasShare,
      record: candidate.record,
      months,
      paused: false,
      timeZone,
      at,
    });
    if (picked.status === 'skipped') return;
    if (picked.next.step !== 'queue-warning' && !picked.clock.dropsMarks)
      return;
    await this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const records = await this.churchModuleRepository.list({ churchId, tx });
      const settings = await this.readSettings({ tx, report: false });
      const decision = decideRetention({
        hasShare,
        record: records.find((record) => record.module === module) ?? null,
        months: settings.months,
        paused: settings.paused,
        timeZone,
        at,
      });
      if (decision.status === 'skipped') return;
      const { clock, next } = decision;
      if (next.step === 'paused') return;
      const offSince = clock.offSince;
      if (clock.dropsMarks) {
        await this.churchModuleRepository.saveRetentionWarningsDropped({
          churchId,
          module,
          offSince,
          tx,
        });
        this.logInfo(
          `[ModuleRetention] church ${churchId} ${module}: a longer period moved the day to ${clock.deletionOn}; its warnings start again`,
        );
      }
      if (next.step !== 'queue-warning') return;
      const { warning } = next;
      const isQueued =
        await this.churchModuleRepository.saveRetentionWarningQueued({
          churchId,
          module,
          offSince,
          warning,
          deletionOn: clock.deletionOn,
          at,
          tx,
        });
      if (!isQueued) return;
      await this.billing.queueRetentionWarning({
        churchId,
        module,
        warning,
        offSince,
        deletionOn: next.deletionOn,
        at,
        tx,
      });
      this.logInfo(
        `[ModuleRetention] church ${churchId} ${module}: ${warning} warning queued for ${next.deletionOn}`,
      );
    });
  }

  /** Read on every run, never cached; set by SQL even while the app is down. */
  private async readSettings({
    tx,
    report,
  }: RetentionSettingsInput): Promise<RetentionSettings> {
    const repository = this.platformSettingsRepository;
    const storedMonths = await repository.findModuleRetentionMonths({ tx });
    const storedPause = await repository.findModuleRetentionPaused({ tx });
    const { months, isInvalid } = parseRetentionMonths({
      stored: storedMonths,
    });
    const { paused, isUnreadable } = parseRetentionPaused({
      stored: storedPause,
    });
    // Never the value: it is free-form operator input.
    if (report && isInvalid) {
      this.logError(
        `[ModuleRetention] module_retention_months is not a whole number of months from ${MIN_RETENTION_MONTHS} to ${MAX_RETENTION_MONTHS}; using ${months}`,
      );
    }
    if (report && isUnreadable) {
      this.logError(
        '[ModuleRetention] module_retention_paused is neither true nor false; paused',
      );
    }
    return { months, paused };
  }
}
