import * as schema from '@church/db';
import { clearPublicTables } from '@church/db/clear-public-tables';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { insertChurchAddress } from '@/tests/test-support/church-address';

const DATABASE_URL = getIntegrationDatabaseUrl();
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 2 });
const testDb = drizzle(pool, { schema });

const churchAId = ChurchId.from('11111111-1111-4111-8111-b11111111111');
const churchBId = ChurchId.from('11111111-1111-4111-8111-b11111111112');
const dualMemberUserId = UserId.from('membership-dual-user');
const singleMemberUserId = UserId.from('membership-single-user');
const strandedUserId = UserId.from('membership-stranded-user');

// Roots at `organization`/`user`: see the note on `truncateAll` in
// `tests/integration/repositories/setup.ts`.
async function resetDb(): Promise<void> {
  await clearPublicTables({ pool });
}

async function seed(): Promise<void> {
  await buildUser({
    db: testDb,
    id: dualMemberUserId,
    name: 'Membership Dual',
    email: 'membership-dual@test.com',
  });
  await buildUser({
    db: testDb,
    id: singleMemberUserId,
    name: 'Membership Single',
    email: 'membership-single@test.com',
  });
  await buildUser({
    db: testDb,
    id: strandedUserId,
    name: 'Membership Stranded',
    email: 'membership-stranded@test.com',
  });

  await buildChurch({
    db: testDb,
    id: churchAId,
    name: 'Membership Church A',
    slug: 'membership-church-a',
    timezone: 'UTC',
  });
  await buildChurch({
    db: testDb,
    id: churchBId,
    name: 'Membership Church B',
    slug: 'membership-church-b',
    timezone: 'UTC',
  });

  await buildChurchMembership({
    db: testDb,
    churchId: churchAId,
    userId: dualMemberUserId,
    accessLevel: 'member',
  });
  await buildChurchMembership({
    db: testDb,
    churchId: churchBId,
    userId: dualMemberUserId,
    accessLevel: 'admin',
  });
  await buildChurchMembership({
    db: testDb,
    churchId: churchAId,
    userId: singleMemberUserId,
    accessLevel: 'member',
  });
  // strandedUserId deliberately gets no Church Membership row.
}

describe('DrizzleChurchMembershipRepository (integration)', () => {
  beforeEach(async () => {
    await resetDb();
    await seed();
  });

  it('lists every Church Membership a User holds, each with its own Access Level', async () => {
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const memberships = await repository.listByUserId({
      userId: dualMemberUserId,
    });

    expect(memberships).toHaveLength(2);
    expect(memberships).toEqual(
      expect.arrayContaining([
        { churchId: churchAId, accessLevel: 'member' },
        { churchId: churchBId, accessLevel: 'admin' },
      ]),
    );
  });

  it('lists a single Church Membership for a User who belongs to exactly one Church', async () => {
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const memberships = await repository.listByUserId({
      userId: singleMemberUserId,
    });

    expect(memberships).toEqual([
      { churchId: churchAId, accessLevel: 'member' },
    ]);
  });

  it('returns an empty list for a User with no Church Membership', async () => {
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const memberships = await repository.listByUserId({
      userId: strandedUserId,
    });

    expect(memberships).toEqual([]);
  });

  it('lists comparison facts — identity, timezone and Access Level — for every Church Membership', async () => {
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const comparisons = await repository.listComparisonsByUserId({
      userId: dualMemberUserId,
    });

    expect(comparisons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          churchId: churchAId,
          accessLevel: 'member',
          isOwner: false,
          churchName: 'Membership Church A',
          timezone: 'UTC',
          logoKey: null,
          accentColor: null,
          lastOpenedAt: null,
        }),
        expect.objectContaining({
          churchId: churchBId,
          accessLevel: 'admin',
          isOwner: true,
          churchName: 'Membership Church B',
          timezone: 'UTC',
          lastOpenedAt: null,
        }),
      ]),
    );
  });

  it("carries the Church's logo key and accent colour", async () => {
    await testDb
      .update(schema.church)
      .set({ logoKey: 'public/churches/a/logo/x.png', accentColor: '#0f766e' })
      .where(eq(schema.church.id, churchAId));
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const comparisons = await repository.listComparisonsByUserId({
      userId: dualMemberUserId,
    });

    expect(comparisons.find((row) => row.churchId === churchAId)).toEqual(
      expect.objectContaining({
        logoKey: 'public/churches/a/logo/x.png',
        accentColor: '#0f766e',
      }),
    );
  });

  it("carries the Main Address's bairro, city and UF, even when private, and null without one", async () => {
    await insertChurchAddress({
      db: testDb,
      churchId: churchAId,
      isPublic: false,
    });
    await insertChurchAddress({
      db: testDb,
      churchId: churchAId,
      isMain: false,
      position: 1,
      street: 'Rua B',
    });
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    const comparisons = await repository.listComparisonsByUserId({
      userId: dualMemberUserId,
    });

    expect(comparisons.find((row) => row.churchId === churchAId)).toEqual(
      expect.objectContaining({
        mainAddress: { bairro: 'Centro', city: 'Campinas', uf: 'SP' },
      }),
    );
    expect(comparisons.find((row) => row.churchId === churchBId)).toEqual(
      expect.objectContaining({ mainAddress: null }),
    );
  });

  it('records when a Church was opened, scoped to the (user, Church) pair', async () => {
    const repository = new DrizzleChurchMembershipRepository({ db: testDb });

    await repository.touchOpened({
      userId: dualMemberUserId,
      churchId: churchAId,
    });
    const comparisons = await repository.listComparisonsByUserId({
      userId: dualMemberUserId,
    });

    const churchA = comparisons.find((row) => row.churchId === churchAId);
    const churchB = comparisons.find((row) => row.churchId === churchBId);
    expect(churchA?.lastOpenedAt).toBeInstanceOf(Date);
    expect(churchB?.lastOpenedAt).toBeNull();
  });
});
