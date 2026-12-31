import { NotFoundError } from '@lunalabs/building-blocks';
import { compareCalendarDays, now, today } from '@lunalabs/time';
import { AvailabilityCheckId } from '../domain/branded-ids/availability-check-id';
import { SwapRequestId } from '../domain/branded-ids/swap-request-id';
import type {
  InboxNoticesInput,
  ISchedulingNotificationFacts,
  ReaderInboxNoticesInput,
  ResolveAvailabilityInput,
  ResolveCycleReadyToPrepareInput,
  ScheduleRowKey,
  SchedulingNotificationFactsDependencies,
} from '../domain/contracts/application/scheduling-notification-facts';
import type { AvailabilityCheckRepository } from '../domain/contracts/infrastructure/availability-check.repository';
import type {
  MinistryParticipationRepository,
  SchedulePair,
} from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { MinistrySchedulingSettingsRepository } from '../domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import { deriveScheduleStage } from '../domain/entities/ministry-participation';
import {
  type AvailabilityDeliveryFacts,
  availabilityNotificationDataSchema,
  type CycleReadyToPrepareDeliveryFacts,
  cycleReadyToPrepareNotificationDataSchema,
  swapRequestNotificationDataSchema,
} from '../domain/scheduling-notification-kinds';
import {
  noticeScope,
  wordedForHiddenChoice,
} from '../domain/services/notifications/hidden-notice';
import { isShiftAnswerable } from '../domain/services/scheduling/availability-check-days';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { PlanningEventRepository } from '@/modules/core/domain/contracts/infrastructure/planning-event.repository';
import type { Notification } from '@/modules/core/domain/entities/notification';
import type { ResolvedDeliveryFacts } from '@/modules/core/domain/notification-kinds';
import { webLink } from '@/modules/core/domain/services/notifications/web-link';

/**
 * The display facts of the retained scheduling kinds, read at delivery from
 * the identifiers enqueued with the change. `null` when the scheduling object
 * no longer exists: the history cannot be rendered, so the row fails
 * terminally rather than retrying.
 */
export class SchedulingNotificationFacts
  implements ISchedulingNotificationFacts
{
  private readonly authorityManager: SchedulingNotificationFactsDependencies['authorityManager'];
  private readonly churchRepository: ChurchRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly eventRepository: PlanningEventRepository;
  private readonly availabilityCheckRepository: AvailabilityCheckRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly swapRequestRepository: SwapRequestRepository;
  private readonly ministrySchedulingSettingsRepository: MinistrySchedulingSettingsRepository;
  private readonly webBaseUrl: string;

  constructor({
    authorityManager,
    churchRepository,
    ministryRepository,
    cycleRepository,
    eventRepository,
    availabilityCheckRepository,
    participationRepository,
    swapRequestRepository,
    ministrySchedulingSettingsRepository,
    webBaseUrl,
  }: SchedulingNotificationFactsDependencies) {
    this.authorityManager = authorityManager;
    this.churchRepository = churchRepository;
    this.ministryRepository = ministryRepository;
    this.cycleRepository = cycleRepository;
    this.eventRepository = eventRepository;
    this.availabilityCheckRepository = availabilityCheckRepository;
    this.participationRepository = participationRepository;
    this.swapRequestRepository = swapRequestRepository;
    this.ministrySchedulingSettingsRepository =
      ministrySchedulingSettingsRepository;
    this.webBaseUrl = webBaseUrl;
  }

  /**
   * N3/N4's facts for one recipient: their own relevant Shift count and the
   * ask record's current Deadline. A recipient no longer in the Ministry has
   * no count, and the words fall back to the Cycle span.
   */
  async availability({
    churchId,
    userId,
    data,
  }: ResolveAvailabilityInput): Promise<ResolvedDeliveryFacts<AvailabilityDeliveryFacts> | null> {
    try {
      const schedule = {
        churchId,
        ministryId: MinistryId.from(data.ministryId),
        cycleId: CycleId.from(data.cycleId),
      };
      const [church, ministry, cycle, memberships, shiftTotals, answerBy] =
        await Promise.all([
          this.churchRepository.getById({ id: churchId }),
          this.ministryRepository.getById({
            churchId,
            id: schedule.ministryId,
          }),
          this.cycleRepository.getById({
            churchId,
            cycleId: schedule.cycleId,
          }),
          this.availabilityCheckRepository.listActiveMemberships(schedule),
          this.availabilityCheckRepository.listRelevantShiftTotals(schedule),
          this.availabilityCheckRepository.findAnswerBy(schedule),
        ]);
      const membership = memberships.find((row) => row.userId === userId);
      const shiftTotal = shiftTotals.find(
        (row) => row.ministryMembershipId === membership?.ministryMembershipId,
      );
      const churchToday = today({ instant: now(), timeZone: church.timezone });
      const deadline = answerBy && {
        answerBy,
        deadlinePassed:
          compareCalendarDays({ left: answerBy, right: churchToday }) < 0,
      };
      return {
        checkId: data.checkId,
        cycleId: cycle.id,
        ministryId: ministry.id,
        ministryName: ministry.name,
        churchName: church.name,
        cycleName: cycle.name,
        cycleStartDate: cycle.startDate,
        cycleEndDate: cycle.endDate,
        actionUrl: webLink({
          baseUrl: this.webBaseUrl,
          path: `/app/availability/${data.checkId}`,
          churchId,
        }),
        shiftCount: shiftTotal?.shiftCount,
        ...deadline,
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /**
   * Every reader of stored notices comes through the inbox page, so a hidden
   * Event's title is dropped there, from the choice as it stands now.
   */
  async wordedForHiddenChoice({
    churchId,
    notices,
  }: InboxNoticesInput): Promise<Notification[]> {
    const scopes = notices.flatMap((notification) => {
      const scope = noticeScope({ notification });
      return scope ? [scope] : [];
    });
    if (scopes.length === 0) return notices;
    const hidden = await this.eventRepository.listHiddenScopes({
      churchId,
      eventIds: scopes.map(({ eventId }) => eventId),
      eventTimeBlockIds: scopes.flatMap(({ eventTimeBlockId }) =>
        eventTimeBlockId ? [eventTimeBlockId] : [],
      ),
    });
    return notices.map((notification) =>
      wordedForHiddenChoice({ notification, hidden }),
    );
  }

  async availabilityUnanswered({
    churchId,
    userId,
    notices,
  }: ReaderInboxNoticesInput): Promise<boolean[]> {
    const access = await this.authorityManager.resolveAccess({
      churchId,
      userId,
    });
    // The checks are the reader's own, so holding it at all is enough.
    const mayAnswer = access.conditionsFor({
      permission: 'scheduling:own-availability.change',
    });
    if (mayAnswer.length === 0) return notices.map(() => false);
    const asked = notices.map(({ payload }) =>
      AvailabilityCheckId.from(
        availabilityNotificationDataSchema.parse(payload.data).checkId,
      ),
    );
    const checkIds = await this.availabilityCheckRepository.listUnansweredIds({
      churchId,
      checkIds: asked,
    });
    const shifts =
      await this.availabilityCheckRepository.listCheckShiftsByChecks({
        churchId,
        checkIds,
        shifts: 'held-roles',
      });
    const at = now();
    const unanswered = new Set(
      shifts
        .filter((shift) =>
          isShiftAnswerable({ readOnly: false, shift, now: at }),
        )
        .map((shift) => shift.availabilityCheckId),
    );
    return asked.map((id) => unanswered.has(id));
  }

  async cycleUnprepared({
    churchId,
    userId,
    notices,
  }: ReaderInboxNoticesInput): Promise<boolean[]> {
    const schedules = notices.map(({ payload }) => {
      const { cycleId, ministries } =
        cycleReadyToPrepareNotificationDataSchema.parse(payload.data);
      return ministries.map(({ id }) => ({
        ministryId: MinistryId.from(id),
        cycleId: CycleId.from(cycleId),
      }));
    });
    const named = schedules.flat();
    const asked = {
      churchId,
      ministryIds: named.map(({ ministryId }) => ministryId),
      cycleIds: named.map(({ cycleId }) => cycleId),
    };
    const [access, serving, cycles, servingStates, untouched] =
      await Promise.all([
        this.authorityManager.resolveAccess({ churchId, userId }),
        this.ministrySchedulingSettingsRepository.listServing(asked),
        this.cycleRepository.listByIds(asked),
        this.participationRepository.listScheduleServingStates(asked),
        this.participationRepository.listUntouchedSchedules(asked),
      ]);
    const current = new Set<string>(
      cycles.filter(({ state }) => state !== 'past').map(({ id }) => id),
    );
    const mayPrepare = ({ ministryId }: SchedulePair) =>
      access.can({
        permission: 'scheduling:schedules.change',
        record: { churchId, ministryId },
      });
    // A Ministry with no block yet reads as not serving; until its leader says
    // so, by saving, it is still to prepare. One that stopped serving finishes
    // the blocks it has and starts no others.
    return schedules.map((ofNotice) =>
      ofNotice.some((schedule) => {
        const isOfSchedule = (row: ScheduleRowKey) =>
          row.ministryId === schedule.ministryId &&
          row.cycleId === schedule.cycleId;
        const stage = deriveScheduleStage({
          servingStates: servingStates
            .filter(isOfSchedule)
            .map(({ state }) => state),
        });
        return (
          current.has(schedule.cycleId) &&
          mayPrepare(schedule) &&
          (stage === 'to_prepare' ||
            (serving.includes(schedule.ministryId) &&
              untouched.some(isOfSchedule)))
        );
      }),
    );
  }

  async swapRequestOpen({
    churchId,
    userId,
    notices,
  }: ReaderInboxNoticesInput): Promise<boolean[]> {
    const asked = notices.map(({ payload }) => {
      const { swapRequestId, ministryId } =
        swapRequestNotificationDataSchema.parse(payload.data);
      return {
        swapRequestId: SwapRequestId.from(swapRequestId),
        ministryId: MinistryId.from(ministryId),
      };
    });
    const [access, open] = await Promise.all([
      this.authorityManager.resolveAccess({ churchId, userId }),
      this.swapRequestRepository.listAnswerableIds({
        churchId,
        swapRequestIds: asked.map(({ swapRequestId }) => swapRequestId),
      }),
    ]);
    return asked.map(
      ({ swapRequestId, ministryId }) =>
        open.includes(swapRequestId) &&
        access.can({
          permission: 'scheduling:swap-requests.change',
          record: { churchId, ministryId },
        }),
    );
  }

  /**
   * N2's facts: the Cycle, its live Event count and the captured Ministries
   * that still exist. One Ministry links to its Schedule; several link to the
   * Cycle-preserving picker restricted to them.
   */
  async cycleReadyToPrepare({
    churchId,
    data,
  }: ResolveCycleReadyToPrepareInput): Promise<ResolvedDeliveryFacts<CycleReadyToPrepareDeliveryFacts> | null> {
    try {
      const cycleId = CycleId.from(data.cycleId);
      const [church, cycle, ministries, events] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.cycleRepository.getById({ churchId, cycleId }),
        this.ministryRepository.listByChurch({
          churchId,
          ids: data.ministryIds.map((id) => MinistryId.from(id)),
        }),
        this.eventRepository.listCycleEvents({ churchId, cycleId }),
      ]);
      const [onlyMinistry, ...otherMinistries] = ministries;
      if (!onlyMinistry) return null;
      const ministryIds = ministries.map((ministry) => ministry.id).join(',');
      const path =
        otherMinistries.length === 0
          ? `/app/schedules/${onlyMinistry.id}/${cycle.id}`
          : `/app/schedules?cycleId=${cycle.id}&ministryIds=${ministryIds}`;
      return {
        cycleId: cycle.id,
        cycleName: cycle.name,
        cycleStartDate: cycle.startDate,
        cycleEndDate: cycle.endDate,
        eventCount: events.filter(
          (eventGroup) => eventGroup.event.status !== 'cancelled',
        ).length,
        ministries: ministries.map((ministry) => ({
          id: ministry.id,
          name: ministry.name,
        })),
        churchName: church.name,
        churchTimezone: church.timezone,
        actionUrl: webLink({ baseUrl: this.webBaseUrl, path, churchId }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }
}
