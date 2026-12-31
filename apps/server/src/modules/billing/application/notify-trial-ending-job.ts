import {
  addCalendarDays,
  addMilliseconds,
  calendarDayBounds,
  now,
  today,
} from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IListPriceReader } from '../domain/contracts/application/list-price-reader';
import type {
  NotifyTrialEndingJobDependencies,
  SendTermsNoticeInput,
  SendTermsNoticesInput,
  SendTrialNoticeInput,
} from '../domain/contracts/application/notify-trial-ending-job';
import type {
  AnnouncedChurch,
  BillingAudienceRepository,
} from '../domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type {
  ModuleTrialRepository,
  TrialNoticeState,
} from '../domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '../domain/contracts/infrastructure/terms.repository';
import { firstBillOnOf } from '../domain/services/bill/next-bill';
import { getsBill } from '../domain/services/courtesy/courtesy';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import { dueTrialNotice } from '../domain/services/trial/trial-notice';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Trials, or Churches, the job reads at a time; a run reads every batch. */
export const TRIAL_NOTICE_BATCH_SIZE = 20;

/** Two days back covers a version's effective day in every time zone. */
const TERMS_LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Tells the Owner and Finance a Trial ends in 7 days, then in 1 day, with the
 * price the Module becomes (spec #1550, section 8). Only while the Module is
 * on; whichever its state, Timed work runs it. Each notice is recorded on the
 * Trial in the transaction that queues it, so a second run, or one running
 * beside it, queues nothing. A run reads every batch, because it reads only
 * Trials ending within the longest notice and a notice due today must not
 * wait for later runs. Each Trial has its own transaction; one that fails is
 * passed over, and the run then fails with the first error.
 *
 * On a Terms version's effective day, in the Church's time zone, it also
 * tells the Owner of each Church that hasn't accepted it (spec #1550, section 8), once, recorded in the same way.
 */
export class NotifyTrialEndingJob implements TimedJob {
  readonly name = 'billing.notify-trial-ending';
  readonly intervalMs: number;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'keepChurch'
  >;
  private readonly moduleTrialRepository: ModuleTrialRepository;
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly billingAudienceRepository: BillingAudienceRepository;
  private readonly listPriceReader: IListPriceReader;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly termsRepository: TermsRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly noticeDays: readonly number[];

  constructor({
    churchAccessRepository,
    moduleTrialRepository,
    courtesyRepository,
    billingAudienceRepository,
    termsRepository,
    listPriceReader,
    priceTableRepository,
    notifications,
    unitOfWork,
    policy,
  }: NotifyTrialEndingJobDependencies) {
    this.churchAccessRepository = churchAccessRepository;
    this.moduleTrialRepository = moduleTrialRepository;
    this.courtesyRepository = courtesyRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.termsRepository = termsRepository;
    this.listPriceReader = listPriceReader;
    this.priceTableRepository = priceTableRepository;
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
    await this.sendTermsNotices({ at, failures });
    if (failures.length > 0) throw failures[0];
  }

  /** Each Church on its effective day, for the version in effect only. */
  private async sendTermsNotices({
    at,
    failures,
  }: SendTermsNoticesInput): Promise<void> {
    const repository = this.termsRepository;
    const versions = await repository.listTakingEffect({
      from: addMilliseconds({ instant: at, milliseconds: -TERMS_LOOKBACK_MS }),
      to: at,
    });
    if (versions.length === 0) return;
    const inEffect = await repository.findVersionInEffect({ at });
    const terms = versions.find(({ version }) => version === inEffect);
    if (!terms) return;
    const isEffectiveDay = (timeZone: string) =>
      today({ instant: at, timeZone }) ===
      today({ instant: terms.effectiveFrom, timeZone });
    let after: AnnouncedChurch | undefined;
    do {
      const batch = await this.billingAudienceRepository.listChurches({
        limit: TRIAL_NOTICE_BATCH_SIZE,
        after: after?.churchId,
      });
      for (const church of batch) {
        if (!isEffectiveDay(church.timeZone)) continue;
        try {
          await this.sendTermsNotice({ church, terms, at });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
  }

  /** Records the notice and queues it together, unless the Terms were accepted. */
  private sendTermsNotice({
    church: { churchId, timeZone },
    terms: { version, effectiveFrom },
    at,
  }: SendTermsNoticeInput) {
    const repository = this.termsRepository;
    return this.unitOfWork.run(async (tx) => {
      if (await repository.isAccepted({ churchId, version, tx })) return;
      const isRecorded = await repository.markNoticeSent({
        churchId,
        version,
        at,
        tx,
      });
      if (!isRecorded) return;
      const owners = await this.billingAudienceRepository.listOwners({
        churchId,
        tx,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'terms_version',
        to: owners.map((userId) => ({ userId, churchId })),
        data: {
          version,
          effectiveFrom,
          churchTimezone: timeZone,
          moment: 'effective',
        },
      });
    });
  }

  /**
   * Records the notice and queues it together: neither without the other. The
   * price is the one in effect when the first Bill that charges the Module is
   * issued, at this month's Range, as the next Bill prices its lines.
   */
  private sendNotice({ trial, daysBefore }: SendTrialNoticeInput) {
    const { churchId, module, lastDay, chargeableFrom, timeZone } = trial;
    const firstBillOn = firstBillOnOf({ chargeableFrom });
    return this.unitOfWork.run(async (tx) => {
      // The Church before its own row, the order the Church's deletion takes.
      await this.churchAccessRepository.keepChurch({ churchId, tx });
      // No notice, and no mark, while its first Bill's month gets no Bill
      // (spec #1554, section 6). Read here: the batch may predate a Courtesy.
      const { periods } = await this.courtesyRepository.findFacts({
        churchId,
        tx,
      });
      if (!getsBill({ periods, month: firstBillOn, timeZone })) return;
      const isRecorded = await this.moduleTrialRepository.markNoticeSent({
        churchId,
        module,
        daysBefore,
        tx,
      });
      if (!isRecorded) return;
      const { memberCount } = await this.listPriceReader.findListPrices({
        churchId,
        modules: [],
        at: now(),
        tx,
      });
      const priceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange: memberRangeOf({ count: memberCount }).position,
        at: calendarDayBounds({ day: firstBillOn, timeZone }).start,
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
          priceReais,
        },
      });
    });
  }
}
