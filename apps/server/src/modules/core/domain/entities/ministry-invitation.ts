import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { MinistryInvitationId } from '../branded-ids/ministry-invitation-id';
import type { RoleId } from '../branded-ids/role-id';
import type { UserId } from '../branded-ids/user-id';
import type { MinistryAccessLevel } from './ministry-membership';

export const MINISTRY_INVITATION_STATUS_OPTIONS = [
  'pending',
  'accepted',
  'rejected',
  'canceled',
] as const;
export type MinistryInvitationStatus =
  (typeof MINISTRY_INVITATION_STATUS_OPTIONS)[number];

export interface MinistryInvitationProps {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** An existing Church Member. Exactly one of this and `churchInvitationId` is set. */
  inviteeUserId?: UserId;
  /** The chained Better Auth Church Invitation, for a recipient outside the Church. */
  churchInvitationId?: string;
  ministryAccessLevel: MinistryAccessLevel;
  status: MinistryInvitationStatus;
  /** Null once the sender deleted their account (spec #1545); it stays valid. */
  inviterId: UserId | null;
  expiresAt: Instant;
  /** Roles the invitee is invited to fill. Never authorization — a qualification. */
  roleIds: RoleId[];
  /** Resend cooldown/cap bookkeeping (§6.4) — undefined/0 until the first resend. */
  lastResendAt?: Instant;
  resendCount?: number;
  resendWindowStartedAt?: Instant;
}

/**
 * Targeted, never a bearer link: exactly one of `inviteeUserId` /
 * `churchInvitationId` is set, enforced by a database constraint rather than
 * here. There is deliberately no "expired" status — expiry is evaluated
 * lazily against `expiresAt` at read time (redemption's concern, not
 * minting's), matching Better Auth rather than diverging from it.
 */
export interface MinistryInvitationInput {
  props: LooseProps<MinistryInvitationProps>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class MinistryInvitation extends Entity<
  MinistryInvitationProps,
  MinistryInvitationId
> {
  constructor({ props, id, createdAt, updatedAt }: MinistryInvitationInput) {
    super({
      props: props as MinistryInvitationProps,
      id: id as MinistryInvitationId,
      createdAt,
      updatedAt,
    });
  }

  get churchId(): ChurchId {
    return this._props.churchId;
  }

  get ministryId(): MinistryId {
    return this._props.ministryId;
  }

  get inviteeUserId(): UserId | undefined {
    return this._props.inviteeUserId;
  }

  get churchInvitationId(): string | undefined {
    return this._props.churchInvitationId;
  }

  get ministryAccessLevel(): MinistryAccessLevel {
    return this._props.ministryAccessLevel;
  }

  get status(): MinistryInvitationStatus {
    return this._props.status;
  }

  get inviterId(): UserId | null {
    return this._props.inviterId;
  }

  get expiresAt(): Instant {
    return this._props.expiresAt;
  }

  get roleIds(): RoleId[] {
    return this._props.roleIds;
  }

  get lastResendAt(): Instant | undefined {
    return this._props.lastResendAt;
  }

  get resendCount(): number {
    return this._props.resendCount ?? 0;
  }

  get resendWindowStartedAt(): Instant | undefined {
    return this._props.resendWindowStartedAt;
  }

  /** Never a bearer link: a chained invitation has no invitee of its own yet. */
  get kind(): 'ministry-only' | 'chained' {
    return this._props.churchInvitationId ? 'chained' : 'ministry-only';
  }
}
