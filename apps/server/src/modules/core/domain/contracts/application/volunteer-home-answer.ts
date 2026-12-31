import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type {
  DashboardMinistryOption,
  VolunteerDashboard,
} from './volunteer-home-manager';

export interface VolunteerHomeAnswerInput {
  userId: UserId;
  volunteerId: VolunteerId;
  churchId: ChurchId;
  /** The Volunteer's Ministries, as Core lists them in `ministryOptions`. */
  ministries: DashboardMinistryOption[];
}

/** The Home fields a Module answers; one it leaves out reads as empty. */
export type VolunteerHomeAnswerPart = Partial<
  Pick<
    VolunteerDashboard,
    | 'nextAssignment'
    | 'upcomingAssignments'
    | 'servingHistory'
    | 'scheduledByMonth'
  >
>;

/**
 * The Home extension point (ADR-0022): Core's Home manager asks each Module
 * that is on for its part of the Volunteer dashboard.
 */
export interface IVolunteerHomeAnswer {
  /** The Module that answers; off, it is never asked. */
  readonly module: string;
  answer(input: VolunteerHomeAnswerInput): Promise<VolunteerHomeAnswerPart>;
}
