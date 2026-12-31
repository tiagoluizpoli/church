import type { ChurchAccessLevel } from '../authority/types';
import type { ChurchId } from '../branded-ids/church-id';
import type { ChurchInvitationId } from '../branded-ids/church-invitation-id';
import type { MinistryInvitationId } from '../branded-ids/ministry-invitation-id';
import type { MinistryAccessLevel } from './ministry-membership';

/** One Ministry half of a paired Church Invitation. */
export interface PublicRedemptionMinistry {
  ministryInvitationId: MinistryInvitationId;
  ministryName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
}

export interface PublicRedemptionPreview {
  churchId: ChurchId;
  churchInvitationId: ChurchInvitationId;
  email: string;
  churchName: string;
  churchAccessLevel: ChurchAccessLevel;
  /** Null once they deleted their account or left, and for the Platform Operator, who is in no Church. */
  inviterName: string | null;
  expiresAt: Date;
  /** Every still-pending Ministry half, newest first; empty for a plain Church Invitation. */
  ministries: PublicRedemptionMinistry[];
}
