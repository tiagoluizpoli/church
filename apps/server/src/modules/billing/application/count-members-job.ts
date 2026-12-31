import { addCalendarMonths, calendarDayBounds, now } from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type { BillingNotificationRequestSchemas } from '../domain/billing-notification-kinds';
import type {
  CountMembersJobDependencies,
  ModulePriceAt,
  PriceModulesInput,
  SendRangeNoticesInput,
} from '../domain/contracts/application/count-members-job';
import type { BillingAudienceRepository } from '../domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type {
  ChurchCountState,
  MemberCountRepository,
} from '../domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import {
  firstBilledMonthFrom,
  waitsForEndingNotice,
} from '../domain/services/courtesy/courtesy';
import {
  isMemberCountDue,
  memberCountMonthOf,
} from '../domain/services/pricing/member-count-month';
import { dueRangeNotices } from '../domain/services/pricing/range-notice';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Churches the job reads at a time; a run reads every batch. */
export const MEMBER_COUNT_BATCH_SIZE = 20;

/**
 * Keeps each Church's highest member count of the month, the Member Range's
 * measure, and tells the Owner and Finance when it nears or crosses a Range
 * (spec #1550, section 6). A departure deletes a `member` row and can never
 * raise the highest, so only a new member makes a Church due again. Safe to
 * run twice: a count is a fresh read, the highest only goes up, and each
 * notice is recorded on the count row in the transaction that queues it.
 * Each Church has its own transaction; one that fails is passed over, and the
 * run then fails with the first error.
 */
export class CountMembersJob implements TimedJob {
  readonly name = 'billing.count-members';
  readonly intervalMs: number;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'keepChurch'
  >;
  private readonly memberCountRepository: MemberCountRepository;
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly churchModuleRepository: Pick<
    ChurchModuleRepository,
    'listOn'
  >;
  private readonly billingAudienceRepository: BillingAudienceRepository;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  private readonly unitOfWork: UnitOfWork;
  private readonly approachingRatio: number;

  constructor({
    churchAccessRepository,
    memberCountRepository,
    courtesyRepository,
    churchModuleRepository,
    billingAudienceRepository,
    priceTableRepository,
    notifications,
    unitOfWork,
    policy,
  }: CountMembersJobDependencies) {
    this.churchAccessRepository = churchAccessRepository;
    this.memberCountRepository = memberCountRepository;
    this.courtesyRepository = courtesyRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.billingAudienceRepository = billingAudienceRepository;
    this.priceTableRepository = priceTableRepository;
    this.notifications = notifications;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.memberCountIntervalMs;
    this.approachingRatio = policy.rangeApproachingRatio;
  }

  async run(): Promise<void> {
    // Read before counting: a member who joins during the count makes the Church due again.
    const at = now();
    const repository = this.memberCountRepository;
    const failures: unknown[] = [];
    let after: ChurchCountState | undefined;
    do {
      const batch = await repository.listCountStates({
        limit: MEMBER_COUNT_BATCH_SIZE,
        after: after?.churchId,
      });
      for (const state of batch) {
        if (!isMemberCountDue({ ...state, at })) continue;
        const { churchId, timeZone } = state;
        const month = memberCountMonthOf({ at, timeZone });
        try {
          const count = await repository.countLive({ churchId });
          await this.unitOfWork.run(async (tx) => {
            // The Church before its own row, the order the Church's deletion takes.
            await this.churchAccessRepository.keepChurch({ churchId, tx });
            const saved = await repository.saveCount({
              churchId,
              month,
              count,
              countedAt: at,
              tx,
            });
            await this.sendRangeNotices({ state, month, saved, tx });
          });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /**
   * Only for a Church with a paid Module on; billing jobs never filter, but
   * a Church paying nothing has no Range to be told of.
   */
  private async sendRangeNotices({
    state: { churchId, timeZone },
    month,
    saved,
    tx,
  }: SendRangeNoticesInput): Promise<void> {
    // Until a Courtesy's ending notice went out, nothing is sent or marked (spec #1554, section 6).
    const { periods } = await this.courtesyRepository.findFacts({
      churchId,
      tx,
    });
    // Now, not the run's start: a Courtesy granted since is in force.
    if (waitsForEndingNotice({ periods, at: now(), timeZone })) return;
    const modules = await this.churchModuleRepository.listOn({ churchId, tx });
    if (modules.length === 0) return;
    const repository = this.memberCountRepository;
    const lastMonth = addCalendarMonths({ day: month, months: -1 });
    const lastMonthHighest = await repository.findHighest({
      churchId,
      month: lastMonth,
      tx,
    });
    const memberCount = saved.highestCount;
    const notices = dueRangeNotices({
      highest: memberCount,
      lastMonthHighest,
      sent: saved.rangeNoticesSent,
      approachingRatio: this.approachingRatio,
    });
    if (notices.length === 0) return;
    // The next Bill keeps the prices in effect on its issue date: the first
    // month after this one that gets a Bill, past any free one.
    const issuedOn = firstBilledMonthFrom({
      periods,
      month: addCalendarMonths({ day: month, months: 1 }),
      timeZone,
    });
    // An open-ended Courtesy in force waits for its ending notice above.
    if (issuedOn === null) return;
    const contacts = await this.billingAudienceRepository.listBillingContacts({
      churchId,
      tx,
    });
    const to = contacts.map((userId) => ({ userId, churchId }));
    const billAt = calendarDayBounds({ day: issuedOn, timeZone }).start;
    for (const notice of notices) {
      const { key } = notice;
      const isRecorded = await repository.markRangeNoticeSent({
        churchId,
        month,
        key,
        tx,
      });
      if (!isRecorded) continue;
      if (notice.kind === 'approaching') {
        const { from, upTo, position } = notice.nextRange;
        await this.notifications.enqueue({
          tx,
          kind: 'member_range_approaching',
          to,
          data: {
            memberCount,
            nextRange: { from, upTo },
            modules: await this.priceModules({
              modules,
              memberRange: position,
              at: billAt,
              tx,
            }),
          },
        });
        continue;
      }
      const { memberRange, previousRange } = notice;
      const prices = await this.priceModules({
        modules,
        memberRange: memberRange.position,
        at: billAt,
        tx,
      });
      const previousPrices = await this.priceModules({
        modules,
        memberRange: previousRange.position,
        at: billAt,
        tx,
      });
      await this.notifications.enqueue({
        tx,
        kind: 'member_range_crossed',
        to,
        data: {
          memberCount,
          memberRange: { from: memberRange.from, upTo: memberRange.upTo },
          previousRange: {
            from: previousRange.from,
            upTo: previousRange.upTo,
          },
          modules: prices.map((price, index) => ({
            ...price,
            previousPriceReais: previousPrices[index]?.priceReais ?? null,
          })),
        },
      });
    }
  }

  /** Each Module's price in a Range at an instant, null with none in effect. */
  private async priceModules({
    modules,
    memberRange,
    at,
    tx,
  }: PriceModulesInput): Promise<ModulePriceAt[]> {
    const prices: ModulePriceAt[] = [];
    for (const module of modules) {
      const priceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange,
        at,
        tx,
      });
      prices.push({ module, priceReais });
    }
    return prices;
  }
}
