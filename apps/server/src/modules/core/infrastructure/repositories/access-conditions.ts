import {
  accessGrant,
  CHURCH_ADMIN_ROLES,
  MINISTRY_LEADER_ROLE,
  member,
  ministry,
  ministryMembership,
  volunteer,
} from '@church/db';
import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNull,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/pg-core';
import type {
  ChurchGrantConditionInput,
  ChurchRoleConditionInput,
  HeldChurchGrant,
  LeadershipConditionInput,
  MinistryLeaderConditionInput,
} from './access-conditions.types';

// The only places that read who is an admin and who leads. Each condition is a
// complete `exists` subquery: in a select from one table, drizzle drops the
// table names from columns written straight into a select-list fragment, and
// `user_id = user_id` would make everyone an admin. The tables inside carry
// their own names, so a caller selecting from the same table stays correlated.
const queryBuilder = new QueryBuilder();
const churchGrant = alias(accessGrant, 'access_church_grant');
const grantedMember = alias(member, 'access_granted_member');
const ledGrant = alias(accessGrant, 'access_led_grant');
const ledMembership = alias(ministryMembership, 'access_led_membership');
const ledVolunteer = alias(volunteer, 'access_led_volunteer');
const ledMinistry = alias(ministry, 'access_led_ministry');

/** This person is an admin of this Church: its Owner or an Admin. */
export function isChurchAdmin(input: ChurchGrantConditionInput): SQL<boolean> {
  return holdsChurchRole({ ...input, roles: CHURCH_ADMIN_ROLES });
}

/** This person is the Owner of this Church. */
export function isChurchOwner(input: ChurchGrantConditionInput): SQL<boolean> {
  return holdsChurchRole({ ...input, roles: ['owner'] });
}

/**
 * The Access Roles this person holds for this whole Church, of any Module, for
 * the gatekeeper. A complete `array(select …)`.
 */
export function churchRolesHeld(
  input: ChurchGrantConditionInput,
): SQL<string[]> {
  const held = queryBuilder
    .select({ role: churchGrant.role })
    .from(churchGrant)
    .where(countsForChurch(input))
    .orderBy(asc(churchGrant.role), asc(churchGrant.id));
  return sql<string[]>`array${held}`;
}

/** The same roles with when each was given, to show on the person's page. */
export function churchGrantsHeld(
  input: ChurchGrantConditionInput,
): SQL<HeldChurchGrant[]> {
  const { role, createdAt } = churchGrant;
  const since = sql`to_char(${createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
  // list-order: one aggregated row; the grants inside it are ordered by role
  const held = queryBuilder
    .select({
      grants: sql`coalesce(json_agg(json_build_object('role', ${role}, 'since', ${since}) order by ${role}), '[]'::json)`,
    })
    .from(churchGrant)
    .where(countsForChurch(input));
  return sql<HeldChurchGrant[]>`${held}`;
}

/** This person holds one of these Church-wide Access Roles here, with the membership behind it. */
export function holdsChurchRole({
  roles,
  ...person
}: ChurchRoleConditionInput): SQL<boolean> {
  return exists(
    queryBuilder
      .select({ one: sql`1` })
      .from(churchGrant)
      .where(and(countsForChurch(person), inArray(churchGrant.role, roles))),
  ).mapWith(Boolean);
}

/** A Church-wide grant counts only with the Church Membership. */
function countsForChurch({
  userId,
  churchId,
}: ChurchGrantConditionInput): SQL | undefined {
  return and(
    eq(churchGrant.userId, userId),
    eq(churchGrant.churchId, churchId),
    isNull(churchGrant.ministryId),
    exists(
      queryBuilder
        .select({ one: sql`1` })
        .from(grantedMember)
        .where(
          and(
            eq(grantedMember.userId, churchGrant.userId),
            eq(grantedMember.organizationId, churchGrant.churchId),
          ),
        ),
    ),
  );
}

/**
 * This person leads this Ministry: the grant, an active membership of their
 * current Volunteer profile, and a Ministry that is not archived, all of this
 * Church. The grant alone gives nothing.
 */
export function leadsMinistry(
  input: MinistryLeaderConditionInput,
): SQL<boolean> {
  return leadership({ ...input, evenArchived: false });
}

/**
 * When this person was made leader of this Ministry. The grant alone, so ask it
 * only beside `leadsMinistry`; null also when nobody knows since when.
 */
export function leaderSince({
  userId,
  churchId,
  ministryId,
}: MinistryLeaderConditionInput): SQL<Date | null> {
  // list-order: one grant per person, Ministry and role (unique constraint)
  const given = queryBuilder
    .select({ since: ledGrant.createdAt })
    .from(ledGrant)
    .where(
      and(
        eq(ledGrant.userId, userId),
        eq(ledGrant.churchId, churchId),
        eq(ledGrant.ministryId, ministryId),
        eq(ledGrant.role, MINISTRY_LEADER_ROLE),
      ),
    );
  return sql<Date | null>`${given}`.mapWith(ledGrant.createdAt);
}

/**
 * `leadsMinistry` with archived Ministries included. Only to tell people something: who
 * gets the "leaders, or else admins" alert and Volunteer Transfer's digest, who
 * is named as leader in a Schedule, and the level in the "you were added"
 * notice. Never for what somebody may do.
 */
export function isMinistryLeaderForInformationOnly(
  input: MinistryLeaderConditionInput,
): SQL<boolean> {
  return leadership({ ...input, evenArchived: true });
}

function leadership({
  userId,
  churchId,
  ministryId,
  evenArchived,
}: LeadershipConditionInput): SQL<boolean> {
  return exists(
    queryBuilder
      .select({ one: sql`1` })
      .from(ledGrant)
      .innerJoin(ledVolunteer, eq(ledVolunteer.userId, ledGrant.userId))
      .innerJoin(
        ledMembership,
        and(
          eq(ledMembership.volunteerId, ledVolunteer.id),
          eq(ledMembership.ministryId, ledGrant.ministryId),
        ),
      )
      .innerJoin(ledMinistry, eq(ledMinistry.id, ledGrant.ministryId))
      .where(
        and(
          eq(ledGrant.userId, userId),
          eq(ledGrant.churchId, churchId),
          eq(ledGrant.ministryId, ministryId),
          eq(ledGrant.role, MINISTRY_LEADER_ROLE),
          eq(ledVolunteer.churchId, churchId),
          isNull(ledVolunteer.leftAt),
          eq(ledMembership.churchId, churchId),
          eq(ledMembership.status, 'active'),
          eq(ledMinistry.churchId, churchId),
          evenArchived ? undefined : isNull(ledMinistry.deletedAt),
        ),
      ),
  ).mapWith(Boolean);
}
