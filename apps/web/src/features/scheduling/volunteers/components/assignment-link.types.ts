import type { GetPublishedVolunteerSchedule200AssignmentsItem as ScheduleAssignment } from '@/infrastructure/api/churchAPI.schemas';

export interface AssignmentInput {
  assignment: ScheduleAssignment;
}

export interface AssignmentInZoneInput extends AssignmentInput {
  timeZone: string;
}

export interface AssignmentRoleLineInput extends AssignmentInput {
  /** True when the Volunteer serves in more than one Ministry. */
  showMinistry: boolean;
}
