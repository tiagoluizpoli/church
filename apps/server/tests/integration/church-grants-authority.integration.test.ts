import { accessGrant, member } from '@church/db';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchPermissionQuestion } from '@/main/di/permission-catalog.types';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';

const churchId = ChurchId.from('a3111111-1111-4111-8111-111111111111');
const userId = UserId.from('grant-holder');

// The real gatekeeper, catalog and resolver over stored grants. Bills have no
// operation yet, so only here are they asked.
const authority = new DbAuthorityManager<ChurchPermissionQuestion>({
  permissionCatalog,
  actorRepository: new DrizzleAuthorityActorResolver({ db: testDb }),
  scopeRepository: {} as never,
  ministryRepository: {} as never,
});

const QUESTIONS = {
  'manage the calendar': {
    permission: 'core:calendar.change',
    record: { churchId },
  },
  'manage Scheduling in any Ministry': {
    permission: 'scheduling:schedules.view',
    record: { churchId, ministryId: null },
  },
  'see bills': { permission: 'billing:bills.view', record: { churchId } },
  'change bills': { permission: 'billing:bills.change', record: { churchId } },
  'grant Admin': {
    permission: 'core:access-roles.change',
    record: { churchId, ministryId: null, accessRole: 'admin', isSelf: false },
  },
  'grant Finance': {
    permission: 'core:access-roles.change',
    record: {
      churchId,
      ministryId: null,
      accessRole: 'finance',
      isSelf: false,
    },
  },
  'grant Owner': {
    permission: 'core:access-roles.change',
    record: { churchId, ministryId: null, accessRole: 'owner', isSelf: false },
  },
  'read own notifications': {
    permission: 'core:own-notifications.view',
    record: { churchId, userId },
  },
  'open the volunteer dashboard': {
    permission: 'core:own-dashboard.view',
    record: { churchId, volunteerId: VolunteerId.from('anybody') },
  },
} satisfies Record<string, ChurchPermissionQuestion>;

async function mayDo(): Promise<string[]> {
  const allowed: string[] = [];
  for (const [name, question] of Object.entries(QUESTIONS)) {
    const decision = await authority.decidePermission({
      churchId,
      userId,
      question,
    });
    if (decision.allowed) allowed.push(name);
  }
  return allowed;
}

const grant = (role: string) =>
  testDb.insert(accessGrant).values({ churchId, userId, role });

describe('a stored Church-wide grant, asked through the gatekeeper', () => {
  beforeEach(async () => {
    await truncateAll();
    await buildChurch({
      db: testDb,
      id: churchId,
      name: 'Grants Church',
      slug: 'grants-church',
      timezone: 'UTC',
    });
    await buildUser({
      db: testDb,
      id: userId,
      name: 'Holder',
      email: 'holder@grants.test',
    });
    await buildChurchMembership({
      db: testDb,
      churchId,
      userId,
      accessLevel: 'member',
    });
  });

  it.each([
    {
      role: 'owner',
      may: [
        'manage the calendar',
        'manage Scheduling in any Ministry',
        'see bills',
        'change bills',
        'grant Admin',
        'grant Finance',
        'read own notifications',
      ],
    },
    {
      role: 'admin',
      may: [
        'manage the calendar',
        'manage Scheduling in any Ministry',
        'grant Admin',
        'read own notifications',
      ],
    },
    {
      role: 'finance',
      may: ['see bills', 'change bills', 'read own notifications'],
    },
  ])('gives $role exactly what its role holds', async ({ role, may }) => {
    await grant(role);
    expect(await mayDo()).toEqual(may);
  });

  it('adds up the roles of one person', async () => {
    await grant('admin');
    await grant('finance');
    expect(await mayDo()).toEqual([
      'manage the calendar',
      'manage Scheduling in any Ministry',
      'see bills',
      'change bills',
      'grant Admin',
      'read own notifications',
    ]);
  });

  it.each([
    'owner',
    'admin',
    'finance',
  ])('gives nothing for %s without the Church Membership', async (role) => {
    await grant(role);
    await testDb.delete(member).where(eq(member.userId, userId));
    expect(await mayDo()).toEqual([]);
  });

  it.each([
    'ministry-leader',
    'volunteer',
    'member',
    'toString',
    'no-such-role',
  ])('gives nothing for %s held for the whole Church', async (role) => {
    await grant(role);
    expect(await mayDo()).toEqual(['read own notifications']);
  });
});

describe('who may grant Finance and Owner, asked through the gatekeeper', () => {
  const NOBODY = { finance: false, owner: false };

  interface Asker {
    who: string;
    person: (fixture: TwoChurchIdentityFixture) => string;
    granted?: 'admin' | 'finance';
    may: typeof NOBODY;
  }

  const ASKERS: Asker[] = [
    {
      who: 'the Owner',
      person: ({ adminA }) => adminA,
      may: { finance: true, owner: false },
    },
    {
      who: 'an Admin',
      person: ({ memberNoVolunteerA }) => memberNoVolunteerA,
      granted: 'admin',
      may: NOBODY,
    },
    {
      who: 'Finance',
      person: ({ memberNoVolunteerA }) => memberNoVolunteerA,
      granted: 'finance',
      may: NOBODY,
    },
    {
      who: 'a Ministry leader',
      person: ({ leaderOfMinistryOneA }) => leaderOfMinistryOneA,
      may: NOBODY,
    },
    {
      who: 'a Volunteer',
      person: ({ teamLeaderA }) => teamLeaderA,
      may: NOBODY,
    },
    {
      who: 'a Church Member',
      person: ({ memberNoVolunteerA }) => memberNoVolunteerA,
      may: NOBODY,
    },
    {
      who: 'the Owner of another Church, a member of this one',
      person: ({ dualMemberAB }) => dualMemberAB,
      may: NOBODY,
    },
  ];

  it.each(ASKERS)('$who', async ({ person, granted, may }) => {
    await truncateAll();
    const fixture = await seedTwoChurchIdentityFixture({ db: testDb });
    const inChurchA = ChurchId.from(fixture.churchA.id);
    const asker = UserId.from(person(fixture));
    await testDb
      .update(accessGrant)
      .set({ userId: fixture.dualMemberAB })
      .where(
        and(
          eq(accessGrant.churchId, fixture.churchB.id),
          eq(accessGrant.role, 'owner'),
        ),
      );
    if (granted) {
      await testDb
        .insert(accessGrant)
        .values({ churchId: inChurchA, userId: asker, role: granted });
    }
    const mayGrant = async (accessRole: 'finance' | 'owner') => {
      const { allowed } = await authority.decidePermission({
        churchId: inChurchA,
        userId: asker,
        question: {
          permission: 'core:access-roles.change',
          record: {
            churchId: inChurchA,
            ministryId: null,
            accessRole,
            isSelf: false,
          },
        },
      });
      return allowed;
    };

    expect({
      finance: await mayGrant('finance'),
      owner: await mayGrant('owner'),
    }).toEqual(may);
  });
});
