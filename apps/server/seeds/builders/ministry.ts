import {
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministrySchedulingSettings,
  role,
  sector,
  team,
} from '@church/db';
import type { SeedWriter } from '../recipe';
import { deriveSeedId } from './derived-id';
import { requireInsertedRow } from './require-inserted-row';

export type SeededMinistry = typeof ministry.$inferSelect;
export type SeededTeam = typeof team.$inferSelect;
export type SeededRole = typeof role.$inferSelect;
export type SeededMinistryInvitation = typeof ministryInvitation.$inferSelect;
export type SeededSector = typeof sector.$inferSelect;

export interface BuildMinistryInput {
  db: SeedWriter;
  churchId: string;
  id?: string;
  name: string;
  /** Scheduling's `defaultDirection`; `all_out` when left out. */
  defaultDirection?: (typeof ministrySchedulingSettings.$inferInsert)['defaultDirection'];
  /** When a stop of serving Scheduling was asked for; left out, the Ministry serves it. */
  schedulingStopRequestedAt?: Date;
}

export async function buildMinistry({
  db,
  churchId,
  id,
  name,
  defaultDirection,
  schedulingStopRequestedAt,
}: BuildMinistryInput): Promise<SeededMinistry> {
  const built = requireInsertedRow({
    rows: await db.insert(ministry).values({ id, churchId, name }).returning(),
    description: `Ministry ${name}`,
  });
  // Every Ministry has Scheduling's part, as Ministry creation writes it.
  await db.insert(ministrySchedulingSettings).values({
    ministryId: built.id,
    churchId,
    defaultDirection,
    stopRequestedAt: schedulingStopRequestedAt,
  });
  return built;
}

export interface BuildMinistryChildInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  id?: string;
  name: string;
}

export async function buildTeam({
  db,
  churchId,
  ministryId,
  id,
  name,
}: BuildMinistryChildInput): Promise<SeededTeam> {
  return requireInsertedRow({
    rows: await db
      .insert(team)
      .values({ id, churchId, ministryId, name })
      .returning(),
    description: `Team ${name}`,
  });
}

export async function buildRole({
  db,
  churchId,
  ministryId,
  id,
  name,
}: BuildMinistryChildInput): Promise<SeededRole> {
  return requireInsertedRow({
    rows: await db
      .insert(role)
      .values({ id, churchId, ministryId, name })
      .returning(),
    description: `Role ${name}`,
  });
}

export async function buildSector({
  db,
  churchId,
  ministryId,
  id,
  name,
}: BuildMinistryChildInput): Promise<SeededSector> {
  return requireInsertedRow({
    rows: await db
      .insert(sector)
      .values({ id, churchId, ministryId, name })
      .returning(),
    description: `Sector ${name}`,
  });
}

export interface BuildMinistryInvitationInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  /** An existing Church Member's address; set this or `churchInvitationId`. */
  inviteeUserId?: string;
  /** The paired Church Invitation of someone outside the Church (ADR-0019). */
  churchInvitationId?: string;
  inviterId: string;
  expiresAt: Date;
  ministryAccessLevel?: SeededMinistryInvitation['ministryAccessLevel'];
  status?: SeededMinistryInvitation['status'];
  id?: string;
  createdAt?: Date;
  /** When it was accepted; pair it with `status: 'accepted'`. */
  acceptedAt?: Date;
  /** The Roles it grants on acceptance. */
  roleIds?: string[];
  /** Revocation facts; pair them with `status: 'canceled'`. */
  canceledAt?: Date;
  canceledById?: string;
  cancelReason?: SeededMinistryInvitation['cancelReason'];
  /** When it was declined; pair it with `status: 'rejected'`. */
  declinedAt?: Date;
}

export async function buildMinistryInvitation({
  db,
  churchId,
  ministryId,
  inviteeUserId,
  churchInvitationId,
  inviterId,
  expiresAt,
  ministryAccessLevel = 'leader',
  status = 'pending',
  id,
  createdAt,
  acceptedAt,
  roleIds = [],
  canceledAt,
  canceledById,
  cancelReason,
  declinedAt,
}: BuildMinistryInvitationInput): Promise<SeededMinistryInvitation> {
  const invitation = requireInsertedRow({
    rows: await db
      .insert(ministryInvitation)
      .values({
        id,
        churchId,
        ministryId,
        inviteeUserId,
        churchInvitationId,
        ministryAccessLevel,
        status,
        inviterId,
        expiresAt,
        createdAt,
        updatedAt: acceptedAt ?? canceledAt ?? declinedAt ?? createdAt,
        acceptedAt,
        canceledAt,
        canceledById,
        cancelReason,
        declinedAt,
      })
      .returning(),
    description: `Ministry Invitation for ${inviteeUserId ?? churchInvitationId}`,
  });
  if (roleIds.length > 0) {
    await db.insert(ministryInvitationRole).values(
      roleIds.map((roleId) => ({
        id: deriveSeedId({
          kind: 'ministry-invitation-role',
          parentIds: [invitation.id, roleId],
        }),
        churchId,
        ministryInvitationId: invitation.id,
        roleId,
        createdAt,
      })),
    );
  }
  return invitation;
}
