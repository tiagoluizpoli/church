import { z } from 'zod';
import type { GetVolunteerDashboard200 } from '@/infrastructure/api/churchAPI.schemas';

/** The parts of the volunteer dashboard Home renders; only these are kept on the device. */
export type HomeDashboard = Pick<
  GetVolunteerDashboard200,
  | 'nextAssignment'
  | 'upcomingAssignments'
  | 'servingHistory'
  | 'scheduledByMonth'
  | 'ministryOptions'
>;

export const HOME_DASHBOARD_CACHE_KEY = 'home-dashboard';

const upcomingSchema = z.object({
  assignmentId: z.string(),
  eventTimeBlockId: z.string(),
  shiftId: z.string(),
  participationId: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  sectorName: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  // Absent in copies stored before the arrival time existed.
  arrivalTime: z.string().nullable().default(null),
  status: z.enum(['pending']),
  timingState: z.enum(['in_progress', 'upcoming']),
  swapRequested: z.boolean(),
  // Absent in copies stored before the field existed.
  replacing: z.boolean().default(false),
  eventId: z.string(),
  eventTitle: z.string(),
  ministryId: z.string(),
  ministryName: z.string(),
});

const monthShiftsSchema = z.array(
  z.object({
    assignmentId: z.string(),
    eventTitle: z.string(),
    startTime: z.string(),
    endTime: z.string(),
    roleName: z.string(),
    sectorName: z.string(),
  }),
);

/** Stored text is untrusted: a copy that fails this (an older shape too) is dropped and Home fetches as usual. */
export const cachedHomeDashboardSchema = z.object({
  nextAssignment: upcomingSchema.nullable(),
  upcomingAssignments: z.array(upcomingSchema),
  servingHistory: z.array(
    z.object({
      month: z.string(),
      served: z.number(),
      shifts: monthShiftsSchema,
    }),
  ),
  scheduledByMonth: z.array(
    z.object({ month: z.string(), shifts: monthShiftsSchema }),
  ),
  ministryOptions: z.array(z.object({ id: z.string(), name: z.string() })),
}) satisfies z.ZodType<HomeDashboard>;

export function pickHomeDashboard({
  nextAssignment,
  upcomingAssignments,
  servingHistory,
  scheduledByMonth,
  ministryOptions,
}: GetVolunteerDashboard200): HomeDashboard {
  return {
    nextAssignment,
    upcomingAssignments,
    servingHistory,
    scheduledByMonth,
    ministryOptions,
  };
}
