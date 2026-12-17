import { member, ministry, ministryMembership, volunteer } from '@church/db';
import { and, eq, exists, isNull, type SQL, sql } from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/pg-core';
import type {
  ChurchAdminConditionInput,
  LeadershipConditionInput,
  MinistryLeaderConditionInput,
} from './access-conditions.types';

// The only places that read who is an admin and who leads. Each condition is a
// complete `exists` subquery: in a select from one table, drizzle drops the
// table names from columns written straight into a select-list fragment, and
// `user_id = user_id` would make everyone an admin. The tables inside carry
// their own names, so a caller selecting from the same table stays correlated.
const queryBuilder = new QueryBuilder();
const adminMember = alias(member, 'access_admin_member');
const ledMembership = alias(ministryMembership, 'access_led_membership');
const ledVolunteer = alias(volunteer, 'access_led_volunteer');
const ledMinistry = alias(ministry, 'access_led_ministry');

/** This person is an admin of this Church. */
export function isChurchAdmin({
  userId,
  churchId,
}: ChurchAdminConditionInput): SQL<boolean> {
  return exists(
    queryBuilder
      .select({ one: sql`1` })
      .from(adminMember)
      .where(
        and(
          eq(adminMember.userId, userId),
          eq(adminMember.organizationId, churchId),
          eq(adminMember.role, 'admin'),
        ),
      ),
  ).mapWith(Boolean);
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
