import { and, eq, inArray, isNull } from 'drizzle-orm';
import { accessGrant } from './schema';
import type { TenancyWriter } from './tenancy';

/** The Access Roles that make somebody a Church admin. */
const CHURCH_ADMIN_ROLES = ['owner', 'admin'];

export interface ChurchGrantInput {
  db: TenancyWriter;
  churchId: string;
  userId: string;
}

type ChurchAdminIdsInput = Pick<ChurchGrantInput, 'db' | 'churchId'>;

export interface GrantChurchAdminInput extends ChurchGrantInput {
  /** Supply only when a fixture pins the grant's identifier; otherwise the DB mints it. */
  id?: string;
}

/**
 * The grant repository: the one place that writes `access_grant`, for the app,
 * its scripts and its seeds (guard: `validate:access-reads`). Reading what a
 * person may do goes through the server's shared conditions.
 *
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
