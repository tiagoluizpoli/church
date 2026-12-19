import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDatabase, testDb } from './schema/setup';
import * as schema from '@/schema';
import {
  addChurchMember,
  ChurchIdentityConflictError,
  createChurch,
  ensureChurch,
} from '@/tenancy';

const FIRST_CHURCH_ID = 'd0000000-0000-4000-8000-000000000001';
const SECOND_CHURCH_ID = 'd0000000-0000-4000-8000-000000000002';
const USER_ID = 'tenancy-user';

async function grantedRoles(): Promise<string[]> {
  const rows = await testDb
    .select({ role: schema.accessGrant.role })
    .from(schema.accessGrant)
    .orderBy(asc(schema.accessGrant.role));
  return rows.map(({ role }) => role);
}

describe('tenancy primitives', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('writes Volunteer Scheduling on for a new Church, and no row for Core or Billing', async () => {
    const created = await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });

    const rows = await testDb
      .select({
        churchId: schema.churchModule.churchId,
        module: schema.churchModule.module,
        isOn: schema.churchModule.isOn,
      })
      .from(schema.churchModule)
      .orderBy(asc(schema.churchModule.module));
    expect(rows).toEqual([
      { churchId: created.id, module: 'scheduling', isOn: true },
    ]);
  });

  it('refuses a reserved Church Slug', async () => {
    await expect(
      createChurch({ db: testDb, name: 'Admin Church', slug: 'admin' }),
    ).rejects.toThrow('is reserved by the platform');
  });

  it('rejects a pinned id when its slug resolves to a different Church', async () => {
    await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });

    await expect(
      ensureChurch({
        db: testDb,
        id: SECOND_CHURCH_ID,
        name: 'Conflicting Church',
        slug: 'first-church',
      }),
    ).rejects.toBeInstanceOf(ChurchIdentityConflictError);
  });

  it('rejects a pinned Church whose stored slug differs from the requested slug', async () => {
    await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });

    await expect(
      ensureChurch({
        db: testDb,
        id: FIRST_CHURCH_ID,
        name: 'First Church',
        slug: 'renamed-church',
      }),
    ).rejects.toBeInstanceOf(ChurchIdentityConflictError);
  });

  it('converges an existing Church Membership on the requested access level', async () => {
    await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });
    await testDb.insert(schema.user).values({
      id: USER_ID,
      name: 'Tenancy User',
      email: 'tenancy-user@example.com',
    });
    await addChurchMember({
      db: testDb,
      churchId: FIRST_CHURCH_ID,
      userId: USER_ID,
      accessLevel: 'member',
    });

    await addChurchMember({
      db: testDb,
      churchId: FIRST_CHURCH_ID,
      userId: USER_ID,
      accessLevel: 'admin',
    });

    const memberships = await testDb.select().from(schema.member);
    expect(memberships).toHaveLength(1);
    expect(await grantedRoles()).toEqual(['owner']);
  });

  it('takes the Admin grant away when the requested access level is member', async () => {
    await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });
    await testDb.insert(schema.user).values(
      [USER_ID, 'first-admin'].map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
      })),
    );
    const churchId = FIRST_CHURCH_ID;
    for (const [userId, accessLevel] of [
      ['first-admin', 'admin'],
      [USER_ID, 'admin'],
    ] as const) {
      await addChurchMember({ db: testDb, churchId, userId, accessLevel });
    }
    expect(await grantedRoles()).toEqual(['admin', 'owner']);

    await addChurchMember({ db: testDb, churchId, userId: USER_ID });

    expect(await grantedRoles()).toEqual(['owner']);
  });

  it('creates a Church Membership under a pinned id when a fixture supplies one', async () => {
    const membershipId = 'd0000000-0000-4000-8000-0000000000a1';
    await createChurch({
      db: testDb,
      id: FIRST_CHURCH_ID,
      name: 'First Church',
      slug: 'first-church',
    });
    await testDb.insert(schema.user).values({
      id: USER_ID,
      name: 'Tenancy User',
      email: 'tenancy-user@example.com',
    });

    await addChurchMember({
      db: testDb,
      churchId: FIRST_CHURCH_ID,
      userId: USER_ID,
      id: membershipId,
    });

    const [membership] = await testDb
      .select({ id: schema.member.id })
      .from(schema.member)
      .where(eq(schema.member.userId, USER_ID));
    expect(membership?.id).toBe(membershipId);
  });

  it('rolls back the organization when the extension row cannot be written', async () => {
    await expect(
      createChurch({
        db: testDb,
        id: SECOND_CHURCH_ID,
        name: 'Atomic Church',
        slug: 'atomic-church',
        settings: { nonSerializable: BigInt(1) },
      }),
    ).rejects.toThrow();

    const rows = await testDb
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.slug, 'atomic-church'));
    expect(rows).toHaveLength(0);
  });
});
