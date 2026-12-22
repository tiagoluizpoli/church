import { addCalendarDays, now, today } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  NotifyTrialEndingJobDependencies,
  SendTrialNoticeInput,
} from '../domain/contracts/application/notify-trial-ending-job';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type {
  ModuleTrialRepository,
  TrialNoticeState,
} from '../domain/contracts/infrastructure/module-trial.repository';
import { dueTrialNotice } from '../domain/services/trial/trial-notice';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Trials the job reads at a time; a run reads every batch. */
export const TRIAL_NOTICE_BATCH_SIZE = 20;

/**
 * Tells the Owner and Finance a Trial ends in 7 days, then in 1 day, with the
 * price the Module becomes (spec #1550, section 8). Only while the Module is
 * on; whichever its state, Timed work runs it. Each notice is recorded on the
 * Trial in the transaction that queues it, so a second run, or one running
 * beside it, queues nothing. A run reads every batch, because it reads only
 * Trials ending within the longest notice and a notice due today must not
 * wait for later runs. Each Trial has its own transaction; one that fails is
 * passed over, and the run then fails with the first error.
 */
export class NotifyTrialEndingJob implements TimedJob {
  readonly name = 'billing.notify-trial-ending';
  readonly intervalMs: number;
  private readonly moduleTrialRepository: ModuleTrialRepository;
  private readonly billingAudienceRepository: BillingAudienceRepository;
  private readonly listPrices: Pick<IModuleSwitchBilling, 'findListPrices'>;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;
  private readonly noticeDays: readonly number[];

  constructor({
    moduleTrialRepository,
    billingAudienceRepository,
    listPrices,
    notifications,
    unitOfWork,
    policy,
  }: NotifyTrialEndingJobDependencies) {
    this.moduleTrialRepository = moduleTrialRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.listPrices = listPrices;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.noticeDays = policy.trialNoticeDays;
    this.intervalMs = policy.trialNoticeIntervalMs;
  }

  async run(): Promise<void> {
    const at = now();
    const noticeDays = this.noticeDays;
    // A day either side of UTC's covers every time zone; each Trial is then
    // read in its Church's own days.
    const utcToday = today({ instant: at, timeZone: 'UTC' });
    const lastDayFrom = addCalendarDays({ day: utcToday, days: -1 });
    const longest = Math.max(0, ...noticeDays);
    const lastDayTo = addCalendarDays({ day: utcToday, days: longest + 1 });
    const failures: unknown[] = [];
    let after: TrialNoticeState | undefined;
    do {
      const batch = await this.moduleTrialRepository.listNoticeStates({
        lastDayFrom,
        lastDayTo,
        limit: TRIAL_NOTICE_BATCH_SIZE,
        after,
      });
      for (const trial of batch) {
        const daysBefore = dueTrialNotice({
          lastDay: trial.lastDay,
          today: today({ instant: at, timeZone: trial.timeZone }),
          noticeDays,
          sent: trial.noticeDaysSent,
        });
        if (daysBefore === null) continue;
        try {
          await this.sendNotice({ trial, daysBefore });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /** Records the notice and queues it together: neither without the other. */
  private sendNotice({ trial, daysBefore }: SendTrialNoticeInput) {
    const { churchId, module, lastDay } = trial;
    return this.unitOfWork.run(async (tx) => {
      const isRecorded = await this.moduleTrialRepository.markNoticeSent({
        churchId,
        module,
        daysBefore,
        tx,
      });
      if (!isRecorded) return;
      const {
        modules: [price],
      } = await this.listPrices.findListPrices({
        churchId,
        modules: [module],
        at: now(),
        tx,
      });
      const to = await this.billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'trial_ending',
        to: to.map((userId) => ({ userId, churchId })),
        data: {
          module,
          lastDay,
          daysBefore,
          priceReais: price?.priceReais ?? null,
        },
      });
    });
  }
}
