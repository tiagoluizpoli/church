import type { SetMinistryRoles409 } from '@/infrastructure/api/churchAPI.schemas';

export type UpcomingAssignment = Extract<
  SetMinistryRoles409,
  { assignments: unknown }
>['assignments'][number];

export interface UpcomingAssignmentsAlertProps {
  assignments: UpcomingAssignment[];
  /** Defaults to the removed-Role wording. */
  title?: string;
  /** The title while Scheduling is off, which names Events instead. */
  offTitle?: string;
}

export interface BlockingEventsAlertProps {
  assignments: UpcomingAssignment[];
  title: string;
}
