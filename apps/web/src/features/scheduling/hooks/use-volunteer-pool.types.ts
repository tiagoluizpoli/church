import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

export type AvailabilityStatus =
  | 'available'
  | 'partial'
  | 'unanswered'
  | 'not_asked'
  | 'unavailable'
  | 'no_response';

export interface PoolVolunteer {
  volunteerId: string;
  volunteerName: string;
  /** The Account photo's address; absent or null shows the initials. */
  photoUrl?: string | null;
  status: AvailabilityStatus;
  conflictReason?: string;
  membership?: AssigneeMembership;
  /**
   * Role names this volunteer is qualified for, already resolved from ids so
   * the card stays presentational. Empty when the member has no qualifications.
   */
  qualifiedRoleNames?: string[];
  /**
   * ISO instant of this volunteer's most recent serving assignment, carried
   * straight off the wire. Absent when they have never served.
   */
  lastServedAt?: string;
}

interface PoolAssignment {
  /** Null for a place a deleted account holds (spec #1545). */
  volunteerId: string | null;
  roleId: string;
  status: string;
}

export interface VolunteerPoolItem extends PoolVolunteer {
  workloadCount: number;
}

export interface UseVolunteerPoolInput {
  volunteers: PoolVolunteer[];
  assignments: PoolAssignment[];
}
