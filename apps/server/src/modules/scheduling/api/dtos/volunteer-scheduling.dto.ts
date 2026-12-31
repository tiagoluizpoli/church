import { calendarDaySchema, instantSchema, parseInstant } from '@lunalabs/time';
import { z } from 'zod';
import type {
  MinistrySchedule,
  MinistryScheduleEvent,
  VolunteerAvailabilityCheckDetail,
  VolunteerAvailabilityCheckStateCounts,
  VolunteerAvailabilityCheckSummary,
} from '../../domain/contracts/application/volunteer-manager';
import { AVAILABILITY_CHECK_STATE_OPTIONS } from '../../domain/entities/availability-check';
import {
  type AssignmentResponse,
  assignmentMapper,
  assignmentResponseSchema,
} from './assignment.dto';
import { availabilityCheckIdSchema } from './scheduling-id.dto';
import { idSchema, ministryIdSchema } from '@/modules/core/api/dtos/id.dto';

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
  /** Shifts that still take an answer; 0 once nothing can be changed. */
  openShiftCount: z.number(),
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
  arrivalTime: instantSchema.nullable(),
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
      /** Absent for an open place; null for one a deleted account fills. */
      volunteerDisplayName: z.string().nullable().optional(),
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
  arrivalTime: instantSchema.nullable(),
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
      people: z.array(
        // A null name: a Person who deleted their account fills the place.
        z.object({
          name: z.string().nullable(),
          isYou: z.boolean(),
          photoUrl: z.string().nullable(),
        }),
      ),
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
    openShiftCount: summary.openShiftCount,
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

export const volunteerSchedulingMapper = {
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
      ...volunteerSchedulingMapper.availabilityCheckListToResponse(summaries),
      counts,
    };
  },
  availabilityCheckDetailToResponse,
  assignmentToResponse,
};

export const availabilityCheckParamsSchema = z.object({
  checkId: availabilityCheckIdSchema,
});
