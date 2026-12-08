import type { UpcomingAssignment } from '@/features/people/components/upcoming-assignments-alert.types';
import type { SetMinistryRoles409 } from '@/infrastructure/api/churchAPI.schemas';

/** What a refused Ministry Membership change shows in its dialog. */
export type MembershipFailure =
  | { kind: 'blocked'; assignments: UpcomingAssignment[] }
  | { kind: 'message'; message: string };

export interface MembershipRefusal {
  code: string;
  /** Present on `UPCOMING_ASSIGNMENTS`. */
  assignments?: UpcomingAssignment[];
}

/** The generated 409 of the three operations; only `UPCOMING_ASSIGNMENTS` carries blockers. */
export type RefusalBody = Partial<
  Extract<SetMinistryRoles409, { assignments: unknown }>
>;

export interface UseMembershipChangeInput {
  memberId: string;
}

export interface CloseIfStaleInput {
  code: string;
  close: () => void;
}
