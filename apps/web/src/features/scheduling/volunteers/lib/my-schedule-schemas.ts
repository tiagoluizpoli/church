import { z } from 'zod';
import type {
  CachedAssignmentDetail,
  CachedMySchedule,
} from './my-schedule-schemas.types';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';

// Readers of the list's stored copy import its type from here.
export type { CachedMySchedule } from './my-schedule-schemas.types';

/** Runtime narrowing for stored copies of the reads; `satisfies` keeps them tied to the generated types. */
const assignmentSchema = z.object({
  assignmentId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  shiftId: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  // Absent in copies stored before the arrival time existed.
  arrivalTime: z.string().nullable().default(null),
  ministryId: z.string(),
  ministryName: z.string(),
  sectorName: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  status: z.enum(['pending']),
  // Absent in copies stored before the flags existed.
  cancelled: z.boolean().default(false),
  swapRequested: z.boolean().default(false),
  replacing: z.boolean().default(false),
});

const scheduleSummarySchema = z.object({
  ministryId: z.string(),
  ministryName: z.string(),
  cycleId: z.string(),
  cycleName: z.string(),
});

export const cachedMyScheduleSchema = z.object({
  assignments: z.array(assignmentSchema),
  schedules: z.array(scheduleSummarySchema),
  // Absent in copies stored before the header counts existed.
  counts: z
    .object({
      upcoming: z.number(),
      thisMonth: z.number(),
      openSwaps: z.number(),
    })
    .optional(),
  // Absent in copies stored before the filters existed.
  next: assignmentSchema.nullable().optional(),
  options: z
    .object({
      months: z.array(z.string()),
      ministries: z.array(z.object({ id: z.string(), name: z.string() })),
    })
    .optional(),
  fetchedAt: z.string(),
}) satisfies z.ZodType<CachedMySchedule>;

const ministryRowSchema = z.object({
  shiftId: z.string(),
  // Absent from a copy cached before rows named their Sector.
  sectorId: z.string().default(''),
  shiftLabel: z.string().nullable(),
  shiftStart: z.string(),
  shiftEnd: z.string(),
  sectorName: z.string(),
  roleName: z.string(),
  cancelled: z.boolean().default(false),
  // Null: a Person who deleted their account fills the place. Absent: open.
  volunteerDisplayName: z.string().nullable().optional(),
  // Absent from a copy cached before rows said whose they are.
  isYou: z.boolean().default(false),
  assignmentId: z.string().optional(),
});

export const cachedMinistryScheduleSchema = z.object({
  ministryId: z.string(),
  ministryName: z.string(),
  cycleId: z.string(),
  cycleName: z.string(),
  published: z.boolean(),
  events: z.array(
    z.object({
      eventId: z.string(),
      title: z.string(),
      start: z.string(),
      end: z.string(),
      cancelled: z.boolean().default(false),
      assignmentCount: z.number(),
      rows: z.array(ministryRowSchema),
    }),
  ),
  // A copy cached before the read counted shows zeros until it refreshes.
  counts: z
    .object({
      yourShifts: z.number(),
      events: z.number(),
      openPlaces: z.number(),
      people: z.number(),
    })
    .default({ yourShifts: 0, events: 0, openPlaces: 0, people: 0 }),
  options: z
    .object({
      dates: z.array(
        z.object({ eventId: z.string(), title: z.string(), start: z.string() }),
      ),
      sectors: z.array(z.object({ id: z.string(), name: z.string() })),
    })
    .default({ dates: [], sectors: [] }),
}) satisfies z.ZodType<GetMinistrySchedule200>;

export const cachedAssignmentDetailSchema = z.object({
  assignmentId: z.string(),
  eventId: z.string(),
  eventTitle: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  // Absent in copies stored before the arrival time existed.
  arrivalTime: z.string().nullable().default(null),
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
      // A null name: a Person who deleted their account fills the place.
      people: z.array(
        z.object({
          name: z.string().nullable(),
          isYou: z.boolean(),
          // Absent in copies stored before the field existed.
          photoUrl: z.string().nullable().default(null),
        }),
      ),
      openCount: z.number(),
    }),
  ),
  // Absent in copies stored before the field existed.
  leftSchedule: z.boolean().default(false),
  swapRequest: z
    .object({
      id: z.string(),
      status: z.enum(['open', 'withdrawn', 'covered', 'kept', 'expired']),
      note: z.string().nullable(),
      reply: z.string().nullable(),
      raisedAt: z.string(),
      // Absent in copies stored before the field existed.
      keptAt: z.string().nullable().default(null),
      // Absent in copies stored before the field existed.
      lookingLeaderName: z.string().nullable().default(null),
    })
    .nullable(),
  // Absent in copies stored before the field existed.
  replacing: z
    .object({
      arrangedByName: z.string().nullable(),
      message: z.string().nullable(),
    })
    .nullable()
    .default(null),
  fetchedAt: z.string(),
}) satisfies z.ZodType<CachedAssignmentDetail>;
