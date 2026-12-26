import { fromDate } from '@lunalabs/time';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { MinistryInvitationId } from '../../domain/branded-ids/ministry-invitation-id';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { MinistryInvitationProps } from '../../domain/entities/ministry-invitation';
import { MinistryInvitation } from '../../domain/entities/ministry-invitation';
import type { MinistryAccessLevel } from '../../domain/entities/ministry-membership';
import type { MapMinistryInvitationInput } from './ministry-invitation.mapper.types';

export function mapMinistryInvitation({
  row,
  roleIds = [],
}: MapMinistryInvitationInput): MinistryInvitation {
  const props: MinistryInvitationProps = {
    churchId: row.churchId as ChurchId,
    ministryId: row.ministryId as MinistryId,
    inviteeUserId: row.inviteeUserId
      ? (row.inviteeUserId as UserId)
      : undefined,
    churchInvitationId: row.churchInvitationId ?? undefined,
    ministryAccessLevel: row.ministryAccessLevel as MinistryAccessLevel,
    status: row.status,
    inviterId: row.inviterId as UserId | null,
    expiresAt: fromDate({ date: row.expiresAt }),
    roleIds,
    lastResendAt: row.lastResendAt
      ? fromDate({ date: row.lastResendAt })
      : undefined,
    resendCount: row.resendCount,
    resendWindowStartedAt: row.resendWindowStartedAt
      ? fromDate({ date: row.resendWindowStartedAt })
      : undefined,
  };

  return new MinistryInvitation({
    props,
    id: row.id as MinistryInvitationId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}
