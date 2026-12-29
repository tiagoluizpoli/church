import { calendarDayBounds, now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { IListPriceReader } from '../domain/contracts/application/list-price-reader';
import type {
  NotifyCourtesyEndingJobDependencies,
  SendCourtesyNoticeInput,
} from '../domain/contracts/application/notify-courtesy-ending-job';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type { BillingProfileRepository } from '../domain/contracts/infrastructure/billing-profile.repository';
import type {
  CourtesyEndingDue,
  CourtesyRepository,
} from '../domain/contracts/infrastructure/courtesy.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import {
  COURTESY_NOTICE_DAYS,
  firstBillAfterCourtesy,
} from '../domain/services/courtesy/courtesy';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many periods the job reads at a time; a run reads every batch. */
export const COURTESY_NOTICE_BATCH_SIZE = 20;

/**
 * Tells the Owner and Finance a Courtesy ends in 30 days, with what the Bills
 * cost from then (spec #1554, section 5). Due once the Church's today is on or
 * after its last day − 30 days; after an outage it goes as soon as the job runs
 * again, and the end never moves. The mark is set in the transaction that
 * queues the notice, and only for the end it tells of, so a second run, or one
 * beside it, queues nothing. Each period has its own transaction; one that
 * fails is passed over, and the run then fails with the first error.
 */
export class NotifyCourtesyEndingJob implements TimedJob {
  readonly name = 'billing.notify-courtesy-ending';
  readonly intervalMs: number;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'keepChurch'
  >;
  private readonly courtesyRepository: Pick<
    CourtesyRepository,
    'listEndingsDue' | 'markNoticeSent'
  >;
  private readonly churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  private readonly listPriceReader: IListPriceReader;
  private readonly priceTableRepository: Pick<
    PriceTableRepository,
    'findPriceInEffect'
  >;
  private readonly billingProfileRepository: Pick<
    BillingProfileRepository,
    'find'
  >;
  private readonly billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;

  constructor({
    churchAccessRepository,
    courtesyRepository,
    churchModuleRepository,
    listPriceReader,
    priceTableRepository,
    billingProfileRepository,
    billingAudienceRepository,
    notifications,
    unitOfWork,
    policy,
  }: NotifyCourtesyEndingJobDependencies) {
    this.churchAccessRepository = churchAccessRepository;
    this.courtesyRepository = courtesyRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.listPriceReader = listPriceReader;
    this.priceTableRepository = priceTableRepository;
    this.billingProfileRepository = billingProfileRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.courtesyNoticeIntervalMs;
  }

  async run(): Promise<void> {
    const at = now();
    const failures: unknown[] = [];
    let after: CourtesyEndingDue | undefined;
    do {
      const batch = await this.courtesyRepository.listEndingsDue({
        at,
        noticeDays: COURTESY_NOTICE_DAYS,
        limit: COURTESY_NOTICE_BATCH_SIZE,
        after: after?.id,
      });
      for (const due of batch) {
        try {
          await this.sendNotice({ due });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /** Marks it and queues it together: neither without the other. */
  private sendNotice({
    due: { id, churchId, timeZone, until },
  }: SendCourtesyNoticeInput) {
    return this.unitOfWork.run(async (tx) => {
      // The Church before its own row, the order the Church's deletion takes.
      await this.churchAccessRepository.keepChurch({ churchId, tx });
      const at = now();
      const isMarked = await this.courtesyRepository.markNoticeSent({
        id,
        until,
        at,
        tx,
      });
      if (!isMarked) return;
      const firstBillOn = firstBillAfterCourtesy({ day: until });
      // A turn-off waiting applies by the 1st, before the first Bill; a Lock
      // alone turns nothing off before it.
      const on = (await this.churchModuleRepository.list({ churchId, tx }))
        .filter(({ isOn, turningOff }) => isOn && turningOff === null)
        .map(({ module }) => module);
      const modules = [];
      if (on.length > 0) {
        const { memberCount } = await this.listPriceReader.findListPrices({
          churchId,
          modules: [],
          at,
          tx,
        });
        const memberRange = memberRangeOf({ count: memberCount }).position;
        const billAt = calendarDayBounds({ day: firstBillOn, timeZone }).start;
        for (const module of on) {
          const priceReais = await this.priceTableRepository.findPriceInEffect({
            module,
            memberRange,
            at: billAt,
            tx,
          });
          modules.push({ module, priceReais });
        }
      }
      const profile = await this.billingProfileRepository.find({
        churchId,
        tx,
      });
      const to = await this.billingAudienceRepository.listBillingContacts({
        churchId,
        tx,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'courtesy_ending',
        to: to.map((userId) => ({ userId, churchId })),
        data: {
          until,
          firstBillOn,
          modules,
          hasBillingProfile: profile !== null,
        },
      });
    });
  }
}
