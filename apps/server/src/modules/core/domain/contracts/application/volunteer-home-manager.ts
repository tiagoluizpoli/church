import type { CalendarDay, Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type {
  Notification,
  NotificationOwner,
} from '../../entities/notification';
import type { ModulesOn } from '../../module-state.types';
import type { IInboxPageRewording } from './notification-kind-registry';
import type { IVolunteerHomeAnswer } from './volunteer-home-answer';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { NotificationRepository } from '@/modules/core/domain/contracts/infrastructure/notification.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';

export interface DashboardAssignmentItem {
  assignmentId: string;
  eventTimeBlockId: string;
  shiftId: string;
  participationId: string;
  roleId: string;
  roleName: string;
  sectorName: string;
  startTime: string;
  endTime: string;
  /** When to arrive: on the Ministry's first Shift in its block, Prep time before its start; null otherwise. */
  arrivalTime: Instant | null;
  status: 'pending';
  timingState: 'in_progress' | 'upcoming';
  /** An open Swap request is waiting on the Ministry leader. */
  swapRequested: boolean;
  /** A cover put the caller in as the Replacement. */
  replacing: boolean;
}

export interface DashboardMinistryOption {
  id: string;
  name: string;
}

/** An upcoming Shift of the volunteer's, with its Event and Ministry. */
export interface DashboardUpcomingAssignment extends DashboardAssignmentItem {
  eventId: string;
  eventTitle: string;
  ministryId: string;
  ministryName: string;
}

/** A Shift as a month's detail lists it. */
export interface DashboardMonthShift {
  assignmentId: string;
  eventTitle: string;
  startTime: Instant;
  endTime: Instant;
  roleName: string;
  sectorName: string;
}

/** Published Assignments whose Shift starts in one Church month. */
export interface DashboardServingMonth {
  /** First day of the month. */
  month: CalendarDay;
  served: number;
  /** The served shifts behind the count, earliest first. */
  shifts: DashboardMonthShift[];
}

/** Shifts still ahead in one Church month. */
export interface DashboardScheduledMonth {
  /** First day of the month. */
  month: CalendarDay;
  /** Earliest first. */
  shifts: DashboardMonthShift[];
}

export interface VolunteerDashboard {
  nextAssignment: DashboardUpcomingAssignment | null;
  /** The first upcoming Shifts (capped), earliest first; the next one included. */
  upcomingAssignments: DashboardUpcomingAssignment[];
  unreadNotificationCount: number;
  /** The caller's own latest member Notifications (User + Active Church). */
  notificationPreview: Notification[];
  defaultMinistryId?: string;
  ministryOptions: DashboardMinistryOption[];
  /** The latest months up to the Church's current one, oldest first. */
  servingHistory: DashboardServingMonth[];
  /** Every month from the current one holding a Shift not yet started, oldest first. */
  scheduledByMonth: DashboardScheduledMonth[];
}

export interface GetDashboardInput {
  userId: UserId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
  modulesOn: ModulesOn;
}

export interface IVolunteerHomeManager {
  getDashboard(input: GetDashboardInput): Promise<VolunteerDashboard>;
}

export interface DbVolunteerHomeManagerDependencies {
  volunteerRepo: VolunteerRepository;
  ministryRepo: MinistryRepository;
  notificationRepo: NotificationRepository;
  /** Each Module's rewording of its stored notices, applied to the preview. */
  notificationKinds: IInboxPageRewording<NotificationOwner>;
  /** Every Module's part of the Home dashboard. */
  homeAnswers: IVolunteerHomeAnswer[];
}
