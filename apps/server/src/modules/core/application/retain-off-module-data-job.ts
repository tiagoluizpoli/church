import { now, today } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IModuleRetentionDeletionShare } from '../domain/contracts/application/module-retention-share';
import type { IModuleSwitchBilling } from '../domain/contracts/application/module-switch-billing';
import type {
  DeleteOneInput,
  ModuleDataDeleted,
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
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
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
 * #1555): it queues the two warnings when they are due, and on the day deletes
 * the Module's data once, through its retention share, by the one rule, asked
 * again under the locks before any write. A run reads every batch, because a
 * warning due today must not wait for later runs; only a due one writes. Each
 * Church has its own transaction; one that fails is passed over, and the run
 * then fails with the first error. Paused, it does nothing and says so once.
 */
export class RetainOffModuleDataJob implements TimedJob {
  readonly name = 'modules.retain-off-data';
  readonly intervalMs: number;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly cycleRepository: Pick<CycleRepository, 'acquireChurchLock'>;
  private readonly platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findModuleRetentionSettings'
  >;
  private readonly billing: Pick<IModuleSwitchBilling, 'queueRetentionWarning'>;
  private readonly shares: readonly IModuleRetentionDeletionShare[];
  private readonly unitOfWork: UnitOfWork;
  private readonly batchSize: number;
  private readonly lockWaitMs: number;
  private readonly logInfo: RetentionLog;
  private readonly logError: RetentionLog;

  constructor({
    churchModuleRepository,
    churchAccessRepository,
    cycleRepository,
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
    this.cycleRepository = cycleRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.billing = billing;
    this.shares = shares;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.intervalMs;
    this.batchSize = policy.batchSize;
    this.lockWaitMs = policy.lockWaitMs;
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
    const share = this.shares.find((one) => one.module === module);
    const hasShare = share !== undefined;
    const picked = decideRetention({
      hasShare,
      record: candidate.record,
      months,
      paused: false,
      timeZone,
      at,
    });
    if (picked.status === 'skipped') return;
    if (share && picked.next.step === 'delete') {
      await this.deleteOne({ candidate, share });
      return;
    }
    if (picked.next.step !== 'queue-warning' && !picked.clock.dropsMarks)
      return;
    await this.unitOfWork.run(async (tx) => {
      // The same bound as the deletion: a held Church never stops the run.
      await this.churchAccessRepository.lockChurch({
        churchId,
        maxWaitMs: this.lockWaitMs,
        tx,
      });
      // Read again under the lock: this instant decides, marks and queues.
      const lockedAt = now();
      const records = await this.churchModuleRepository.list({ churchId, tx });
      const settings = await this.readSettings({ tx, report: false });
      const decision = decideRetention({
        hasShare,
        record: records.find((record) => record.module === module) ?? null,
        months: settings.months,
        paused: settings.paused,
        timeZone,
        at: lockedAt,
      });
      if (decision.status === 'skipped') return;
      const { clock, next } = decision;
      if (next.step === 'paused') return;
      const { offSince } = clock;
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
          at: lockedAt,
          tx,
        });
      if (!isQueued) return;
      await this.billing.queueRetentionWarning({
        churchId,
        module,
        warning,
        offSince,
        deletionOn: next.deletionOn,
        at: lockedAt,
        tx,
      });
      this.logInfo(
        `[ModuleRetention] church ${churchId} ${module}: ${warning} warning queued for ${next.deletionOn}`,
      );
    });
  }

  /**
   * Decision 4: the Church lock, the calendar lock and the share's own locks,
   * in the order every other path takes them, then the rule read once more,
   * all of it, under them. Only a "delete" then deletes, in this one
   * transaction: a failure leaves the Church as it was.
   */
  private async deleteOne({ candidate, share }: DeleteOneInput) {
    const { churchId, module } = candidate;
    const deleted = await this.unitOfWork.run(
      async (tx): Promise<ModuleDataDeleted | null> => {
        // The wait set here holds for every lock this transaction takes.
        await this.churchAccessRepository.lockChurch({
          churchId,
          maxWaitMs: this.lockWaitMs,
          tx,
        });
        await this.cycleRepository.acquireChurchLock({ churchId, tx });
        await share.lock({ churchId, tx });
        // Read again under the locks: it decides, dates the record and goes to the share.
        const at = now();
        const found = await this.churchModuleRepository.findWithTimeZone({
          churchId,
          module,
          tx,
        });
        const settings = await this.readSettings({ tx, report: false });
        const timeZone = found?.timeZone ?? candidate.timeZone;
        const decision = decideRetention({
          hasShare: true,
          record: found?.record ?? null,
          months: settings.months,
          paused: settings.paused,
          timeZone,
          at,
        });
        if (decision.status === 'skipped') return null;
        if (decision.next.step !== 'delete') return null;
        const { offSince, marks } = decision.clock;
        const { firstWarnedAt, lastWarnedAt } = marks;
        // The rule says "delete" only once both warnings counted.
        if (!firstWarnedAt || !lastWarnedAt) return null;
        const rows = await share.delete({ churchId, at, tx });
        const isSaved = await this.churchModuleRepository.saveDataDeleted({
          churchId,
          module,
          offSince,
          at,
          firstWarnedAt,
          lastWarnedAt,
          rows,
          correlationId: crypto.randomUUID(),
          tx,
        });
        // Read off since `offSince` under the Church lock: anything else rolls back.
        if (!isSaved) {
          throw new Error(
            `[ModuleRetention] church ${churchId} ${module}: no longer off since ${offSince}; nothing deleted`,
          );
        }
        return { offSince, timeZone };
      },
    );
    if (!deleted) return;
    const offDay = today({
      instant: deleted.offSince,
      timeZone: deleted.timeZone,
    });
    this.logInfo(
      `[ModuleRetention] deleted ${module} for church ${churchId} off since ${offDay}`,
    );
  }

  /** Read on every run, never cached; set by SQL even while the app is down. */
  private async readSettings({
    tx,
    report,
  }: RetentionSettingsInput): Promise<RetentionSettings> {
    // One statement: two would let a change committed between them combine.
    const stored =
      await this.platformSettingsRepository.findModuleRetentionSettings({ tx });
    const { months, isInvalid } = parseRetentionMonths({
      stored: stored.months,
    });
    const { paused, isUnreadable } = parseRetentionPaused({
      stored: stored.paused,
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
