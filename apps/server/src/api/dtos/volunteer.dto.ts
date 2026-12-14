import { calendarDaySchema, instantSchema, parseInstant } from '@lunalabs/time';
import { z } from 'zod';
import type {
  DashboardAssignmentItem,
  DashboardUpcomingAssignment,
  MinistrySchedule,
  MinistryScheduleEvent,
  VolunteerAvailabilityCheckDetail,
  VolunteerAvailabilityCheckStateCounts,
  VolunteerAvailabilityCheckSummary,
  VolunteerDashboard,
} from '../../domain/contracts/application/volunteer-manager';
import { AVAILABILITY_CHECK_STATE_OPTIONS } from '../../domain/entities/availability-check';
import {
  type AssignmentResponse,
  assignmentMapper,
  assignmentResponseSchema,
} from './assignment.dto';
import {
  availabilityCheckIdSchema,
  idSchema,
  ministryIdSchema,
} from './id.dto';
import {
  memberNotificationMapper,
  memberNotificationResponseSchema,
} from './member-notification.dto';

export type { AssignmentResponse };
export { assignmentResponseSchema };

export const availabilityCheckSummarySchema = z.object({
  id: z.string(),
  cycleId: z.string(),
  cycleName: z.string(),
  ministryId: z.string(),
  ministryName: z.string(),
  state: z.enum(['pending', 'confirmed']),
  confirmedAt: instantSchema.optional(),
  answerBy: calendarDaySchema.nullable(),
  totalShiftCount: z.number(),
  unavailableShiftCount: z.number(),
});

export type AvailabilityCheckSummaryResponse = z.infer<
  typeof availabilityCheckSummarySchema
>;

export const availabilityCheckListQuerystringSchema = z.object({
  state: z.enum(AVAILABILITY_CHECK_STATE_OPTIONS).optional(),
});

export const availabilityCheckListResponseSchema = z.object({
  checks: z.array(availabilityCheckSummarySchema),
  /** Header totals; the list is never paged and they ignore `state`, so they are the whole scope. */
  counts: z.object({
    total: z.number().int(),
    pending: z.number().int(),
    confirmed: z.number().int(),
  }),
});

const availabilityCheckShiftSchema = z.object({
  shiftId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  label: z.string().optional(),
  available: z.boolean(),
  published: z.boolean(),
  assigned: z.boolean(),
  answerable: z.boolean(),
});

const availabilityCheckDaySchema = z.object({
  date: calendarDaySchema,
  state: z.enum(['open', 'past', 'published']),
  shifts: z.array(availabilityCheckShiftSchema),
});

const availabilityCheckCountsSchema = z.object({
  openDays: z.number(),
  pastDays: z.number(),
  publishedDays: z.number(),
  openShifts: z.number(),
});

export const availabilityCheckDetailResponseSchema = z.object({
  answerBy: calendarDaySchema.nullable(),
  readOnly: z.boolean(),
  id: z.string(),
  cycleId: z.string(),
  cycleName: z.string(),
  ministryId: z.string(),
  ministryName: z.string(),
  state: z.enum(['pending', 'confirmed']),
  confirmedAt: instantSchema.optional(),
  days: z.array(availabilityCheckDaySchema),
  counts: availabilityCheckCountsSchema,
});
export type AvailabilityCheckDetailResponse = z.infer<
  typeof availabilityCheckDetailResponseSchema
>;

export const answerAvailabilityCheckBodySchema = z.object({
  shiftIds: z.array(idSchema),
  wholeDayDates: z.array(calendarDaySchema).optional(),
});

export const answerConflictResponseSchema = z.object({
  error: z.enum([
    // The Active Church hook's refusal, sent before the handler runs.
    'ACTIVE_CHURCH_SELECTION_REQUIRED',
    'SHIFT_PUBLISHED',
    'ILLEGAL_STATE_TRANSITION',
    'CROSS_MINISTRY_SCOPE',
  ]),
  message: z.string(),
  shiftIds: z.array(z.string()).optional(),
});

const dashboardAssignmentItemSchema = z.object({
  assignmentId: z.string(),
  eventTimeBlockId: z.string(),
  shiftId: z.string(),
  participationId: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  sectorName: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  status: z.enum(['pending']),
  timingState: z.enum(['in_progress', 'upcoming']),
  swapRequested: z.boolean(),
  replacing: z.boolean(),
});
type DashboardAssignmentItemResponse = z.infer<
  typeof dashboardAssignmentItemSchema
>;
type DashboardUpcomingAssignmentResponse = z.infer<
  typeof dashboardUpcomingAssignmentSchema
>;

const dashboardUpcomingAssignmentSchema = dashboardAssignmentItemSchema.extend({
  eventId: z.string(),
  eventTitle: z.string(),
  ministryId: z.string(),
  ministryName: z.string(),
});

const dashboardMonthShiftSchema = z.object({
  assignmentId: z.string(),
  eventTitle: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  roleName: z.string(),
  sectorName: z.string(),
});

const dashboardMinistryOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const dashboardResponseSchema = z.object({
  upcomingAssignments: z.array(dashboardUpcomingAssignmentSchema),
  nextAssignment: dashboardUpcomingAssignmentSchema.nullable(),
  unreadNotificationCount: z.number(),
  notificationPreview: z.array(memberNotificationResponseSchema),
  defaultMinistryId: z.string().optional(),
  ministryOptions: z.array(dashboardMinistryOptionSchema),
  servingHistory: z.array(
    z.object({
      month: calendarDaySchema,
      served: z.number(),
      shifts: z.array(dashboardMonthShiftSchema),
    }),
  ),
  scheduledByMonth: z.array(
    z.object({
      month: calendarDaySchema,
      shifts: z.array(dashboardMonthShiftSchema),
    }),
  ),
});
export type DashboardResponse = z.infer<typeof dashboardResponseSchema>;

export const volunteerScheduleQuerystringSchema = z.object({
  search: z.string().trim().min(1).max(200).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  ministryId: ministryIdSchema.optional(),
});

const volunteerScheduleAssignmentSchema = z.object({
  assignmentId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  shiftId: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  ministryId: z.string(),
  ministryName: z.string(),
  sectorName: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  status: z.enum(['pending']),
  cancelled: z.boolean(),
  swapRequested: z.boolean(),
  replacing: z.boolean(),
});

export const volunteerScheduleResponseSchema = z.object({
  assignments: z.array(volunteerScheduleAssignmentSchema),
  schedules: z.array(
    z.object({
      ministryId: z.string(),
      ministryName: z.string(),
      cycleId: z.string(),
      cycleName: z.string(),
    }),
  ),
  /** Over the listed Assignments; `thisMonth` uses the Church Timezone. */
  counts: z.object({
    upcoming: z.number().int().nonnegative(),
    thisMonth: z.number().int().nonnegative(),
    openSwaps: z.number().int().nonnegative(),
  }),
  next: volunteerScheduleAssignmentSchema.nullable(),
  options: z.object({
    months: z.array(z.string()),
    ministries: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});

const ministryScheduleEventResponseSchema = z.object({
  eventId: z.string(),
  title: z.string(),
  start: instantSchema,
  end: instantSchema,
  cancelled: z.boolean(),
  assignmentCount: z.number(),
  rows: z.array(
    z.object({
      shiftId: z.string(),
      sectorId: z.string(),
      shiftLabel: z.string().nullable(),
      shiftStart: instantSchema,
      shiftEnd: instantSchema,
      sectorName: z.string(),
      roleName: z.string(),
      cancelled: z.boolean(),
      volunteerDisplayName: z.string().optional(),
      isYou: z.boolean(),
      assignmentId: z.string().optional(),
    }),
  ),
});
type MinistryScheduleEventResponse = z.infer<
  typeof ministryScheduleEventResponseSchema
>;

export const ministryScheduleResponseSchema = z.object({
  ministryId: z.string(),
  ministryName: z.string(),
  cycleId: z.string(),
  cycleName: z.string(),
  published: z.boolean(),
  events: z.array(ministryScheduleEventResponseSchema),
  counts: z.object({
    yourShifts: z.number().int(),
    events: z.number().int(),
    openPlaces: z.number().int(),
    people: z.number().int(),
  }),
  options: z.object({
    dates: z.array(
      z.object({
        eventId: z.string(),
        title: z.string(),
        start: instantSchema,
      }),
    ),
    sectors: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});
export type MinistryScheduleResponse = z.infer<
  typeof ministryScheduleResponseSchema
>;

export const assignmentDetailResponseSchema = z.object({
  assignmentId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  startTime: instantSchema,
  endTime: instantSchema,
  cycleId: z.string(),
  ministryId: z.string(),
  ministryName: z.string(),
  sectorName: z.string(),
  roleName: z.string(),
  leaderName: z.string().nullable(),
  roster: z.array(
    z.object({
      sectorName: z.string(),
      roleName: z.string(),
      people: z.array(z.object({ name: z.string(), isYou: z.boolean() })),
      openCount: z.number(),
    }),
  ),
  leftSchedule: z.boolean(),
  swapRequest: z
    .object({
      id: z.string(),
      status: z.enum(['open', 'withdrawn', 'covered', 'kept', 'expired']),
      note: z.string().nullable(),
      reply: z.string().nullable(),
      raisedAt: instantSchema,
      keptAt: instantSchema.nullable(),
      lookingLeaderName: z.string().nullable(),
    })
    .nullable(),
  // A cover put the caller in as the Replacement; never who asked or why.
  replacing: z
    .object({
      arrangedByName: z.string().nullable(),
      message: z.string().nullable(),
    })
    .nullable(),
});
export type AssignmentDetailResponse = z.infer<
  typeof assignmentDetailResponseSchema
>;

const assignmentToResponse = assignmentMapper.toResponse;

function availabilityCheckSummaryToResponse(
  summary: VolunteerAvailabilityCheckSummary,
): AvailabilityCheckSummaryResponse {
  return {
    id: summary.id,
    cycleId: summary.cycleId,
    cycleName: summary.cycleName,
    ministryId: summary.ministryId,
    ministryName: summary.ministryName,
    state: summary.state,
    confirmedAt: summary.confirmedAt,
    answerBy: summary.answerBy,
    totalShiftCount: summary.totalShiftCount,
    unavailableShiftCount: summary.unavailableShiftCount,
  };
}

function availabilityCheckDetailToResponse(
  detail: VolunteerAvailabilityCheckDetail,
): AvailabilityCheckDetailResponse {
  return {
    id: detail.id,
    cycleId: detail.cycleId,
    cycleName: detail.cycleName,
    ministryId: detail.ministryId,
    ministryName: detail.ministryName,
    state: detail.state,
    confirmedAt: detail.confirmedAt,
    answerBy: detail.answerBy,
    readOnly: detail.readOnly,
    days: detail.days.map((day) => ({
      date: day.date,
      state: day.state,
      shifts: day.shifts.map((shift) => ({
        shiftId: shift.shiftId,
        eventId: shift.eventId,
        eventTitle: shift.eventTitle,
        startTime: shift.startTime,
        endTime: shift.endTime,
        label: shift.label,
        available: shift.available,
        published: shift.published,
        assigned: shift.assigned,
        answerable: shift.answerable,
      })),
    })),
    counts: detail.counts,
  };
}

function dashboardAssignmentItemToResponse(
  item: DashboardAssignmentItem,
): DashboardAssignmentItemResponse {
  return {
    assignmentId: item.assignmentId,
    eventTimeBlockId: item.eventTimeBlockId,
    shiftId: item.shiftId,
    participationId: item.participationId,
    roleId: item.roleId,
    roleName: item.roleName,
    sectorName: item.sectorName,
    startTime: parseInstant({ value: item.startTime }),
    endTime: parseInstant({ value: item.endTime }),
    status: item.status,
    timingState: item.timingState,
    swapRequested: item.swapRequested,
    replacing: item.replacing,
  };
}

function dashboardUpcomingAssignmentToResponse(
  item: DashboardUpcomingAssignment,
): DashboardUpcomingAssignmentResponse {
  return {
    ...dashboardAssignmentItemToResponse(item),
    eventId: item.eventId,
    eventTitle: item.eventTitle,
    ministryId: item.ministryId,
    ministryName: item.ministryName,
  };
}

function dashboardToResponse(dashboard: VolunteerDashboard): DashboardResponse {
  return {
    upcomingAssignments: dashboard.upcomingAssignments.map(
      dashboardUpcomingAssignmentToResponse,
    ),
    nextAssignment: dashboard.nextAssignment
      ? dashboardUpcomingAssignmentToResponse(dashboard.nextAssignment)
      : null,
    unreadNotificationCount: dashboard.unreadNotificationCount,
    notificationPreview: dashboard.notificationPreview.map(
      memberNotificationMapper.toResponse,
    ),
    defaultMinistryId: dashboard.defaultMinistryId,
    ministryOptions: dashboard.ministryOptions,
    servingHistory: dashboard.servingHistory,
    scheduledByMonth: dashboard.scheduledByMonth,
  };
}

function ministryScheduleEventToResponse(
  event: MinistryScheduleEvent,
): MinistryScheduleEventResponse {
  return {
    eventId: event.eventId,
    title: event.title,
    start: parseInstant({ value: event.start }),
    end: parseInstant({ value: event.end }),
    cancelled: event.cancelled,
    assignmentCount: event.assignmentCount,
    rows: event.rows.map((row) => ({
      ...row,
      shiftStart: parseInstant({ value: row.shiftStart }),
      shiftEnd: parseInstant({ value: row.shiftEnd }),
    })),
  };
}

function ministryScheduleToResponse(
  schedule: MinistrySchedule,
): MinistryScheduleResponse {
  return {
    ministryId: schedule.ministryId,
    ministryName: schedule.ministryName,
    cycleId: schedule.cycleId,
    cycleName: schedule.cycleName,
    published: schedule.published,
    events: schedule.events.map(ministryScheduleEventToResponse),
    counts: schedule.counts,
    options: {
      dates: schedule.options.dates.map((date) => ({
        ...date,
        start: parseInstant({ value: date.start }),
      })),
      sectors: schedule.options.sectors,
    },
  };
}

interface AvailabilityCheckPageResponseInput {
  summaries: VolunteerAvailabilityCheckSummary[];
  counts: VolunteerAvailabilityCheckStateCounts;
}

export const volunteerMapper = {
  dashboardToResponse,
  ministryScheduleToResponse,
  /** The rows only: `counts` cover every state, so the route reads them. */
  availabilityCheckListToResponse(
    summaries: VolunteerAvailabilityCheckSummary[],
  ) {
    return { checks: summaries.map(availabilityCheckSummaryToResponse) };
  },
  /** The listed checks with the counts of every state. */
  availabilityCheckPageToResponse({
    summaries,
    counts,
  }: AvailabilityCheckPageResponseInput) {
    return {
      ...volunteerMapper.availabilityCheckListToResponse(summaries),
      counts,
    };
  },
  availabilityCheckDetailToResponse,
  assignmentToResponse,
};

export const availabilityCheckParamsSchema = z.object({
  checkId: availabilityCheckIdSchema,
});
