import {
  grantMinistryLeader,
  ministryMembership,
  ministryMembershipRole,
  revokeMinistryLeader,
} from '@church/db';
import type {
  GrantMinistryMembershipRolesInput,
  InsertMinistryMembershipInput,
  SaveMinistryLevelInput,
} from './ministry-grant.types';

/**
 * Makes the person's grant say this level, whatever it said before. Only with
 * their Ministry Membership locked, or written in this transaction.
 */
export async function saveMinistryLevel({
  ministryAccessLevel,
  ministryId,
  ...person
}: SaveMinistryLevelInput): Promise<void> {
  if (ministryAccessLevel === 'leader') {
    await grantMinistryLeader({ ...person, ministryId });
  } else {
    await revokeMinistryLeader({ ...person, ministryIds: [ministryId] });
  }
}

/**
 * Shared by checkpoint-three redemption (`DrizzleRedemptionRepository`),
 * Volunteer Transfer (`DrizzleVolunteerTransferRepository`) and a direct add —
 * each makes a fresh `ministry_membership` row and the grant its level asks
 * for. A volunteer's removes a leftover grant, which would count again with it.
 */
export async function insertMinistryMembership({
  db,
  churchId,
  ministryId,
  volunteerId,
  userId,
  ministryAccessLevel,
  undo,
}: InsertMinistryMembershipInput): Promise<string> {
  const [membership] = await db
    .insert(ministryMembership)
    .values({ churchId, ministryId, volunteerId, ...undo })
    .returning({ id: ministryMembership.id });
  if (!membership) throw new Error('Ministry membership insert failed');
  await saveMinistryLevel({
    db,
    churchId,
    ministryId,
    userId,
    ministryAccessLevel,
  });
  return membership.id;
}

/** Grants the invitation's Role qualifications; a no-op for an empty list. */
export async function grantMinistryMembershipRoles({
  db,
  churchId,
  ministryMembershipId,
  roleIds,
}: GrantMinistryMembershipRolesInput): Promise<void> {
  if (roleIds.length === 0) return;
  await db
    .insert(ministryMembershipRole)
    .values(
      roleIds.map((roleId) => ({ churchId, ministryMembershipId, roleId })),
    )
    .onConflictDoNothing();
}
