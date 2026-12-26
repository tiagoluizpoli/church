import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { invitation as churchInvitation, ministryInvitation } from '@church/db';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildMinistryInvitation,
} from '@/seeds/builders/ministry';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';

// The rollout revocation of ADR-0019 (paired-only Ministry Invitations), run as shipped.
const MIGRATION = readFileSync(
  fileURLToPath(
    new URL(
      '../../../../../packages/db/src/migrations/0080_revoke-unpaired-ministry-invitations.sql',
      import.meta.url,
    ),
  ),
  'utf8',
);

const CHURCH = 'a1111111-1111-4111-8111-111111111111';
const EXPIRES = new Date('2030-01-01T00:00:00.000Z');
const ACCEPTED_AT = new Date('2026-11-20T12:00:00.000Z');

interface Fixture {
  inviterId: string;
  memberId: string;
  ministryId: string;
  otherMinistryId: string;
}

async function seed(): Promise<Fixture> {
  await buildChurch({
    db: testDb,
    id: CHURCH,
    name: 'Rollout',
    slug: 'rollout',
    timezone: 'UTC',
  });
  await buildUser({
    db: testDb,
    id: 'inviter',
    name: 'Inviter',
    email: 'inviter@rollout.test',
  });
  await buildUser({
    db: testDb,
    id: 'member',
    name: 'Member',
    email: 'member@rollout.test',
  });
  for (const userId of ['inviter', 'member']) {
    await buildChurchMembership({
      db: testDb,
      churchId: CHURCH,
      userId,
      accessLevel: 'member',
    });
  }
  const ministry = await buildMinistry({
    db: testDb,
    churchId: CHURCH,
    name: 'Worship',
  });
  const other = await buildMinistry({
    db: testDb,
    churchId: CHURCH,
    name: 'Kids',
  });
  return {
    inviterId: 'inviter',
    memberId: 'member',
    ministryId: ministry.id,
    otherMinistryId: other.id,
  };
}

interface ChurchOfferInput {
  email: string;
  status: 'pending' | 'accepted';
}

async function churchOffer({ email, status }: ChurchOfferInput) {
  const [row] = await testDb
    .insert(churchInvitation)
    .values({
      id: crypto.randomUUID(),
      organizationId: CHURCH,
      email,
      betterAuthRole: 'member',
      status,
      inviterId: 'inviter',
      expiresAt: EXPIRES,
      acceptedAt: status === 'accepted' ? ACCEPTED_AT : null,
    })
    .returning();
  if (!row) throw new Error('Church Invitation not inserted');
  return row;
}

interface PairedHalfInput {
  fx: Fixture;
  churchInvitationId: string;
  ministryId: string;
}

async function pairedHalf({
  fx,
  churchInvitationId,
  ministryId,
}: PairedHalfInput) {
  const [row] = await testDb
    .insert(ministryInvitation)
    .values({
      churchId: CHURCH,
      ministryId,
      churchInvitationId,
      ministryAccessLevel: 'leader',
      status: 'pending',
      inviterId: fx.inviterId,
      expiresAt: EXPIRES,
    })
    .returning();
  if (!row) throw new Error('Ministry Invitation not inserted');
  return row;
}

async function rows() {
  return testDb
    .select({
      id: ministryInvitation.id,
      status: ministryInvitation.status,
      canceledAt: ministryInvitation.canceledAt,
      canceledById: ministryInvitation.canceledById,
      cancelReason: ministryInvitation.cancelReason,
      acceptedAt: ministryInvitation.acceptedAt,
    })
    .from(ministryInvitation)
    .orderBy(asc(ministryInvitation.id));
}

beforeEach(async () => {
  await truncateAll();
});

describe('migration 0080: rollout revocation of unpaired Ministry Invitations', () => {
  it('revokes only pending unpaired invitations, by no one, with the new reason, at the migration time', async () => {
    const fx = await seed();
    const unpairedPending = await buildMinistryInvitation({
      db: testDb,
      churchId: CHURCH,
      ministryId: fx.ministryId,
      inviteeUserId: fx.memberId,
      inviterId: fx.inviterId,
      expiresAt: EXPIRES,
    });
    const unpairedAccepted = await buildMinistryInvitation({
      db: testDb,
      churchId: CHURCH,
      ministryId: fx.otherMinistryId,
      inviteeUserId: fx.memberId,
      inviterId: fx.inviterId,
      expiresAt: EXPIRES,
      status: 'accepted',
      acceptedAt: ACCEPTED_AT,
    });
    const pendingOffer = await churchOffer({
      email: 'new@rollout.test',
      status: 'pending',
    });
    const pairedPending = await pairedHalf({
      fx,
      churchInvitationId: pendingOffer.id,
      ministryId: fx.ministryId,
    });
    // A church-only partial acceptance: the Church half accepted, the Ministry half still pending.
    const partialOffer = await churchOffer({
      email: 'partial@rollout.test',
      status: 'accepted',
    });
    const partialPending = await pairedHalf({
      fx,
      churchInvitationId: partialOffer.id,
      ministryId: fx.otherMinistryId,
    });
    const before = await rows();

    const [{ migrationAt }] = (await testDb.transaction(async (tx) => {
      await tx.execute(sql.raw(MIGRATION));
      return (
        await tx.execute<{ migrationAt: string }>(
          sql`SELECT now() AS "migrationAt"`,
        )
      ).rows;
    })) as [{ migrationAt: string }];

    const byId = new Map((await rows()).map((row) => [row.id, row]));
    const unchanged = (id: string) => before.find((row) => row.id === id);
    expect(byId.get(unpairedPending.id)).toEqual({
      id: unpairedPending.id,
      status: 'canceled',
      canceledAt: new Date(migrationAt),
      canceledById: null,
      cancelReason: 'replaced-by-direct-add',
      acceptedAt: null,
    });
    for (const id of [
      unpairedAccepted.id,
      pairedPending.id,
      partialPending.id,
    ]) {
      expect(byId.get(id)).toEqual(unchanged(id));
    }
    expect(
      (
        await testDb
          .select({ status: churchInvitation.status })
          .from(churchInvitation)
          .orderBy(asc(churchInvitation.email))
      ).map((row) => row.status),
    ).toEqual(['pending', 'accepted']);
  });
});
