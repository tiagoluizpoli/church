import { calendarDaySchema, instantSchema, parseInstant } from '@lunalabs/time';
import { z } from 'zod';
import type {
  DashboardAssignmentItem,
  DashboardUpcomingAssignment,
  VolunteerDashboard,
} from '../../domain/contracts/application/volunteer-home-manager';
import type { MemberNotificationSchemas } from './member-notification.dto';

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
  arrivalTime: instantSchema.nullable(),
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
    arrivalTime: item.arrivalTime,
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

export interface VolunteerDashboardSchemasInput {
  /** The inbox schemas, for the dashboard's notification preview. */
  memberNotifications: MemberNotificationSchemas;
}

/** The dashboard response schema and its mapper, around the inbox's notice schema. */
export function volunteerDashboardSchemas({
  memberNotifications,
}: VolunteerDashboardSchemasInput) {
  const { memberNotificationResponseSchema, memberNotificationMapper } =
    memberNotifications;

  const dashboardResponseSchema = z.object({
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
  type DashboardResponse = z.infer<typeof dashboardResponseSchema>;

  function dashboardToResponse(
    dashboard: VolunteerDashboard,
  ): DashboardResponse {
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

  return {
    dashboardResponseSchema,
    volunteerMapper: { dashboardToResponse },
  };
}

/** The dashboard schemas the volunteer controller builds once, in its constructor. */
export type VolunteerDashboardSchemas = ReturnType<
  typeof volunteerDashboardSchemas
>;
