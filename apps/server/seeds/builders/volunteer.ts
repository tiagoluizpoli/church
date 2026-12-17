import { randomUUID } from 'node:crypto';
import {
  grantMinistryLeader,
  ministryMembership,
  ministryMembershipRole,
  ministryMembershipTeam,
  volunteer,
} from '@church/db';
import { type Instant, toDate } from '@lunalabs/time';
import { inArray } from 'drizzle-orm';
import type { SeedWriter } from '../recipe';
import { deriveSeedId } from './derived-id';
import { buildUser, type SeededUser } from './identity';
import {
  requireInsertedRow,
  requireInsertedRows,
} from './require-inserted-row';

export type SeededVolunteer = typeof volunteer.$inferSelect;
export type SeededMinistryMembership = typeof ministryMembership.$inferSelect;
export type MinistryAccessLevel = 'leader' | 'volunteer';
export type TeamAccessLevel =
  (typeof ministryMembershipTeam.$inferSelect)['accessLevel'];

export interface BuildVolunteerInput {
  db: SeedWriter;
  churchId: string;
  userId: string;
  id?: string;
  /** Set to retire the profile: it keeps its Church but stops being active. */
  leftAt?: Instant;
}

/** The User's Volunteer profile in `churchId`: active unless `leftAt` retires it. */
export async function buildVolunteer({
  db,
  churchId,
  ...profile
}: BuildVolunteerInput): Promise<SeededVolunteer> {
  const [seeded] = await buildVolunteers({
    db,
    churchId,
    volunteers: [profile],
  });
  return requireInsertedRow({
    rows: seeded ? [seeded] : [],
    description: `Volunteer for User ${profile.userId}`,
  });
}

/** One Volunteer profile of a set, without the writer and Church they share. */
export type VolunteerSeed = Omit<BuildVolunteerInput, 'db' | 'churchId'>;

export interface BuildVolunteersInput {
  db: SeedWriter;
  churchId: string;
  volunteers: readonly VolunteerSeed[];
}

/** Volunteer profiles in one statement, returned in the order given. */
export async function buildVolunteers({
  db,
  churchId,
  volunteers,
}: BuildVolunteersInput): Promise<SeededVolunteer[]> {
  if (volunteers.length === 0) return [];
  return requireInsertedRows({
    rows: await db
      .insert(volunteer)
      .values(
        volunteers.map(({ id, userId, leftAt }) => ({
          id,
          churchId,
          userId,
          status: 'active' as const,
          leftAt:
            leftAt === undefined ? undefined : toDate({ instant: leftAt }),
        })),
      )
      .returning(),
    expected: volunteers.length,
    description: 'Volunteers',
  });
}

export interface SeedTeamMembership {
  teamId: string;
  accessLevel: TeamAccessLevel;
}

export interface BuildMinistryMembershipInput {
  db: SeedWriter;
  churchId: string;
  volunteerId: string;
  ministryId: string;
  id?: string;
  /** `leader` gives the person a grant too, while the membership is active. */
  ministryAccessLevel: MinistryAccessLevel;
  /** Active unless a fixture needs an inactive Ministry Membership. */
  status?: SeededMinistryMembership['status'];
  /** When an ended membership left; pair it with `status: 'inactive'`. */
  leftAt?: Instant;
  /** Role qualifications — explicit grants; membership alone qualifies for nothing. */
  roleIds: string[];
  /** Parked Team data (BL-033); dev seeds no longer create it. */
  teams?: SeedTeamMembership[];
}

/** A Ministry Membership with its Role qualifications and Team Memberships. */
export async function buildMinistryMembership({
  db,
  churchId,
  ...seed
}: BuildMinistryMembershipInput): Promise<SeededMinistryMembership> {
  const [membership] = await buildMinistryMemberships({
    db,
    churchId,
    memberships: [seed],
  });
  return requireInsertedRow({
    rows: membership ? [membership] : [],
    description: `Ministry Membership ${seed.id}`,
  });
}

/** One Ministry Membership of a set, without the writer and Church they share. */
export type MinistryMembershipSeed = Omit<
  BuildMinistryMembershipInput,
  'db' | 'churchId'
>;

export interface BuildMinistryMembershipsInput {
  db: SeedWriter;
  churchId: string;
  memberships: readonly MinistryMembershipSeed[];
}

/**
 * Ministry Memberships with their Role qualifications and Team Memberships,
 * in at most three statements, and a grant for each leader among them,
 * returned in the order given.
 */
export async function buildMinistryMemberships({
  db,
  churchId,
  memberships,
}: BuildMinistryMembershipsInput): Promise<SeededMinistryMembership[]> {
  if (memberships.length === 0) return [];
  // Ids decided here, so Roles and Teams never depend on the returned order.
  const planned = memberships.map((seed) => ({
    ...seed,
    id: seed.id ?? randomUUID(),
  }));
  const seeded = requireInsertedRows({
    rows: await db
      .insert(ministryMembership)
      .values(
        planned.map((seed) => ({
          id: seed.id,
          churchId,
          volunteerId: seed.volunteerId,
          ministryId: seed.ministryId,
          status: seed.status ?? 'active',
          leftAt: seed.leftAt && toDate({ instant: seed.leftAt }),
        })),
      )
      .returning(),
    expected: memberships.length,
    description: 'Ministry Memberships',
  });

  await grantLeaders({
    db,
    churchId,
    leaders: planned.filter(
      ({ ministryAccessLevel, status = 'active' }) =>
        ministryAccessLevel === 'leader' && status === 'active',
    ),
  });

  const roleRows = planned.flatMap((seed) =>
    seed.roleIds.map((roleId) => ({
      id: deriveSeedId({
        kind: 'ministry-membership-role',
        parentIds: [seed.id, roleId],
      }),
      churchId,
      ministryMembershipId: seed.id,
      roleId,
    })),
  );
  if (roleRows.length > 0) {
    await db.insert(ministryMembershipRole).values(roleRows);
  }

  const teamRows = planned.flatMap((seed) =>
    (seed.teams ?? []).map((teamMembership) => ({
      id: deriveSeedId({
        kind: 'ministry-membership-team',
        parentIds: [seed.id, teamMembership.teamId],
      }),
      churchId,
      ministryMembershipId: seed.id,
      teamId: teamMembership.teamId,
      accessLevel: teamMembership.accessLevel,
    })),
  );
  if (teamRows.length > 0) {
    await db.insert(ministryMembershipTeam).values(teamRows);
  }

  return seeded;
}

interface GrantLeadersInput {
  db: SeedWriter;
  churchId: string;
  leaders: readonly Pick<
    MinistryMembershipSeed,
    'volunteerId' | 'ministryId'
  >[];
}

/** One grant each, with an id of its own, so a reload writes the same row. */
async function grantLeaders({
  db,
  churchId,
  leaders,
}: GrantLeadersInput): Promise<void> {
  if (leaders.length === 0) return;
  const profiles = await db
    .select({ id: volunteer.id, userId: volunteer.userId })
    .from(volunteer)
    .where(
      inArray(
        volunteer.id,
        leaders.map(({ volunteerId }) => volunteerId),
      ),
    );
  const userIdOf = new Map(profiles.map(({ id, userId }) => [id, userId]));
  for (const { volunteerId, ministryId } of leaders) {
    const userId = userIdOf.get(volunteerId);
    if (!userId) throw new Error(`No Volunteer ${volunteerId} to make leader`);
    await grantMinistryLeader({
      db,
      churchId,
      ministryId,
      userId,
      id: deriveSeedId({
        kind: 'ministry-leader-grant',
        parentIds: [ministryId, userId],
      }),
    });
  }
}

export interface BuildVolunteerWithMembershipInput {
  db: SeedWriter;
  churchId: string;
  ministryId: string;
  name: string;
  email: string;
  userId?: string;
  volunteerId?: string;
  membershipId?: string;
  ministryAccessLevel?: MinistryAccessLevel;
  status?: SeededMinistryMembership['status'];
  roleIds?: string[];
  teams?: SeedTeamMembership[];
}

export interface SeededVolunteerWithMembership {
  user: SeededUser;
  volunteer: SeededVolunteer;
  membership: SeededMinistryMembership;
}

/**
 * A fresh User, its Volunteer profile in `churchId` and a Ministry Membership
 * in `ministryId`: the chain every schedule fixture needs. Ids default to random
 * UUIDs, the access level to `volunteer`, qualifications and teams to none.
 */
export async function buildVolunteerWithMembership({
  db,
  churchId,
  ministryId,
  name,
  email,
  userId = randomUUID(),
  volunteerId = randomUUID(),
  membershipId,
  ministryAccessLevel = 'volunteer',
  status,
  roleIds = [],
  teams = [],
}: BuildVolunteerWithMembershipInput): Promise<SeededVolunteerWithMembership> {
  const seededUser = await buildUser({ db, id: userId, name, email });
  const seededVolunteer = await buildVolunteer({
    db,
    id: volunteerId,
    churchId,
    userId,
  });
  const membership = await buildMinistryMembership({
    db,
    id: membershipId,
    churchId,
    ministryId,
    volunteerId,
    ministryAccessLevel,
    status,
    roleIds,
    teams,
  });

  return { user: seededUser, volunteer: seededVolunteer, membership };
}

export type SeededRoleQualification =
  typeof ministryMembershipRole.$inferSelect;
export type SeededTeamMembership = typeof ministryMembershipTeam.$inferSelect;

export interface BuildRoleQualificationInput {
  db: SeedWriter;
  churchId: string;
  ministryMembershipId: string;
  roleId: string;
}

/** One explicit Role qualification added to an existing Ministry Membership. */
export async function buildRoleQualification({
  db,
  churchId,
  ministryMembershipId,
  roleId,
}: BuildRoleQualificationInput): Promise<SeededRoleQualification> {
  return requireInsertedRow({
    rows: await db
      .insert(ministryMembershipRole)
      .values({
        id: deriveSeedId({
          kind: 'ministry-membership-role',
          parentIds: [ministryMembershipId, roleId],
        }),
        churchId,
        ministryMembershipId,
        roleId,
      })
      .returning(),
    description: `Role qualification ${roleId}`,
  });
}

export interface BuildTeamMembershipInput {
  db: SeedWriter;
  churchId: string;
  ministryMembershipId: string;
  teamId: string;
  accessLevel: TeamAccessLevel;
}

/** One Team Membership added to an existing Ministry Membership. */
export async function buildTeamMembership({
  db,
  churchId,
  ministryMembershipId,
  teamId,
  accessLevel,
}: BuildTeamMembershipInput): Promise<SeededTeamMembership> {
  return requireInsertedRow({
    rows: await db
      .insert(ministryMembershipTeam)
      .values({
        id: deriveSeedId({
          kind: 'ministry-membership-team',
          parentIds: [ministryMembershipId, teamId],
        }),
        churchId,
        ministryMembershipId,
        teamId,
        accessLevel,
      })
      .returning(),
    description: `Team Membership ${teamId}`,
  });
}
