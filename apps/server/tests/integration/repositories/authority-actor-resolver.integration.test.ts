import * as schema from '@church/db';
import { clearPublicTables } from '@church/db/clear-public-tables';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { parseInstant } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { AuthorityService } from '@/modules/core/domain/authority/authority-service';
import type {
  AuthorityActor,
  AuthorityDecision,
} from '@/modules/core/domain/authority/types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { TeamId } from '@/modules/core/domain/branded-ids/team-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { CorePermissionQuestion } from '@/modules/core/domain/permissions/core-access';
import { corePermissionCatalog } from '@/modules/core/domain/permissions/core-permission-catalog';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry, buildRole, buildTeam } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import {
  asTxContext,
  DrizzleTransactionContext,
} from '@/shared/infrastructure/repositories/drizzle-transaction-context';

const DATABASE_URL = getIntegrationDatabaseUrl();
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 2 });
const testDb = drizzle(pool, { schema });

const churchId = ChurchId.from('11111111-1111-4111-8111-a11111111111');
const adminUserId = UserId.from('authority-admin-user');
const leaderUserId = UserId.from('authority-leader-user');
const volunteerUserId = UserId.from('authority-volunteer-user');
const strandedUserId = UserId.from('authority-stranded-user');
const retiredUserId = UserId.from('authority-retired-user');
const adminMemberId = 'authority-admin-member';
const retiredMemberId = 'authority-retired-member';
const ministryId = MinistryId.from('33333333-3333-4333-8333-a33333333331');
const teamId = TeamId.from('55555555-5555-4555-8555-a55555555551');
const roleId = RoleId.from('66666666-6666-4666-8666-a66666666661');
const leaderVolunteerId = VolunteerId.from(
  '44444444-4444-4444-8444-a44444444441',
);
const memberVolunteerId = VolunteerId.from(
  '44444444-4444-4444-8444-a44444444442',
);
const retiredVolunteerId = VolunteerId.from(
  '44444444-4444-4444-8444-a44444444443',
);

// Roots at `organization`/`user`: see the note on `truncateAll` in
// `tests/integration/repositories/setup.ts`.
async function resetDb(): Promise<void> {
  await clearPublicTables({ pool });
}

async function seed(): Promise<void> {
  await buildUser({
    db: testDb,
    id: adminUserId,
    name: 'Authority Admin',
    email: 'authority-admin@test.com',
  });
  await buildUser({
    db: testDb,
    id: leaderUserId,
    name: 'Authority Leader',
    email: 'authority-leader@test.com',
  });
  await buildUser({
    db: testDb,
    id: volunteerUserId,
    name: 'Authority Volunteer',
    email: 'authority-volunteer@test.com',
  });
  await buildUser({
    db: testDb,
    id: strandedUserId,
    name: 'Authority Stranded',
    email: 'authority-stranded@test.com',
  });
  await buildUser({
    db: testDb,
    id: retiredUserId,
    name: 'Authority Retired',
    email: 'authority-retired@test.com',
  });

  await buildChurch({
    db: testDb,
    id: churchId,
    name: 'Authority Church',
    slug: 'authority-church',
    timezone: 'UTC',
  });

  await buildChurchMembership({
    db: testDb,
    churchId,
    userId: adminUserId,
    id: adminMemberId,
    accessLevel: 'admin',
  });
  await buildChurchMembership({
    db: testDb,
    churchId,
    userId: leaderUserId,
    accessLevel: 'member',
  });
  await buildChurchMembership({
    db: testDb,
    churchId,
    userId: volunteerUserId,
    accessLevel: 'member',
  });
  await buildChurchMembership({
    db: testDb,
    churchId,
    userId: retiredUserId,
    id: retiredMemberId,
    accessLevel: 'member',
  });
  // strandedUserId deliberately gets no Church Membership and no Volunteer row.

  await buildMinistry({
    db: testDb,
    id: ministryId,
    churchId,
    name: 'Authority Ministry',
  });
  await buildTeam({
    db: testDb,
    id: teamId,
    churchId,
    ministryId,
    name: 'Authority Team',
  });
  await buildRole({
    db: testDb,
    id: roleId,
    churchId,
    ministryId,
    name: 'Authority Role',
  });

  await buildVolunteer({
    db: testDb,
    id: leaderVolunteerId,
    churchId,
    userId: leaderUserId,
  });
  await buildVolunteer({
    db: testDb,
    id: memberVolunteerId,
    churchId,
    userId: volunteerUserId,
  });
  // Retired profile — a departed Church Member who kept their Church
  // Membership (its own axis) but must never resolve as a Volunteer again.
  await buildVolunteer({
    db: testDb,
    id: retiredVolunteerId,
    churchId,
    userId: retiredUserId,
    leftAt: parseInstant({ value: '2024-01-01T00:00:00Z' }),
  });

  await buildMinistryMembership({
    db: testDb,
    churchId,
    ministryId,
    volunteerId: leaderVolunteerId,
    ministryAccessLevel: 'leader',
    roleIds: [],
    teams: [{ teamId, accessLevel: 'leader' }],
  });
  await buildMinistryMembership({
    db: testDb,
    churchId,
    ministryId,
    volunteerId: memberVolunteerId,
    ministryAccessLevel: 'volunteer',
    roleIds: [roleId],
    teams: [{ teamId, accessLevel: 'member' }],
  });
}

interface AskInput {
  actor: AuthorityActor;
  question: CorePermissionQuestion;
}

const ask = (input: AskInput): AuthorityDecision =>
  AuthorityService.decide({ catalog: corePermissionCatalog, ...input });

const changesCalendar = {
  permission: 'core:calendar.change',
  record: { churchId },
} as const;
const changesStructure = {
  permission: 'core:ministry-structure.change',
  record: { churchId, ministryId },
} as const;
const ownDashboard = (volunteerId: VolunteerId) =>
  ({
    permission: 'core:own-dashboard.view',
    record: { churchId, volunteerId },
  }) as const;

describe('DrizzleAuthorityActorResolver + AuthorityService (integration)', () => {
  beforeEach(async () => {
    await resetDb();
    await seed();
  });

  it('resolves a Church Membership admin with no Volunteer profile, allowed to manage the Church but not participate anywhere', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: adminUserId,
      activeChurchId: churchId,
    });

    expect(actor.volunteerId).toBeNull();
    expect(actor.churchMembership).toEqual({
      churchId,
      memberId: adminMemberId,
      accessRoles: ['owner'],
      modulesOn: ['scheduling'],
      modulesLocked: [],
      modulesLockWaiting: [],
    });
    expect(actor.ministryMemberships).toEqual([]);

    const manage = ask({ actor, question: changesCalendar });
    const participate = ask({
      actor,
      question: ownDashboard(memberVolunteerId),
    });

    expect(manage).toEqual({ allowed: true });
    expect(participate).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('reads the Modules that are on with the Church Membership: no record means off', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const modulesOn = async () =>
      (
        await resolver.resolveActor({
          userId: adminUserId,
          activeChurchId: churchId,
        })
      ).churchMembership?.modulesOn;

    expect(await modulesOn()).toEqual(['scheduling']);
    await testDb
      .update(schema.churchModule)
      .set({ isOn: false })
      .where(eq(schema.churchModule.churchId, churchId));
    expect(await modulesOn()).toEqual([]);
    await testDb
      .delete(schema.churchModule)
      .where(eq(schema.churchModule.churchId, churchId));
    expect(await modulesOn()).toEqual([]);
  });

  it('decides inside a transaction from the current state, after a change made since the request began', async () => {
    const actorRepository = new DrizzleAuthorityActorResolver({ db: testDb });
    const manager = new DbAuthorityManager({
      permissionCatalog,
      actorRepository,
      scopeRepository: {} as never,
      ministryRepository: {} as never,
    });
    // The caller as the request resolved it, while Scheduling was still on.
    const actor = await actorRepository.resolveActor({
      userId: adminUserId,
      activeChurchId: churchId,
    });
    await testDb
      .update(schema.churchModule)
      .set({ isOn: false })
      .where(eq(schema.churchModule.churchId, churchId));
    const request = {
      churchId,
      userId: adminUserId,
      actor,
      question: {
        permission: 'scheduling:schedules.change',
        record: { churchId, ministryId },
      },
    } as const;

    const outside = await manager.decidePermission(request);
    const inside = await testDb.transaction((tx) =>
      manager.decidePermission({
        ...request,
        tx: asTxContext(new DrizzleTransactionContext({ tx })),
      }),
    );

    expect(outside).toEqual({ allowed: true });
    expect(inside).toEqual({ allowed: false, reason: 'MODULE_OFF' });
  });

  it('resolves a Ministry leader with zero Roles, allowed to manage their Ministry', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: leaderUserId,
      activeChurchId: churchId,
    });

    expect(actor.volunteerId).toBe(leaderVolunteerId);
    expect(actor.ministryMemberships).toEqual([
      {
        churchId,
        ministryId,
        accessLevel: 'leader',
        qualifiedRoleIds: [],
      },
    ]);

    const decision = ask({ actor, question: changesStructure });

    expect(decision).toEqual({ allowed: true });
  });

  it('keeps leadership to the Ministry they lead, where they also volunteer in one that somebody else leads', async () => {
    const otherMinistryId = MinistryId.from(
      '33333333-3333-4333-8333-a33333333332',
    );
    await buildMinistry({
      db: testDb,
      id: otherMinistryId,
      churchId,
      name: 'Other Ministry',
    });
    for (const [volunteerId, ministryAccessLevel] of [
      [leaderVolunteerId, 'volunteer'],
      [memberVolunteerId, 'leader'],
    ] as const) {
      await buildMinistryMembership({
        db: testDb,
        churchId,
        ministryId: otherMinistryId,
        volunteerId,
        ministryAccessLevel,
        roleIds: [],
      });
    }
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const levelsOf = async (userId: UserId) => {
      const { ministryMemberships } = await resolver.resolveActor({
        userId,
        activeChurchId: churchId,
      });
      return ministryMemberships.map((fact) => [
        fact.ministryId,
        fact.accessLevel,
      ]);
    };

    expect(await levelsOf(leaderUserId)).toEqual([
      [ministryId, 'leader'],
      [otherMinistryId, 'volunteer'],
    ]);
    expect(await levelsOf(volunteerUserId)).toEqual([
      [ministryId, 'volunteer'],
      [otherMinistryId, 'leader'],
    ]);
  });

  it("resolves a rank-and-file volunteer's own Role qualification and lets them participate in their own resource only", async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: volunteerUserId,
      activeChurchId: churchId,
    });

    expect(actor.volunteerId).toBe(memberVolunteerId);
    expect(actor.ministryMemberships).toEqual([
      {
        churchId,
        ministryId,
        accessLevel: 'volunteer',
        qualifiedRoleIds: [roleId],
      },
    ]);

    expect(ask({ actor, question: ownDashboard(memberVolunteerId) })).toEqual({
      allowed: true,
    });
    expect(ask({ actor, question: ownDashboard(leaderVolunteerId) })).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('never resolves a retired Volunteer profile, even though Church Membership survives retirement', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: retiredUserId,
      activeChurchId: churchId,
    });

    expect(actor.volunteerId).toBeNull();
    expect(actor.churchMembership).toEqual({
      churchId,
      memberId: retiredMemberId,
      accessRoles: [],
      modulesOn: ['scheduling'],
      modulesLocked: [],
      modulesLockWaiting: [],
    });
    expect(actor.ministryMemberships).toEqual([]);

    const decision = ask({
      actor,
      question: ownDashboard(retiredVolunteerId),
    });

    expect(decision).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });

  it('resolves a User with no Church Membership row, denied everywhere with NO_CHURCH_MEMBERSHIP', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: strandedUserId,
      activeChurchId: churchId,
    });

    expect(actor.volunteerId).toBeNull();
    expect(actor.churchMembership).toBeNull();
    expect(actor.ministryMemberships).toEqual([]);

    const decision = ask({ actor, question: changesCalendar });

    expect(decision).toEqual({
      allowed: false,
      reason: 'NO_CHURCH_MEMBERSHIP',
    });
  });
  it('parked Team leadership grants no Ministry management authority', async () => {
    await testDb
      .delete(schema.accessGrant)
      .where(eq(schema.accessGrant.userId, leaderUserId));
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: leaderUserId,
      activeChurchId: churchId,
    });
    expect(ask({ actor, question: changesStructure })).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    expect('teamMemberships' in actor).toBe(false);
  });
  it('inactive Ministry Membership does not grant management or serving access', async () => {
    await testDb
      .update(schema.ministryMembership)
      .set({ status: 'inactive' })
      .where(eq(schema.ministryMembership.volunteerId, leaderVolunteerId));
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const actor = await resolver.resolveActor({
      userId: leaderUserId,
      activeChurchId: churchId,
    });
    expect(actor.ministryMemberships).toEqual([]);
    expect(ask({ actor, question: ownDashboard(leaderVolunteerId) })).toEqual({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
  });
  it('facts in the previous Church grant nothing in a different Active Church', async () => {
    const resolver = new DrizzleAuthorityActorResolver({ db: testDb });
    const otherChurchId = ChurchId.from('22222222-2222-4222-8222-a22222222222');
    const actor = await resolver.resolveActor({
      userId: leaderUserId,
      activeChurchId: otherChurchId,
    });
    expect(actor.churchMembership).toBeNull();
    expect(actor.volunteerId).toBeNull();
    expect(actor.ministryMemberships).toEqual([]);
    expect(
      ask({
        actor,
        question: {
          permission: 'core:ministry-structure.change',
          record: { churchId: otherChurchId, ministryId },
        },
      }),
    ).toEqual({ allowed: false, reason: 'NO_CHURCH_MEMBERSHIP' });
  });
});
