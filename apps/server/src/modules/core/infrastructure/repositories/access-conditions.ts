import {
  accessGrant,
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
const ledMembership = alias(ministryMembership, 'access_led_membership');
const ledVolunteer = alias(volunteer, 'access_led_volunteer');
const ledMinistry = alias(ministry, 'access_led_ministry');

/** This person is an admin of this Church: its Owner or an Admin. */
export function isChurchAdmin(input: ChurchGrantConditionInput): SQL<boolean> {
  return holdsChurchRole({ ...input, roles: ['owner', 'admin'] });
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

function holdsChurchRole({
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
 * This person leads this Ministry: an active membership of their current
 * Volunteer profile, as leader, in a Ministry that is not archived, all of
 * this Church.
 */
export function leadsMinistry(
  input: MinistryLeaderConditionInput,
): SQL<boolean> {
  return leadership({ ...input, evenArchived: false });
}

/**
 * The same, archived Ministries included. Only to tell people something: who
 * gets the "leaders, or else admins" alert and Volunteer Transfer's digest, and
 * who is named as leader in a Schedule. Never for what somebody may do.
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
      .from(ledMembership)
      .innerJoin(ledVolunteer, eq(ledVolunteer.id, ledMembership.volunteerId))
      .innerJoin(ledMinistry, eq(ledMinistry.id, ledMembership.ministryId))
      .where(
        and(
          eq(ledVolunteer.userId, userId),
          eq(ledVolunteer.churchId, churchId),
          isNull(ledVolunteer.leftAt),
          eq(ledMembership.churchId, churchId),
          eq(ledMembership.ministryId, ministryId),
          eq(ledMembership.status, 'active'),
          eq(ledMembership.ministryAccessLevel, 'leader'),
          eq(ledMinistry.churchId, churchId),
          evenArchived ? undefined : isNull(ledMinistry.deletedAt),
        ),
      ),
  ).mapWith(Boolean);
}
