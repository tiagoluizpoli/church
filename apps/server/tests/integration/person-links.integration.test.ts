import {
  assignment,
  assignmentAudit,
  identityAudit,
  invitation,
  ministryInvitation,
  organization,
  ownershipTransfer,
  securityLog,
  swapRequest,
  user,
  volunteer,
} from '@church/db';
import { eq, inArray, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildUser } from '@/seeds/builders/identity';
import { readCatalog } from '@/tests/integration/person-data-check';
import {
  seed,
  testDb,
  truncateAll,
} from '@/tests/integration/repositories/setup';

// From `seed()`: two Churches, Alice (admin), Bob and Carol, Volunteers with Assignments.
const CHURCH = '11111111-1111-1111-1111-111111111111';
const SECOND_CHURCH = '11111111-1111-1111-1111-111111111112';
const ALICE = '22222222-2222-2222-2222-222222222221';
const BOB = '22222222-2222-2222-2222-222222222222';
const CAROL = '22222222-2222-2222-2222-222222222223';
const MINISTRY = '33333333-3333-3333-3333-333333333331';
const VOLUNTEER_ONE = '44444444-4444-4444-4444-444444444441';
const ASSIGNMENT = '99999999-9999-9999-9999-999999999991';
const DANA = 'dana-only-in-one-row';
const AT = new Date('2024-06-01T10:00:00Z');
/** Platform data, of no Church: the seed writes the Terms versions a migration would. */
const PLATFORM_TABLES = ['price_table', 'terms_version'];
/** PostgreSQL `restrict_violation`: the link refuses the delete. */
const REFUSED = { cause: { code: '23001' } };
/** PostgreSQL `check_violation`: the addressee check refuses the row. */
const CHECK_REFUSED = {
  cause: {
    code: '23514',
    constraint: 'ministry_invitation_one_addressee_check',
  },
};

/** Every table's row count, from the catalog: "nothing is deleted" means none moves. */
async function countEveryTable(): Promise<Record<string, number>> {
  const { tables } = await readCatalog({ db: testDb });
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const result = await testDb.execute<{ count: number }>(
      sql`select count(*)::int as count from ${sql.identifier(table)}`,
    );
    counts[table] = result.rows[0]?.count ?? -1;
  }
  return counts;
}

interface PointAtInput {
  userId: string;
}

/** One Church record or log row for each link that refuses, by the link. */
const ROWS_POINTING_AT: Record<
  string,
  (input: PointAtInput) => Promise<unknown>
> = {
  'identity_audit.actor_id': ({ userId }) =>
    testDb.insert(identityAudit).values({
      churchId: CHURCH,
      actorId: userId,
      action: 'acceptance',
      correlationId: 'links-test',
    }),
  'identity_audit.subject_id': ({ userId }) =>
    testDb.insert(identityAudit).values({
      churchId: CHURCH,
      actorId: ALICE,
      subjectId: userId,
      action: 'acceptance',
      correlationId: 'links-test',
    }),
  'security_log.actor_id': ({ userId }) =>
    testDb.insert(securityLog).values({
      churchId: CHURCH,
      actorId: userId,
      event: 'throttled',
      correlationId: 'links-test',
    }),
  'assignment_audit.actor_id': ({ userId }) =>
    testDb.insert(assignmentAudit).values({
      churchId: CHURCH,
      assignmentId: ASSIGNMENT,
      actorId: userId,
      action: 'created',
    }),
  'invitation.inviter_id': ({ userId }) =>
    testDb.insert(invitation).values({
      id: 'links-test-invitation',
      organizationId: CHURCH,
      email: 'someone@test.com',
      expiresAt: AT,
      inviterId: userId,
    }),
  'ministry_invitation.inviter_id': ({ userId }) =>
    testDb.insert(ministryInvitation).values({
      churchId: CHURCH,
      ministryId: MINISTRY,
      ministryAccessLevel: 'volunteer',
      inviterId: userId,
      inviteeUserId: ALICE,
      expiresAt: AT,
    }),
  'ministry_invitation.invitee_user_id': ({ userId }) =>
    testDb.insert(ministryInvitation).values({
      churchId: CHURCH,
      ministryId: MINISTRY,
      ministryAccessLevel: 'volunteer',
      inviterId: ALICE,
      inviteeUserId: userId,
      expiresAt: AT,
    }),
  'ownership_transfer.requested_by_id': ({ userId }) =>
    testDb.insert(ownershipTransfer).values({
      churchId: CHURCH,
      requestedById: userId,
      receiverId: ALICE,
      requestedAt: AT,
      effectiveAt: AT,
      completedAt: AT,
    }),
  'ownership_transfer.receiver_id': ({ userId }) =>
    testDb.insert(ownershipTransfer).values({
      churchId: CHURCH,
      requestedById: ALICE,
      receiverId: userId,
      requestedAt: AT,
      effectiveAt: AT,
      completedAt: AT,
    }),
  'assignment.volunteer_id (through the Volunteer)': async ({ userId }) => {
    const [profile] = await testDb
      .insert(volunteer)
      .values({ churchId: CHURCH, userId })
      .returning({ id: volunteer.id });
    await testDb
      .update(assignment)
      .set({ volunteerId: profile?.id })
      .where(eq(assignment.id, ASSIGNMENT));
  },
};

/** The links to a User that ticket 1 made refuse, each of which can now be empty. */
const USER_LINKS = [
  ['identity_audit', 'actor_id'],
  ['identity_audit', 'subject_id'],
  ['security_log', 'actor_id'],
  ['assignment_audit', 'actor_id'],
  ['invitation', 'inviter_id'],
  ['ministry_invitation', 'inviter_id'],
  ['ministry_invitation', 'invitee_user_id'],
  ['ownership_transfer', 'requested_by_id'],
  ['ownership_transfer', 'receiver_id'],
] as const;

beforeEach(async () => {
  await truncateAll();
  await seed();
});

describe('links from Church records and logs to a Person refuse (spec #1545, section 3)', () => {
  it('still deletes a whole Church in one go, then its Users, as seeds and tests do', async () => {
    await testDb.insert(swapRequest).values({
      churchId: CHURCH,
      assignmentId: ASSIGNMENT,
      status: 'open',
      raisedBy: BOB,
    });
    await buildUser({
      db: testDb,
      id: DANA,
      name: 'Dana',
      email: 'dana@test.com',
    });
    for (const pointAt of Object.values(ROWS_POINTING_AT)) {
      await pointAt({ userId: DANA });
    }

    await testDb
      .delete(organization)
      .where(inArray(organization.id, [CHURCH, SECOND_CHURCH]));
    await testDb
      .delete(user)
      .where(inArray(user.id, [ALICE, BOB, CAROL, DANA]));

    const left = Object.entries(await countEveryTable()).filter(
      ([table, count]) => count > 0 && !PLATFORM_TABLES.includes(table),
    );
    expect(left).toEqual([]);
  });

  it.each(
    Object.keys(ROWS_POINTING_AT),
  )('refuses to delete a User that %s points at, and deletes nothing', async (link) => {
    await buildUser({
      db: testDb,
      id: DANA,
      name: 'Dana',
      email: 'dana@test.com',
    });
    await ROWS_POINTING_AT[link]?.({ userId: DANA });
    const before = await countEveryTable();

    await expect(
      testDb.delete(user).where(eq(user.id, DANA)),
    ).rejects.toMatchObject(REFUSED);
    expect(await countEveryTable()).toEqual(before);
  });

  it('keeps every row once its link is empty, and the Person can then be deleted', async () => {
    await buildUser({
      db: testDb,
      id: DANA,
      name: 'Dana',
      email: 'dana@test.com',
    });
    for (const pointAt of Object.values(ROWS_POINTING_AT)) {
      await pointAt({ userId: DANA });
    }
    const before = await countEveryTable();

    // An invitation sent to the person is cancelled before its link empties (W3).
    await testDb
      .update(ministryInvitation)
      .set({ status: 'canceled' })
      .where(eq(ministryInvitation.inviteeUserId, DANA));
    for (const [table, column] of USER_LINKS) {
      await testDb.execute(
        sql`update ${sql.identifier(table)} set ${sql.identifier(column)} = null
          where ${sql.identifier(column)} = ${DANA}`,
      );
    }
    const danaProfiles = testDb
      .select({ id: volunteer.id })
      .from(volunteer)
      .where(eq(volunteer.userId, DANA));
    await testDb
      .update(assignment)
      .set({ volunteerId: null })
      .where(inArray(assignment.volunteerId, danaProfiles));
    await testDb.delete(volunteer).where(eq(volunteer.userId, DANA));
    await testDb.delete(user).where(eq(user.id, DANA));

    expect(await countEveryTable()).toEqual({
      ...before,
      user: (before.user ?? 0) - 1,
      volunteer: (before.volunteer ?? 0) - 1,
    });
  });

  it('still refuses a pending Ministry Invitation addressed to nobody', async () => {
    await expect(
      testDb.insert(ministryInvitation).values({
        churchId: CHURCH,
        ministryId: MINISTRY,
        ministryAccessLevel: 'volunteer',
        inviterId: ALICE,
        expiresAt: AT,
      }),
    ).rejects.toMatchObject(CHECK_REFUSED);
  });

  it('refuses to delete a Volunteer an Assignment points at, and deletes nothing', async () => {
    const before = await countEveryTable();

    await expect(
      testDb.delete(volunteer).where(eq(volunteer.id, VOLUNTEER_ONE)),
    ).rejects.toMatchObject(REFUSED);
    expect(await countEveryTable()).toEqual(before);
  });
});
