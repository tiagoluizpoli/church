import {
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
  compareInstants,
  firstOfMonth,
  now as nowInstant,
  today,
} from '@lunalabs/time';
import type {
  SchedulingVolunteerHomeAnswerDependencies,
  ServingMonthsInput,
} from '../domain/contracts/application/volunteer-manager';
import type { AssignmentRepository } from '../domain/contracts/infrastructure/assignment.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import type {
  Assignment,
  AssignmentStatus,
} from '../domain/entities/assignment';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import { arrivalTime } from '../domain/services/scheduling/arrival-time';
import type {
  IVolunteerHomeAnswer,
  VolunteerHomeAnswerInput,
  VolunteerHomeAnswerPart,
} from '@/modules/core/domain/contracts/application/volunteer-home-answer';
import type {
  DashboardAssignmentItem,
  DashboardMonthShift,
  DashboardUpcomingAssignment,
} from '@/modules/core/domain/contracts/application/volunteer-home-manager';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';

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

/** Scheduling's part of the Volunteer's Home: their Shifts ahead and served. */
export class SchedulingVolunteerHomeAnswer implements IVolunteerHomeAnswer {
  readonly module = SCHEDULING_MODULE;
  private readonly assignmentRepo: AssignmentRepository;
  private readonly swapRequestRepo: SwapRequestRepository;
  private readonly eventRepo: EventRepository;
  private readonly shiftRepo: ShiftRepository;
  private readonly participationRepo: MinistryParticipationRepository;
  private readonly roleRepo: RoleRepository;
  private readonly churchRepo: ChurchRepository;

  private readonly upcomingLimit: number;

  constructor({
    assignmentRepo,
    swapRequestRepo,
    eventRepo,
    shiftRepo,
    participationRepo,
    roleRepo,
    churchRepo,
    config,
  }: SchedulingVolunteerHomeAnswerDependencies) {
    this.assignmentRepo = assignmentRepo;
    this.swapRequestRepo = swapRequestRepo;
    this.eventRepo = eventRepo;
    this.shiftRepo = shiftRepo;
    this.participationRepo = participationRepo;
    this.roleRepo = roleRepo;
    this.churchRepo = churchRepo;
    this.upcomingLimit = config.volunteerDashboard.upcomingLimit;
  }

  async answer(
    input: VolunteerHomeAnswerInput,
  ): Promise<VolunteerHomeAnswerPart> {
    const { volunteerId, churchId, ministries } = input;
    const now = nowInstant();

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
    const assignmentShifts = await this.shiftRepo.listArrivalShifts({
      churchId,
      shiftIds: assignmentShiftIds,
    });
    const assignmentShiftsById = new Map(
      assignmentShifts.map((arrival) => [arrival.shift.id as string, arrival]),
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

      const arrival = assignmentShiftsById.get(assignment.shiftId as string);
      if (!arrival) continue;
      const { shift } = arrival;
      const participation = participationsById.get(
        assignment.participationId as string,
      );
      const servedEvent =
        participation && eventsById.get(participation.eventId as string);
      if (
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
        arrivalTime: arrivalTime(arrival),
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

    return {
      upcomingAssignments,
      nextAssignment: upcoming[0] ?? null,
      servingHistory: [...servedByMonth.values()],
      scheduledByMonth: [...scheduledByMonth].map(([month, shifts]) => ({
        month,
        shifts,
      })),
    };
  }
}
