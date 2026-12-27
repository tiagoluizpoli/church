/**
 * The grant repository: the one place that writes `access_grant`, for the app,
 * its scripts and its seeds (guard: `validate:access-reads`). Reading what a
 * person may do goes through the server's shared conditions.
 */

import { and, eq, inArray, isNull } from 'drizzle-orm';
import { accessGrant } from './schema';
import type { TenancyWriter } from './tenancy';

/** The Access Roles that make somebody a Church admin. */
export const CHURCH_ADMIN_ROLES = ['owner', 'admin'];
/** The Access Role that makes somebody leader of a Ministry. */
export const MINISTRY_LEADER_ROLE = 'ministry-leader';

export interface ChurchGrantInput {
  db: TenancyWriter;
  churchId: string;
  userId: string;
}

export interface GrantMinistryLeaderInput extends ChurchGrantInput {
  ministryId: string;
  /** Supply only when a fixture pins the grant's identifier; otherwise the DB mints it. */
  id?: string;
}

export interface RevokeMinistryLeaderInput extends ChurchGrantInput {
  ministryIds: string[];
}

type ChurchAdminIdsInput = Pick<ChurchGrantInput, 'db' | 'churchId'>;

export interface GrantChurchAdminInput extends ChurchGrantInput {
  /** Supply only when a fixture pins the grant's identifier; otherwise the DB mints it. */
  id?: string;
}

/**
 * Makes a Church Member an Admin, or the Owner when the Church has neither an
 * Owner nor any Admin. Of two granted at once both see an empty Church: the
 * unique index makes the second wait for the first and then lets it be Admin,
 * so no lock is taken.
 */
export async function grantChurchAdmin({
  db,
  churchId,
  userId,
  id,
}: GrantChurchAdminInput): Promise<void> {
  const church = { db, churchId };
  const admins = await churchAdminIds(church);
  if (admins.includes(userId)) return;
  if (admins.length === 0) {
    const becameOwner = await db
      .insert(accessGrant)
      .values({ id, userId, churchId, role: 'owner' })
      .onConflictDoNothing()
      .returning({ id: accessGrant.id });
    if (becameOwner.length > 0) return;
    // Lost to another grant, which may have been this same person's.
    const adminsNow = await churchAdminIds(church);
    if (adminsNow.includes(userId)) return;
  }
  await db
    .insert(accessGrant)
    .values({ id, userId, churchId, role: 'admin' })
    .onConflictDoNothing();
}

async function churchAdminIds({
  db,
  churchId,
}: ChurchAdminIdsInput): Promise<string[]> {
  const admins = await db
    .select({ userId: accessGrant.userId })
    .from(accessGrant)
    .where(
      and(
        eq(accessGrant.churchId, churchId),
        isNull(accessGrant.ministryId),
        inArray(accessGrant.role, CHURCH_ADMIN_ROLES),
      ),
    );
  return admins.map((admin) => admin.userId);
}

/** Takes a person's Admin grant of a Church away. The Owner keeps theirs. */
export async function revokeChurchAdmin({
  db,
  churchId,
  userId,
}: ChurchGrantInput): Promise<void> {
  await db
    .delete(accessGrant)
    .where(
      and(
        eq(accessGrant.userId, userId),
        eq(accessGrant.churchId, churchId),
        isNull(accessGrant.ministryId),
        eq(accessGrant.role, 'admin'),
      ),
    );
}

export interface TransferChurchOwnerInput
  extends Pick<ChurchGrantInput, 'db' | 'churchId'> {
  /** The Owner until now. */
  fromUserId: string;
  toUserId: string;
}

/**
 * Moves the Owner role to another Church Member, who loses an Admin grant, and
 * makes the previous Owner an Admin. Every other grant of both stays. Only an
 * Ownership Transfer calls it, the Platform Operator's (#2015) included, in its
 * transaction and under the Church lock, so nobody ever reads a Church without
 * an Owner.
 */
export async function transferChurchOwner({
  db,
  churchId,
  fromUserId,
  toUserId,
}: TransferChurchOwnerInput): Promise<void> {
  const taken = await db
    .delete(accessGrant)
    .where(
      and(
        eq(accessGrant.userId, fromUserId),
        eq(accessGrant.churchId, churchId),
        isNull(accessGrant.ministryId),
        eq(accessGrant.role, 'owner'),
      ),
    )
    .returning({ id: accessGrant.id });
  if (taken.length === 0) {
    throw new Error(
      'The Church is handed on by somebody who is not its Owner.',
    );
  }
  await revokeChurchAdmin({ db, churchId, userId: toUserId });
  // Never `on conflict do nothing`: a second Owner must fail the transaction.
  await db
    .insert(accessGrant)
    .values({ userId: toUserId, churchId, role: 'owner' });
  await db
    .insert(accessGrant)
    .values({ userId: fromUserId, churchId, role: 'admin' })
    .onConflictDoNothing();
}

export interface ChurchRoleGrantInput extends ChurchGrantInput {
  /** A Church-wide Access Role other than Owner and Admin, such as Finance. */
  role: string;
}

interface AssertNotFixedRoleInput {
  role: string;
}

/** The Owner changes hands by transfer alone, and Admin has its own writers. */
function assertNotFixedRole({ role }: AssertNotFixedRoleInput): void {
  if (CHURCH_ADMIN_ROLES.includes(role)) {
    throw new Error(`The role ${role} is not given or taken away here.`);
  }
}

/**
 * Gives a person a Church-wide Access Role; nothing for somebody who holds it.
 * Owner and Admin go through `grantChurchAdmin`, which knows the first Owner.
 */
export async function grantChurchRole({
  db,
  churchId,
  userId,
  role,
}: ChurchRoleGrantInput): Promise<void> {
  assertNotFixedRole({ role });
  await db
    .insert(accessGrant)
    .values({ userId, churchId, role })
    .onConflictDoNothing();
}

/** Takes a person's Church-wide Access Role away. */
export async function revokeChurchRole({
  db,
  churchId,
  userId,
  role,
}: ChurchRoleGrantInput): Promise<void> {
  assertNotFixedRole({ role });
  await db
    .delete(accessGrant)
    .where(
      and(
        eq(accessGrant.userId, userId),
        eq(accessGrant.churchId, churchId),
        isNull(accessGrant.ministryId),
        eq(accessGrant.role, role),
      ),
    );
}

/**
 * Makes a person leader of a Ministry; nothing for somebody who already is.
 * Call it, like `revokeMinistryLeader`, only with their Ministry Membership
 * locked (the Volunteer profile before it) or written in the same transaction:
 * a grant changes without touching that row, so nothing else makes two changes
 * of one person's level wait for each other.
 */
export async function grantMinistryLeader({
  db,
  churchId,
  ministryId,
  userId,
  id,
}: GrantMinistryLeaderInput): Promise<void> {
  await db
    .insert(accessGrant)
    .values({ id, userId, churchId, ministryId, role: MINISTRY_LEADER_ROLE })
    .onConflictDoNothing();
}

/** Takes a person's leadership of these Ministries away, under the same lock. */
export async function revokeMinistryLeader({
  db,
  churchId,
  ministryIds,
  userId,
}: RevokeMinistryLeaderInput): Promise<void> {
  if (ministryIds.length === 0) return;
  await db
    .delete(accessGrant)
    .where(
      and(
        eq(accessGrant.userId, userId),
        eq(accessGrant.churchId, churchId),
        inArray(accessGrant.ministryId, ministryIds),
        eq(accessGrant.role, MINISTRY_LEADER_ROLE),
      ),
    );
}
