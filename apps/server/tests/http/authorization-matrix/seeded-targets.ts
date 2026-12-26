import {
  member,
  ministry,
  ministryMembership,
  role,
  user,
  volunteer,
} from '@church/db';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * Lookups row groups use to find their fixed targets in the seeded graph by
 * natural key (an email, a name), so a row never hard-codes a derived id.
 * Each throws when the seed lacks the target, naming it.
 */

function required<T>(row: T | undefined, description: string): T {
  if (row === undefined) {
    throw new Error(`The development recipe has no ${description}.`);
  }
  return row;
}

interface EmailInput {
  email: string;
}

export async function userIdOf({ email }: EmailInput): Promise<string> {
  const [row] = await testDb
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  return required(row, `User ${email}`).id;
}

interface ChurchMemberInput extends EmailInput {
  churchId: string;
}

/** The Church Membership (`member` row) id of a User in a Church. */
export async function churchMemberIdOf({
  email,
  churchId,
}: ChurchMemberInput): Promise<string> {
  const [row] = await testDb
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(user.email, email), eq(member.organizationId, churchId)))
    .limit(1);
  return required(row, `Church Membership of ${email}`).id;
}

interface MinistryInput {
  churchId: string;
  name: string;
}

export async function ministryIdOf({
  churchId,
  name,
}: MinistryInput): Promise<string> {
  const [row] = await testDb
    .select({ id: ministry.id })
    .from(ministry)
    .where(and(eq(ministry.churchId, churchId), eq(ministry.name, name)))
    .limit(1);
  return required(row, `Ministry ${name}`).id;
}

interface MinistryMembershipInput extends EmailInput {
  ministryId: string;
}

export async function ministryMembershipIdOf({
  email,
  ministryId,
}: MinistryMembershipInput): Promise<string> {
  const [row] = await testDb
    .select({ id: ministryMembership.id })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .innerJoin(user, eq(user.id, volunteer.userId))
    .where(
      and(eq(user.email, email), eq(ministryMembership.ministryId, ministryId)),
    )
    .orderBy(asc(ministryMembership.id))
    .limit(1);
  return required(row, `Ministry Membership of ${email}`).id;
}

interface RoleInput {
  ministryId: string;
  name: string;
}

export async function roleIdOf({
  ministryId,
  name,
}: RoleInput): Promise<string> {
  const [row] = await testDb
    .select({ id: role.id })
    .from(role)
    .where(
      and(
        eq(role.ministryId, ministryId),
        eq(role.name, name),
        isNull(role.archivedAt),
      ),
    )
    .limit(1);
  return required(row, `Role ${name}`).id;
}
