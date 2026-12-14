import { NotFoundError } from '@lunalabs/building-blocks';
import {
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  now as nowInstant,
  parseCalendarDay,
  toDate,
  today,
} from '@lunalabs/time';
import { CycleId, type MinistryId, type ShiftId } from '../domain/branded-ids';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IInboxPageRewording } from '../domain/contracts/application/notification-kind-registry';
import type {
  AnswerAvailabilityCheckInput,
  AssignmentDetail,
  CheckStateInput,
  CountAvailabilityChecksInput,
  DashboardAssignmentItem,
  DashboardMonthShift,
  DashboardUpcomingAssignment,
  DbVolunteerManagerDependencies,
  FilterMinistryScheduleInput,
  FindCoveredSpotInput,
  GetAssignmentDetailInput,
  GetAvailabilityCheckInput,
  GetDashboardInput,
  GetMinistryScheduleInput,
  GetOwnedCheckContextInput,
  GetPublishedScheduleInput,
  HasStartedInput,
  InCancelledScopeInput,
  IVolunteerManager,
  ListAvailabilityChecksInput,
  MinistrySchedule,
  MinistryScheduleEvent,
  RequirementCoverageInput,
  ResolveCheckDetailInput,
  ServingMonthsInput,
  UngroupedCheckShift,
  VolunteerAvailabilityCheckDetail,
  VolunteerAvailabilityCheckStateCounts,
  VolunteerAvailabilityCheckSummary,
  VolunteerDashboard,
  VolunteerPublishedSchedule,
  VolunteerPublishedScheduleSummary,
  VolunteerScheduleAssignment,
} from '../domain/contracts/application/volunteer-manager';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type {
  AvailabilityCheckRepository,
  CheckContext,
  CheckShiftRow,
} from '../domain/contracts/infrastructure/availability-check.repository';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
import type { EventRepository } from '../domain/contracts/infrastructure/event.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { NotificationRepository } from '../domain/contracts/infrastructure/notification.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type {
  SwapRequestRepository,
  SwapRequestSpot,
} from '../domain/contracts/infrastructure/swap-request.repository';
import type { UnavailableShiftRepository } from '../domain/contracts/infrastructure/unavailable-shift.repository';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import type {
  Assignment,
  AssignmentStatus,
} from '../domain/entities/assignment';
import type { NotificationOwner } from '../domain/entities/notification';
import { isSwapRequestExpired } from '../domain/entities/swap-request';
import { AssignmentAccessDeniedError } from '../domain/errors/assignment-access-denied';
import { CheckAccessDeniedError } from '../domain/errors/check-access-denied';
import { IllegalStateTransitionError } from '../domain/errors/illegal-state-transition';
import { IsolationBreachError } from '../domain/errors/isolation-breach-error';
import { ShiftPublishedError } from '../domain/errors/shift-published';
import { isEventTimeBlockCancelled } from '../domain/event-time-block-cancellation';
import {
  groupCheckDays,
  isShiftAnswerable,
} from '../domain/services/scheduling/availability-check-days';
import { isListedAssignment } from '../domain/services/scheduling/listed-assignment';
import {
  assertUnavailableShiftsWithinScope,
  expandWholeDayShiftIds,
  resolveShiftAvailability,
} from '../domain/services/scheduling/unavailable-shifts';

const NOTIFICATION_PREVIEW_LIMIT = 3;

/** Cancelled work: its Event or its own EventTimeBlock is cancelled. */
function inCancelledScope({
  group,
  eventTimeBlockId,
}: InCancelledScopeInput): boolean {
  if (!group) return false;
  const { event, eventTimeBlocks } = group;
  const eventTimeBlock = eventTimeBlocks.find(
    ({ id }) => id === eventTimeBlockId,
  );
  if (!eventTimeBlock) return event.status === 'cancelled';
  return isEventTimeBlockCancelled({ event, eventTimeBlock });
}

/** How many Church months the dashboard's serving history covers, the current one included. */
const SERVING_HISTORY_MONTHS = 6;

/** First days of the `count` months ending at `churchDay`'s month, oldest first. */
function servingMonths({
  churchDay,
  count,
}: ServingMonthsInput): CalendarDay[] {
  return Array.from({ length: count }, (_, index) =>
    addCalendarMonths({ day: churchDay, months: index - (count - 1) }),
  );
}

function isPublishedStatus(status: AssignmentStatus): status is 'pending' {
  return status === 'pending';
}

function hasStarted({ startTime, at }: HasStartedInput): boolean {
  return compareInstants({ left: startTime, right: at }) <= 0;
}

/**
 * The Assignments bound to one requirement, and how many places stay open.
 * Callers pass only the Assignments that hold a place.
 */
function projectRequirementCoverage({
  requirement,
  assignments,
}: RequirementCoverageInput) {
  const bound = assignments.filter(
    (assignment) => assignment.shiftRequirementId === requirement.id,
  );
  const openCount = Math.max(0, requirement.peopleNeeded - bound.length);
  return { bound, openCount };
}

/** Lowercase without accents, so "jose" finds "José". */
function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

/**
 * The full schedule narrowed by its filters.
 * shortcut: filters run over the assembled schedule, not in SQL; one Ministry's Cycle stays small. Move into the repository read if a Cycle ever pages.
 */
function filterMinistrySchedule({
  events,
  eventData,
  volunteerNames,
  filters = {},
}: FilterMinistryScheduleInput): MinistryScheduleEvent[] {
  const { eventId, sectorId, mine, search } = filters;
  const needle = search ? foldName(search) : undefined;
  const servedBy = new Map(
    eventData.map(({ event, assignments }) => [
      event.id as string,
      assignments.map(({ volunteerId }) =>
        foldName(volunteerNames.get(volunteerId as string) ?? ''),
      ),
    ]),
  );
  return events
    .filter(
      (event) =>
        (!eventId || event.eventId === eventId) &&
        (!mine || event.rows.some(({ isYou }) => isYou)) &&
        (!needle ||
          (servedBy.get(event.eventId) ?? []).some((name) =>
            name.includes(needle),
          )),
    )
    .map((event) =>
      sectorId
        ? {
            ...event,
            rows: event.rows.filter((row) => row.sectorId === sectorId),
          }
        : event,
    )
    .filter((event) => !sectorId || event.rows.length > 0);
}

export class DbVolunteerManager implements IVolunteerManager {
  private readonly volunteerRepo: VolunteerRepository;
  private readonly assignmentRepo: AssignmentRepository;
  private readonly swapRequestRepo: SwapRequestRepository;
  private readonly unavailableShiftRepo: UnavailableShiftRepository;
  private readonly notificationRepo: NotificationRepository;
  private readonly notificationKinds: IInboxPageRewording<NotificationOwner>;
  private readonly cycleRepo: CycleRepository;
  private readonly eventRepo: EventRepository;
  private readonly shiftRepo: ShiftRepository;
  private readonly ministryRepo: MinistryRepository;
  private readonly participationRepo: MinistryParticipationRepository;
  private readonly roleRepo: RoleRepository;
  private readonly availabilityCheckRepo: AvailabilityCheckRepository;
  private readonly churchRepo: ChurchRepository;
  private readonly authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;
  private readonly unitOfWork: UnitOfWork;

  private readonly upcomingLimit: number;

  constructor({
    volunteerRepo,
    assignmentRepo,
    swapRequestRepo,
    unavailableShiftRepo,
    notificationRepo,
    notificationKinds,
    cycleRepo,
    eventRepo,
    shiftRepo,
    ministryRepo,
    participationRepo,
    roleRepo,
    availabilityCheckRepo,
    churchRepo,
    authorityManager,
    unitOfWork,
    config,
  }: DbVolunteerManagerDependencies) {
    this.volunteerRepo = volunteerRepo;
    this.assignmentRepo = assignmentRepo;
    this.swapRequestRepo = swapRequestRepo;
    this.unavailableShiftRepo = unavailableShiftRepo;
    this.notificationRepo = notificationRepo;
    this.notificationKinds = notificationKinds;
    this.cycleRepo = cycleRepo;
    this.eventRepo = eventRepo;
    this.shiftRepo = shiftRepo;
    this.ministryRepo = ministryRepo;
    this.participationRepo = participationRepo;
    this.roleRepo = roleRepo;
    this.churchRepo = churchRepo;
    this.authorityManager = authorityManager;
    this.availabilityCheckRepo = availabilityCheckRepo;
    this.unitOfWork = unitOfWork;
    this.upcomingLimit = config.volunteerDashboard.upcomingLimit;
  }

  async getDashboard(input: GetDashboardInput): Promise<VolunteerDashboard> {
    const { userId, volunteerId, churchId } = input;
    const now = nowInstant();

    const memberMinistryIds = await this.volunteerRepo.listMemberMinistryIds({
      churchId,
      volunteerId,
    });
    const allMinistries = await this.ministryRepo.listByChurch({ churchId });
    const ministries = allMinistries
      .filter((m) => memberMinistryIds.includes(m.id as MinistryId))
      .map((m) => ({ id: m.id as string, name: m.name }));

    const ministryById = new Map(ministries.map((m) => [m.id, m]));

    const { timezone: timeZone } = await this.churchRepo.getById({
      id: churchId,
    });
    const months = servingMonths({
      churchDay: today({ instant: now, timeZone }),
      count: SERVING_HISTORY_MONTHS,
    });
    const servedByMonth = new Map(
      months.map((month) => [
        month,
        { month, served: 0, shifts: [] as DashboardMonthShift[] },
      ]),
    );
    const [oldestMonth] = months as [CalendarDay];
    const { start: historyStart } = calendarDayBounds({
      day: oldestMonth,
      timeZone,
    });

    // Everything the history window and the upcoming list can show.
    const published = await this.assignmentRepo.listPublishedByVolunteer({
      churchId,
      volunteerId,
      cancelledWork: 'left-out',
      endingAfter: historyStart,
    });
    const allAssignments = published.map(({ assignment }) => assignment);
    const participationIds = [
      ...new Set(
        allAssignments
          .map((assignment) => assignment.participationId)
          .filter(
            (
              participationId,
            ): participationId is NonNullable<Assignment['participationId']> =>
              participationId != null,
          ),
      ),
    ];
    const participations = await this.participationRepo.listByIds({
      churchId,
      participationIds,
    });
    const participationsById = new Map(
      participations.map((participation) => [
        participation.id as string,
        participation,
      ]),
    );
    const eventIds = [...new Set(participations.map((item) => item.eventId))];
    const events = await this.eventRepo.listByIds({ churchId, eventIds });
    const eventsById = new Map(
      events.map((event) => [event.id as string, event]),
    );

    const assignmentIds = allAssignments.map((assignment) => assignment.id);
    const [openSwapIds, replacingIds] = await Promise.all([
      this.swapRequestRepo
        .listOpenAssignmentIds({ churchId, assignmentIds })
        .then((ids) => new Set<string>(ids)),
      this.swapRequestRepo
        .listReplacementAssignmentIds({ churchId, assignmentIds })
        .then((ids) => new Set<string>(ids)),
    ]);
    // The read is ordered by Shift start, so both lists come out earliest first.
    const upcoming: DashboardUpcomingAssignment[] = [];
    const scheduledByMonth = new Map<CalendarDay, DashboardMonthShift[]>();
    const assignmentShiftIds = [
      ...new Set(
        allAssignments
          .map((assignment) => assignment.shiftId)
          .filter(
            (shiftId): shiftId is NonNullable<Assignment['shiftId']> =>
              shiftId != null,
          ),
      ),
    ];
    const assignmentShifts = await this.shiftRepo.listByIds({
      churchId,
      shiftIds: assignmentShiftIds,
    });
    const assignmentShiftsById = new Map(
      assignmentShifts.map((shift) => [shift.id as string, shift]),
    );

    const requirements = await this.shiftRepo.listRequirementsByIds({
      churchId,
      shiftRequirementIds: [
        ...new Set(allAssignments.map((item) => item.shiftRequirementId)),
      ],
    });
    const requirementsById = new Map(
      requirements.map((item) => [item.id, item]),
    );
    const roleIds = [...new Set(allAssignments.map((item) => item.roleId))];
    const roles = await this.roleRepo.listByIds({ churchId, roleIds });
    const rolesById = new Map(roles.map((role) => [role.id as string, role]));

    for (const assignment of allAssignments) {
      const { status } = assignment;
      // Narrows the type; the read returns published Assignments only.
      if (!isPublishedStatus(status)) continue;

      const shift = assignmentShiftsById.get(assignment.shiftId as string);
      const participation = participationsById.get(
        assignment.participationId as string,
      );
      const servedEvent =
        participation && eventsById.get(participation.eventId as string);
      if (
        shift &&
        servedEvent &&
        compareInstants({ left: shift.startTime, right: now }) <= 0
      ) {
        const bucket = servedByMonth.get(
          firstOfMonth({ day: today({ instant: shift.startTime, timeZone }) }),
        );
        const servedRequirement = requirementsById.get(
          assignment.shiftRequirementId,
        );
        const servedRole = rolesById.get(assignment.roleId as string);
        // Counted only when listed, so the month's count and detail agree.
        if (bucket && servedRequirement && servedRole) {
          bucket.served += 1;
          bucket.shifts.push({
            assignmentId: assignment.id as string,
            eventTitle: servedEvent.title,
            startTime: shift.startTime,
            endTime: shift.endTime,
            roleName: servedRole.name,
            sectorName: servedRequirement.sectorName,
          });
        }
      }
      if (
        !participation ||
        !shift ||
        compareInstants({ left: shift.endTime, right: now }) <= 0
      )
        continue;

      const event = eventsById.get(participation.eventId as string);
      const ministry = ministryById.get(participation.ministryId as string);
      if (!event || !ministry) continue;

      // The inner join to sector guarantees a name for every found requirement.
      const requirement = requirementsById.get(assignment.shiftRequirementId);
      const role = rolesById.get(assignment.roleId as string);
      if (!requirement || !role) continue;
      const timingState: 'in_progress' | 'upcoming' =
        compareInstants({ left: shift.startTime, right: now }) <= 0
          ? 'in_progress'
          : 'upcoming';

      const item: DashboardAssignmentItem = {
        assignmentId: assignment.id as string,
        eventTimeBlockId: assignment.eventTimeBlockId as string,
        shiftId: shift.id as string,
        participationId: participation.id as string,
        roleId: assignment.roleId as string,
        roleName: role.name,
        sectorName: requirement.sectorName,
        startTime: shift.startTime,
        endTime: shift.endTime,
        status,
        timingState,
        swapRequested: openSwapIds.has(assignment.id as string),
        replacing: replacingIds.has(assignment.id as string),
      };

      upcoming.push({
        ...item,
        eventId: event.id as string,
        eventTitle: event.title,
        ministryId: participation.ministryId as string,
        ministryName: ministry.name,
      });
      if (timingState === 'upcoming') {
        const month = firstOfMonth({
          day: today({ instant: shift.startTime, timeZone }),
        });
        const shifts = scheduledByMonth.get(month) ?? [];
        shifts.push({
          assignmentId: item.assignmentId,
          eventTitle: event.title,
          startTime: shift.startTime,
          endTime: shift.endTime,
          roleName: role.name,
          sectorName: requirement.sectorName,
        });
        scheduledByMonth.set(month, shifts);
      }
    }

    const upcomingAssignments = upcoming.slice(0, this.upcomingLimit);

    const [unreadNotificationCount, notificationPreviewResult] =
      await Promise.all([
        this.notificationRepo.countUnread({
          scopeId: churchId,
          recipientId: userId,
        }),
        this.notificationRepo.list({
          scopeId: churchId,
          recipientId: userId,
          limit: NOTIFICATION_PREVIEW_LIMIT,
        }),
      ]);
    const notificationPreview = await this.notificationKinds.rewordInboxPage({
      owner: { userId, churchId },
      notices: notificationPreviewResult.items,
    });

    const defaultMinistryId =
      upcomingAssignments[0]?.ministryId ?? ministries[0]?.id;

    return {
      upcomingAssignments,
      nextAssignment: upcoming[0] ?? null,
      unreadNotificationCount,
      notificationPreview,
      defaultMinistryId,
      ministryOptions: ministries,
      servingHistory: [...servedByMonth.values()],
      scheduledByMonth: [...scheduledByMonth].map(([month, shifts]) => ({
        month,
        shifts,
      })),
    };
  }

  async getPublishedSchedule(
    input: GetPublishedScheduleInput,
  ): Promise<VolunteerPublishedSchedule> {
    const { churchId, volunteerId } = input;
    const now = nowInstant();
    const memberMinistryIds = await this.volunteerRepo.listMemberMinistryIds({
      churchId,
      volunteerId,
    });
    const [allMinistries, listedAssignments, memberPublished, church] =
      await Promise.all([
        this.ministryRepo.listByChurch({ churchId }),
        // Ended Shifts never list, so they are not read at all.
        this.assignmentRepo.listPublishedByVolunteer({
          churchId,
          volunteerId,
          endingAfter: now,
        }),
        this.participationRepo.listByMinistries({
          churchId,
          ministryIds: memberMinistryIds,
          state: 'published',
        }),
        this.churchRepo.getById({ id: churchId }),
      ]);
    const { timezone: timeZone } = church;
    const assignments = listedAssignments.map(({ assignment }) => assignment);
    const ministryNames = new Map(
      allMinistries.map((ministry) => [ministry.id as string, ministry.name]),
    );
    const assignmentParticipations = await this.participationRepo.listByIds({
      churchId,
      participationIds: [
        ...new Set(assignments.map((a) => a.participationId)),
      ].filter((id): id is NonNullable<typeof id> => id != null),
    });
    const allParticipations = [...memberPublished, ...assignmentParticipations];
    const participationsById = new Map(
      allParticipations.map((p) => [p.id as string, p]),
    );
    const events = await this.eventRepo.listByIds({
      churchId,
      eventIds: [...new Set(allParticipations.map((p) => p.eventId))],
    });
    const eventsById = new Map(
      events.map((event) => [event.id as string, event]),
    );

    const schedules = new Map<string, VolunteerPublishedScheduleSummary>();
    for (const participation of memberPublished) {
      const event = eventsById.get(participation.eventId as string);
      const ministryName = ministryNames.get(
        participation.ministryId as string,
      );
      if (!event || ministryName === undefined) continue;
      const key = `${participation.ministryId}:${event.cycleId}`;
      if (schedules.has(key)) continue;
      schedules.set(key, {
        ministryId: participation.ministryId as string,
        ministryName,
        cycleId: event.cycleId as string,
        cycleName: '',
      });
    }
    const cycleList = await this.cycleRepo.listByIds({
      churchId,
      cycleIds: [...new Set([...schedules.values()].map((s) => s.cycleId))].map(
        (cycleId) => CycleId.from(cycleId),
      ),
    });
    const cycles = new Map(
      cycleList.map((cycle) => [cycle.id as string, cycle]),
    );
    const churchToday = today({ instant: now, timeZone });
    // A Cycle that ended before today in the Church Timezone is a past one (ADR-0003).
    const currentSchedules = [...schedules.values()].filter((schedule) => {
      const cycle = cycles.get(schedule.cycleId);
      return (
        !cycle ||
        compareCalendarDays({ left: cycle.endDate, right: churchToday }) >= 0
      );
    });
    const scheduleList = currentSchedules
      .map((s) => ({ ...s, cycleName: cycles.get(s.cycleId)?.name ?? '' }))
      .sort(
        (a, b) =>
          a.ministryName.localeCompare(b.ministryName) ||
          a.cycleName.localeCompare(b.cycleName),
      );

    const assignmentIds = assignments.map((a) => a.id);
    const [openSwapIds, replacingIds] = await Promise.all([
      this.swapRequestRepo
        .listOpenAssignmentIds({ churchId, assignmentIds })
        .then((ids) => new Set<string>(ids)),
      this.swapRequestRepo
        .listReplacementAssignmentIds({ churchId, assignmentIds })
        .then((ids) => new Set<string>(ids)),
    ]);
    const [shifts, roles, requirements] = await Promise.all([
      this.shiftRepo.listByIds({
        churchId,
        shiftIds: assignments.map((a) => a.shiftId as ShiftId),
      }),
      this.roleRepo.listByIds({
        churchId,
        roleIds: [...new Set(assignments.map((a) => a.roleId))],
      }),
      this.shiftRepo.listRequirementsByIds({
        churchId,
        shiftRequirementIds: assignments.map((a) => a.shiftRequirementId),
      }),
    ]);
    const shiftsById = new Map(
      shifts.map((shift) => [shift.id as string, shift]),
    );
    const rolesById = new Map(roles.map((role) => [role.id as string, role]));
    const requirementsById = new Map(
      requirements.map((item) => [item.id, item]),
    );
    const items = listedAssignments.map(({ assignment, cancelled }) => {
      const participation = participationsById.get(
        assignment.participationId as string,
      );
      const { shiftId, roleId } = assignment;
      const shift = shiftsById.get(shiftId as string);
      const role = rolesById.get(roleId as string);
      const event = participation
        ? eventsById.get(participation.eventId as string)
        : undefined;
      if (!shift || !role) return undefined;
      const shiftOver =
        compareInstants({ left: shift.endTime, right: now }) <= 0;
      // In progress counts: only Shifts already over drop out. Cancelled
      // work never runs, so it drops out at its Shift's start.
      const gone = cancelled
        ? hasStarted({ startTime: shift.startTime, at: now })
        : shiftOver;
      if (!participation || !event || gone) return undefined;
      const requirement = requirementsById.get(assignment.shiftRequirementId);
      const item: VolunteerScheduleAssignment = {
        assignmentId: assignment.id as string,
        eventId: event.id as string,
        eventTitle: event.title,
        shiftId: shift.id as string,
        startTime: shift.startTime,
        endTime: shift.endTime,
        ministryId: participation.ministryId as string,
        ministryName:
          ministryNames.get(participation.ministryId as string) ?? '',
        sectorName: requirement?.sectorName ?? '',
        roleId: roleId as string,
        roleName: role.name,
        // Published, whether or not since cancelled: `cancelled` marks that.
        status: 'pending',
        cancelled,
        // Same rule as the detail read: open past the Shift's start is expired.
        swapRequested:
          openSwapIds.has(assignment.id as string) &&
          !isSwapRequestExpired({
            status: 'open',
            shiftStart: shift.startTime,
            at: now,
          }),
        replacing: replacingIds.has(assignment.id as string),
      };
      return item;
    });

    const listed = items
      .filter((item): item is VolunteerScheduleAssignment => item != null)
      .sort((a, b) =>
        compareInstants({ left: a.startTime, right: b.startTime }),
      );
    // `yyyy-MM` of the Church-Timezone day.
    const monthOf = (item: VolunteerScheduleAssignment) =>
      today({ instant: item.startTime, timeZone }).slice(0, 7);
    const currentMonth = churchToday.slice(0, 7);
    // Counters and the next shift are about serving, so cancelled work is out.
    const serving = listed.filter((item) => !item.cancelled);
    const { search, month, ministryId } = input.filters ?? {};
    const needle = search?.toLocaleLowerCase();
    // shortcut: filters run over the assembled list, not in SQL; a Volunteer's own upcoming Assignments stay few. Move into the repository read if that list ever pages.
    const filtered = listed.filter(
      (item) =>
        (!needle || item.eventTitle.toLocaleLowerCase().includes(needle)) &&
        (!month || monthOf(item) === month) &&
        (!ministryId || item.ministryId === ministryId),
    );
    return {
      assignments: filtered,
      schedules: scheduleList,
      counts: {
        upcoming: serving.length,
        thisMonth: serving.filter((item) => monthOf(item) === currentMonth)
          .length,
        openSwaps: serving.filter((item) => item.swapRequested).length,
      },
      next: serving[0] ?? null,
      options: {
        months: [...new Set(listed.map(monthOf))],
        ministries: memberMinistryIds
          .map((id) => ({
            id: id as string,
            name: ministryNames.get(id as string) ?? '',
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      },
    };
  }

  async getMinistrySchedule(
    input: GetMinistryScheduleInput,
  ): Promise<MinistrySchedule> {
    const { churchId, ministryId, volunteerId, cycleId } = input;
    const now = nowInstant();

    const memberMinistryIds = await this.volunteerRepo.listMemberMinistryIds({
      churchId,
      volunteerId,
    });
    if (!memberMinistryIds.includes(ministryId)) {
      throw new IsolationBreachError();
    }

    const [ministry, cycle, participations, roles] = await Promise.all([
      this.ministryRepo.getById({ churchId, id: ministryId }),
      this.cycleRepo.getById({ churchId, cycleId }),
      this.participationRepo.listByMinistry({
        churchId,
        ministryId,
        state: 'published',
        cycleId,
      }),
      this.roleRepo.listByMinistry({ churchId, ministryId }),
    ]);
    const participationIds = participations.map(({ id }) => id);
    const [groups, allShifts, allRequirements, allAssignments] =
      await Promise.all([
        this.eventRepo.listWithEventTimeBlocks({
          churchId,
          eventIds: participations.map(({ eventId }) => eventId),
        }),
        // Hidden cancelled work is out of every Volunteer read.
        this.shiftRepo.listByParticipations({
          churchId,
          participationIds,
          shownOnly: true,
        }),
        this.shiftRepo.listRequirementsByParticipations({
          churchId,
          participationIds,
        }),
        this.assignmentRepo.listByParticipations({
          churchId,
          participationIds,
        }),
      ]);
    const groupByEvent = new Map(
      groups.map((group) => [group.event.id, group]),
    );
    const cycleEventData = participations.flatMap(
      ({ id: participationId, eventId }) => {
        const group = groupByEvent.get(eventId);
        if (!group) return [];
        const ofParticipation = <T extends { participationId?: string }>(
          rows: T[],
        ) => rows.filter((row) => row.participationId === participationId);
        const shifts = ofParticipation(allShifts);
        const requirements = ofParticipation(allRequirements);
        const assignments = ofParticipation(allAssignments);
        // Cancelled work stays, marked, until its Shift would have started.
        const cancelledShiftIds = new Set(
          shifts
            .filter(({ eventTimeBlockId }) =>
              inCancelledScope({ group, eventTimeBlockId }),
            )
            .map(({ id }) => id as string),
        );
        const shownShifts = shifts.filter(
          ({ id, startTime }) =>
            !cancelledShiftIds.has(id as string) ||
            !hasStarted({ startTime, at: now }),
        );
        const shownIds = new Set(shownShifts.map(({ id }) => id as string));
        return [
          {
            event: group.event,
            cancelledShiftIds,
            shifts: shownShifts,
            requirements: requirements.filter(({ shiftId }) =>
              shownIds.has(shiftId as string),
            ),
            assignments: assignments.filter(
              (assignment) =>
                shownIds.has(assignment.shiftId as string) &&
                isListedAssignment({
                  assignment,
                  cancelled: cancelledShiftIds.has(
                    assignment.shiftId as string,
                  ),
                }),
            ),
          },
        ];
      },
    );
    const eventData = cycleEventData.filter(
      ({ event, shifts }) =>
        !event.isHidden &&
        (event.status !== 'cancelled' ||
          shifts.length > 0 ||
          !hasStarted({ startTime: event.start, at: now })),
    );
    const assignments = eventData.flatMap((item) => item.assignments);
    const volunteerIds = [
      ...new Set(assignments.map((item) => item.volunteerId)),
    ];
    const volunteers = await this.volunteerRepo.listByIds({
      churchId,
      ids: volunteerIds,
    });
    const roleNames = new Map(
      roles.map((role) => [role.id as string, role.name]),
    );
    const volunteerNames = new Map(
      volunteers.map((volunteer) => [volunteer.id as string, volunteer.name]),
    );

    // Places a Volunteer could still be asked to fill: upcoming, live Shifts only.
    let openPlaces = 0;
    const events = eventData.map(
      ({
        event,
        cancelledShiftIds,
        shifts,
        requirements,
        assignments: eventAssignments,
      }) => {
        const rows = shifts.flatMap((shift) => {
          const shiftAssignments = eventAssignments.filter(
            (assignment) => assignment.shiftId === shift.id,
          );
          const shiftRequirements = requirements.filter(
            (requirement) => requirement.shiftId === shift.id,
          );
          const shiftIdentity = {
            shiftId: shift.id as string,
            // The client formats an unlabelled Shift's time in the Church Timezone.
            shiftLabel: shift.label ?? null,
            shiftStart: shift.startTime,
            shiftEnd: shift.endTime,
          };
          return shiftRequirements.flatMap((requirement) => {
            const { bound, openCount } = projectRequirementCoverage({
              requirement,
              assignments: shiftAssignments,
            });
            const roleName =
              roleNames.get(requirement.roleId as string) ?? 'Unknown role';
            const place = {
              ...shiftIdentity,
              sectorId: requirement.sectorId as string,
              sectorName: requirement.sectorName,
              roleName,
              cancelled: cancelledShiftIds.has(shift.id as string),
            };
            if (
              !place.cancelled &&
              !hasStarted({ startTime: shift.startTime, at: now })
            ) {
              openPlaces += openCount;
            }
            const assignmentRows = bound
              .map((assignment) => ({
                id: assignment.volunteerId as string,
                volunteerDisplayName: volunteerNames.get(
                  assignment.volunteerId as string,
                ),
                // Only the caller's own place links to its Assignment.
                own:
                  assignment.volunteerId === volunteerId
                    ? { assignmentId: assignment.id as string }
                    : null,
              }))
              // Alphabetical, as on the Assignment detail roster.
              .sort(
                (a, b) =>
                  (a.volunteerDisplayName ?? '').localeCompare(
                    b.volunteerDisplayName ?? '',
                  ) || a.id.localeCompare(b.id),
              )
              .map(({ volunteerDisplayName, own }) => ({
                ...place,
                volunteerDisplayName,
                isYou: own !== null,
                ...own,
              }));
            const openRows = Array.from({ length: openCount }, () => ({
              ...place,
              isYou: false,
            }));
            return [...assignmentRows, ...openRows];
          });
        });
        return {
          eventId: event.id as string,
          title: event.title,
          start: event.start,
          end: event.end,
          cancelled: event.status === 'cancelled',
          assignmentCount: eventAssignments.length,
          rows,
        };
      },
    );

    const filtered = filterMinistrySchedule({
      events,
      eventData,
      volunteerNames,
      filters: input.filters,
    });
    const sectors = new Map(
      events.flatMap(({ rows }) =>
        rows.map((row) => [row.sectorId, row.sectorName] as const),
      ),
    );
    return {
      ministryId: ministry.id as string,
      ministryName: ministry.name,
      cycleId: cycle.id as string,
      cycleName: cycle.name,
      // No published MinistryParticipation in the Cycle yet: "not published".
      published: cycleEventData.length > 0,
      events: filtered,
      options: {
        dates: events.map(({ eventId, title, start }) => ({
          eventId,
          title,
          start,
        })),
        sectors: [...sectors]
          .map(([id, name]) => ({ id, name }))
          .sort(
            (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
          ),
      },
      counts: {
        yourShifts: events
          .flatMap(({ rows }) => rows)
          .filter(({ isYou }) => isYou).length,
        events: events.length,
        openPlaces,
        people: volunteerIds.length,
      },
    };
  }

  async getAssignmentDetail(
    input: GetAssignmentDetailInput,
  ): Promise<AssignmentDetail> {
    const { churchId, assignmentId, volunteerId, userId } = input;
    const notFound = () =>
      new NotFoundError(`Assignment not found: ${assignmentId}`);
    const assignment = await this.assignmentRepo
      .getById({ churchId, assignmentId })
      .catch((error: unknown) => {
        if (error instanceof NotFoundError) return null;
        throw error;
      });
    // A cover took the requester off: the spot recorded on the request still answers for them.
    const coveredSpot = assignment
      ? undefined
      : await this.findCoveredSpot({ churchId, assignmentId, userId });
    if (!assignment && !coveredSpot) throw notFound();
    // Self-service only (ADR-0009): the caller must be the Assignment's own Volunteer.
    const decision = await this.authorityManager.decideAuthority({
      churchId,
      userId,
      action: 'participate',
      resource: {
        type: 'church',
        churchId,
        ownerVolunteerId: assignment?.volunteerId ?? volunteerId,
      },
      scope: 'object',
    });
    if (!decision.allowed) {
      throw new AssignmentAccessDeniedError();
    }
    const shiftId = assignment?.shiftId ?? coveredSpot?.shiftId;
    const participationId =
      assignment?.participationId ??
      (coveredSpot
        ? (
            await this.shiftRepo.getById({
              churchId,
              shiftId: coveredSpot.shiftId,
            })
          ).participationId
        : undefined);
    if (
      (assignment && !isPublishedStatus(assignment.status)) ||
      !shiftId ||
      !participationId
    ) {
      throw notFound();
    }
    const participation = await this.participationRepo.getById({
      churchId,
      participationId,
    });
    if (participation.state !== 'published') {
      throw new NotFoundError(`Assignment not found: ${assignmentId}`);
    }
    const { ministryId, eventId } = participation;

    const [shift, group, ministry, roles, requirements, shiftAssignments] =
      await Promise.all([
        this.shiftRepo.getById({ churchId, shiftId }),
        this.eventRepo.getWithEventTimeBlocks({ churchId, eventId }),
        this.ministryRepo.getById({ churchId, id: ministryId }),
        this.roleRepo.listByMinistry({ churchId, ministryId }),
        this.shiftRepo.listRequirementsByParticipation({
          churchId,
          participationId,
        }),
        this.assignmentRepo.listByShift({ churchId, shiftId }),
      ]);
    // A stale link to cancelled work reads as gone, like any other.
    const { eventTimeBlockId } = shift;
    if (inCancelledScope({ group, eventTimeBlockId })) throw notFound();
    // Read-only for its requester only until the Shift ends.
    if (
      coveredSpot &&
      compareInstants({ left: shift.endTime, right: nowInstant() }) <= 0
    ) {
      throw notFound();
    }
    const { event } = group;
    const memberships = await this.volunteerRepo.listMinistryMemberships({
      churchId,
      ministryId,
    });
    const leaderIds = memberships
      .filter((member) => member.ministryAccessLevel === 'leader')
      .map((member) => member.volunteerId);
    const published = shiftAssignments.filter((item) =>
      isPublishedStatus(item.status),
    );
    const personIds = [
      ...new Set([...leaderIds, ...published.map((i) => i.volunteerId)]),
    ];
    const people = await this.volunteerRepo.listByIds({
      churchId,
      ids: personIds,
    });
    const namesById = new Map(
      people.map((person) => [person.id as string, person.name]),
    );
    const roleNames = new Map(
      roles.map((role) => [role.id as string, role.name]),
    );
    const roleNameOf = (roleId: string) =>
      roleNames.get(roleId) ?? 'Unknown role';

    const roster = requirements
      .filter((requirement) => requirement.shiftId === shiftId)
      .map((requirement) => {
        const { bound, openCount } = projectRequirementCoverage({
          requirement,
          assignments: published,
        });
        return {
          sectorName: requirement.sectorName,
          roleName: roleNameOf(requirement.roleId as string),
          people: bound
            .map((item) => ({
              name: namesById.get(item.volunteerId as string) ?? '',
              isYou: item.volunteerId === volunteerId,
              id: item.volunteerId as string,
            }))
            // Alphabetical for every viewer; the caller is flagged, not moved first.
            .sort(
              (a, b) =>
                a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
            )
            .map(({ name, isYou }) => ({ name, isYou })),
          openCount,
        };
      })
      .sort(
        (a, b) =>
          a.sectorName.localeCompare(b.sectorName) ||
          a.roleName.localeCompare(b.roleName),
      );
    const ownRequirement = requirements.find((requirement) =>
      assignment
        ? requirement.id === assignment.shiftRequirementId
        : requirement.shiftId === shiftId &&
          requirement.roleId === coveredSpot?.roleId &&
          requirement.sectorId === coveredSpot?.sectorId,
    );
    const [leaderName] = leaderIds
      .map((id) => namesById.get(id as string))
      .filter((name): name is string => !!name)
      .sort();

    // Only the raiser's own detail read reaches here, so the note is theirs to see.
    const [latestSwapRequest, keptAt, replacing] = await Promise.all([
      this.swapRequestRepo.findLatestByAssignment({ churchId, assignmentId }),
      this.swapRequestRepo.findLatestKeptAt({ churchId, assignmentId }),
      assignment
        ? this.swapRequestRepo.findReplacementCover({ churchId, assignmentId })
        : null,
    ]);

    // Still in its undo window, the answer is not told yet: it reads as sent.
    const untoldUntil = latestSwapRequest?.undoWindow?.endsAt;
    const untold =
      untoldUntil !== undefined &&
      compareInstants({ left: untoldUntil, right: nowInstant() }) > 0;

    let swapRequest: AssignmentDetail['swapRequest'] = null;
    if (latestSwapRequest) {
      const status = isSwapRequestExpired({
        status: latestSwapRequest.status,
        shiftStart: shift.startTime,
        at: nowInstant(),
      })
        ? 'expired'
        : untold
          ? 'open'
          : latestSwapRequest.status;
      // An unshared mark, or one on a closed request, never leaves the server.
      const lookingBy =
        status === 'open' && latestSwapRequest.lookingShared
          ? latestSwapRequest.lookingBy
          : undefined;
      swapRequest = {
        id: latestSwapRequest.id,
        status,
        note: latestSwapRequest.note ?? null,
        reply: untold ? null : (latestSwapRequest.reply ?? null),
        raisedAt: latestSwapRequest.raisedAt,
        keptAt,
        lookingLeaderName: lookingBy
          ? await this.churchRepo.findUserName({ userId: lookingBy })
          : null,
      };
    }

    return {
      assignmentId,
      eventId: event.id as string,
      eventTitle: event.title,
      startTime: shift.startTime,
      endTime: shift.endTime,
      cycleId: event.cycleId as string,
      ministryId: ministry.id as string,
      ministryName: ministry.name,
      sectorName: ownRequirement?.sectorName ?? '',
      roleName: roleNameOf(
        (assignment?.roleId ?? coveredSpot?.roleId) as string,
      ),
      leaderName: leaderName ?? null,
      roster,
      // While the cover can still be undone it reads as sent, like its notice.
      leftSchedule: !assignment && !untold,
      swapRequest,
      replacing: replacing
        ? {
            arrangedByName: replacing.arrangedByName,
            message: replacing.placedMessage,
          }
        : null,
    };
  }

  /** The spot of the caller's own covered request on a removed Assignment, if that is its latest. */
  private async findCoveredSpot({
    churchId,
    assignmentId,
    userId,
  }: FindCoveredSpotInput): Promise<SwapRequestSpot | undefined> {
    const latest = await this.swapRequestRepo.findLatestByAssignment({
      churchId,
      assignmentId,
    });
    if (latest?.status !== 'covered' || latest.raisedBy !== userId) return;
    return latest.spot;
  }

  /**
   * Loads the actionable check context and enforces the check belongs to the
   * requesting volunteer. With `tx` it holds the membership against removal.
   */
  private async getOwnedCheckContext({
    tx,
    lockForAnswer,
    ...input
  }: GetOwnedCheckContextInput): Promise<CheckContext> {
    const context = await this.availabilityCheckRepo.getCheckContext({
      churchId: input.churchId,
      checkId: input.checkId,
      tx,
      lockForAnswer,
    });
    if ((context.volunteerId as string) !== (input.volunteerId as string)) {
      throw new CheckAccessDeniedError();
    }
    return context;
  }

  private async resolveCheckDetail({
    context,
    input,
  }: ResolveCheckDetailInput): Promise<VolunteerAvailabilityCheckDetail> {
    const [shifts, unavailableShifts] = await Promise.all([
      this.availabilityCheckRepo.listCheckShifts({
        churchId: input.churchId,
        checkId: input.checkId,
        shifts: 'held-roles',
      }),
      this.unavailableShiftRepo.listUnavailableShiftsByCheck({
        churchId: input.churchId,
        availabilityCheckId: input.checkId,
      }),
    ]);

    const resolutions = resolveShiftAvailability({
      shiftIds: shifts.map((shift) => shift.shiftId),
      unavailableShiftIds: unavailableShifts.map(
        (unavailableShift) => unavailableShift.shiftId,
      ),
    });
    const availableByShiftId = new Map(
      resolutions.map((entry) => [entry.shiftId, entry.available]),
    );

    const checkShifts: UngroupedCheckShift[] = shifts.map(
      (shift: CheckShiftRow) => ({
        shiftId: shift.shiftId as string,
        eventId: shift.eventId as string,
        eventTitle: shift.eventTitle,
        startTime: shift.startTime,
        endTime: shift.endTime,
        label: shift.label,
        published: shift.published,
        openSpot: shift.openSpot,
        assigned: shift.assigned,
        available: availableByShiftId.get(shift.shiftId) ?? true,
      }),
    );
    const { days, counts } = groupCheckDays({
      readOnly: context.readOnly,
      shifts: checkShifts,
      now: nowInstant(),
      timeZone: context.timeZone,
    });

    return {
      id: context.check.id as string,
      cycleId: context.check.cycleId as string,
      cycleName: context.cycleName,
      ministryId: context.ministryId as string,
      ministryName: context.ministryName,
      state: context.check.state,
      confirmedAt: context.check.confirmedAt,
      answerBy: context.answerBy,
      readOnly: context.readOnly,
      days,
      counts,
    };
  }

  async listAvailabilityChecks(
    input: ListAvailabilityChecksInput,
  ): Promise<VolunteerAvailabilityCheckSummary[]> {
    const contexts = await this.availabilityCheckRepo.listByVolunteer({
      churchId: input.churchId,
      volunteerId: input.volunteerId,
      state: input.state,
    });
    const checkIds = contexts.map((context) => context.check.id);
    const [allShifts, allMarks] = await Promise.all([
      this.availabilityCheckRepo.listCheckShiftsByChecks({
        churchId: input.churchId,
        checkIds,
        shifts: 'held-roles',
      }),
      this.unavailableShiftRepo.listUnavailableShiftsByChecks({
        churchId: input.churchId,
        availabilityCheckIds: checkIds,
      }),
    ]);

    return contexts.map((context) => {
      const checkId = context.check.id;
      const shifts = allShifts.filter(
        (shift) => shift.availabilityCheckId === checkId,
      );
      const markedShiftIds = new Set(
        allMarks
          .filter((mark) => mark.availabilityCheckId === checkId)
          .map((mark) => mark.shiftId),
      );
      const now = nowInstant();
      const openShifts = shifts.filter((shift) =>
        isShiftAnswerable({
          readOnly: context.readOnly,
          shift,
          now,
        }),
      );
      // While Shifts are open the summary counts those, like the detail page;
      // once none are, it reports the whole answer as it stands.
      const countedShifts = openShifts.length > 0 ? openShifts : shifts;

      return {
        id: checkId as string,
        cycleId: context.check.cycleId as string,
        cycleName: context.cycleName,
        ministryId: context.ministryId as string,
        ministryName: context.ministryName,
        state: context.check.state,
        confirmedAt: context.check.confirmedAt,
        answerBy: context.answerBy,
        totalShiftCount: countedShifts.length,
        unavailableShiftCount: countedShifts.filter((shift) =>
          markedShiftIds.has(shift.shiftId),
        ).length,
      };
    });
  }

  async countAvailabilityChecks(
    input: CountAvailabilityChecksInput,
  ): Promise<VolunteerAvailabilityCheckStateCounts> {
    const rows = await this.availabilityCheckRepo.countByVolunteer({
      churchId: input.churchId,
      volunteerId: input.volunteerId,
    });
    const countOf = ({ state }: CheckStateInput) =>
      rows.find((row) => row.state === state)?.checkCount ?? 0;
    const pending = countOf({ state: 'pending' });
    const confirmed = countOf({ state: 'confirmed' });
    return { total: pending + confirmed, pending, confirmed };
  }

  async getAvailabilityCheck(
    input: GetAvailabilityCheckInput,
  ): Promise<VolunteerAvailabilityCheckDetail> {
    const context = await this.getOwnedCheckContext(input);
    return this.resolveCheckDetail({ context, input });
  }

  async answerAvailabilityCheck(
    input: AnswerAvailabilityCheckInput,
  ): Promise<VolunteerAvailabilityCheckDetail> {
    const context = await this.unitOfWork.run(async (tx) => {
      const owned = await this.getOwnedCheckContext({ ...input, tx });
      await this.participationRepo.lockSchedule({
        churchId: input.churchId,
        ministryId: owned.ministryId,
        cycleId: owned.check.cycleId,
        tx,
      });
      const context = await this.getOwnedCheckContext({
        ...input,
        tx,
        lockForAnswer: true,
      });
      if (context.readOnly) {
        throw new IllegalStateTransitionError({ from: 'past', to: 'answer' });
      }
      const shifts = await this.availabilityCheckRepo.listCheckShifts({
        churchId: input.churchId,
        checkId: input.checkId,
        shifts: 'held-roles',
        tx,
      });

      const wholeDayShiftIds = (input.wholeDayDates ?? []).flatMap((date) =>
        expandWholeDayShiftIds({
          churchDate: parseCalendarDay({ value: date }),
          timeZone: context.timeZone,
          shifts,
        }),
      );
      const requestedShiftIds = [
        ...new Set<ShiftId>([...input.shiftIds, ...wholeDayShiftIds]),
      ];

      assertUnavailableShiftsWithinScope({
        candidateShiftIds: shifts.map((shift) => shift.shiftId),
        requestedShiftIds,
      });

      const now = nowInstant();
      // After publishing only open-spot Shifts take answers; any other published
      // Shift keeps today's refusal (CONTEXT.md, AvailabilityCheck).
      const publishedShiftIds = shifts
        .filter(
          (shift) =>
            shift.published &&
            requestedShiftIds.includes(shift.shiftId) &&
            !isShiftAnswerable({
              readOnly: false,
              shift,
              now,
            }),
        )
        .map((shift) => shift.shiftId);
      if (publishedShiftIds.length > 0) {
        throw new ShiftPublishedError({ shiftIds: publishedShiftIds });
      }

      // Published and ended answers are locked history, even when their Role is no longer held;
      // new requests for them are ignored.
      const [existingMarks, scopedShifts] = await Promise.all([
        this.unavailableShiftRepo.listUnavailableShiftsByCheck({
          churchId: input.churchId,
          availabilityCheckId: input.checkId,
          tx,
        }),
        this.availabilityCheckRepo.listCheckShifts({
          churchId: input.churchId,
          checkId: input.checkId,
          tx,
        }),
      ]);
      const lockedShiftIds = new Set(
        scopedShifts
          // A read-only check never gets here, so "not answerable" means closed by
          // publishing or ended.
          .filter(
            (shift) =>
              !isShiftAnswerable({
                readOnly: false,
                shift,
                now,
              }),
          )
          .map((shift) => shift.shiftId),
      );
      const preservedShiftIds = existingMarks
        .filter((mark) => lockedShiftIds.has(mark.shiftId))
        .map((mark) => mark.shiftId);
      const nextShiftIds = [
        ...preservedShiftIds,
        ...requestedShiftIds.filter((shiftId) => !lockedShiftIds.has(shiftId)),
      ];
      await this.unavailableShiftRepo.replaceUnavailableShiftsForCheck({
        churchId: input.churchId,
        availabilityCheckId: input.checkId,
        shiftIds: nextShiftIds,
        tx,
      });
      if (context.check.state === 'pending') {
        context.check.confirm();
        const confirmedAt = context.check.confirmedAt ?? nowInstant();
        await this.availabilityCheckRepo.confirm({
          churchId: input.churchId,
          checkId: input.checkId,
          confirmedAt: toDate({ instant: confirmedAt }),
          tx,
        });
      }
      return context;
    });

    return this.resolveCheckDetail({ context, input });
  }
}
