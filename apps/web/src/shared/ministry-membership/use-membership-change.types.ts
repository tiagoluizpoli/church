import type { SetMinistryRoles409 } from '@/infrastructure/api/churchAPI.schemas';

/** The generated 409 of the three operations; only `UPCOMING_ASSIGNMENTS` carries blockers. */
export type RefusalBody = Partial<
  Extract<SetMinistryRoles409, { assignments: unknown }>
>;

/** The blockers of an `UPCOMING_ASSIGNMENTS` refusal, as People's alert lists them. */
export type UpcomingAssignments = NonNullable<RefusalBody['assignments']>;

/** What a refused Ministry Membership change shows in its dialog. */
export type MembershipFailure =
  | { kind: 'blocked'; assignments: UpcomingAssignments }
  | { kind: 'message'; message: string };

export interface MembershipRefusal {
  code: string;
  /** Present on `UPCOMING_ASSIGNMENTS`. */
  assignments?: UpcomingAssignments;
}

export interface UseMembershipChangeInput {
  memberId: string;
}

export interface CloseIfStaleInput {
  code: string;
  close: () => void;
}
