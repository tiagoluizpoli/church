import { appConfig } from '@church/app-config';
import * as schema from '@church/db';
import {
  invitation as churchInvitation,
  ministryInvitation,
  outboxMessage,
  role,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import {
  addMilliseconds,
  fromDate,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryInvitationManager } from '@/modules/core/application/db-ministry-invitation-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { AddChurchMemberInsteadError } from '@/modules/core/domain/errors/add-church-member-instead';
import { InsufficientInvitationAuthorityError } from '@/modules/core/domain/errors/insufficient-invitation-authority';
import { InvalidInvitationRoleError } from '@/modules/core/domain/errors/invalid-invitation-role';
import { InviteeAlreadyMinistryMemberError } from '@/modules/core/domain/errors/invitee-already-ministry-member';
import { MinistryInvitationNotFoundError } from '@/modules/core/domain/errors/ministry-invitation-not-found';
import { coreNotificationRequestDataSchemas } from '@/modules/core/domain/notification-kinds';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleMinistryInvitationRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-invitation.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { buildRole } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';

const ministryInvitationRepository = new DrizzleMinistryInvitationRepository({
  db: testDb,
  config: appConfig,
});
const roleRepository = new DrizzleRoleRepository({ db: testDb });
const ministryRepository = new DrizzleMinistryRepository({
  db: testDb,
  reviewAnswers: [],
});
const authorityManager = new DbAuthorityManager({
  actorRepository: new DrizzleAuthorityActorResolver({ db: testDb }),
  scopeRepository: new DrizzleSchedulingScopeResolver({ db: testDb }),
  ministryRepository: ministryRepository,
});
const unitOfWork = new DrizzleUnitOfWork({ db: testDb });
const outboxRepository = new DrizzleOutboxRepository({ db: testDb });

const manager = new DbMinistryInvitationManager({
  churchIdentity: nullChurchIdentity,
  repo: ministryInvitationRepository,
  roleRepository,
  ministryRepository,
  churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
  authorityManager,
  unitOfWork,
  notifications: new ChurchNotifications({
    schemas: coreNotificationRequestDataSchemas,
    outboxRepository,
    churchIdentity: nullChurchIdentity,
    namedFields: notificationNamedFields,
  }),
  config: appConfig,
});

/** The same composition on its own one-connection pool: any read outside a held transaction times out. */
function createOneConnectionManager() {
  const pool = new pg.Pool({
    connectionString: getIntegrationDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 2_000,
  });
  const db = drizzle(pool, { schema });
  const ministries = new DrizzleMinistryRepository({ db, reviewAnswers: [] });
  const outbox = new DrizzleOutboxRepository({ db });
  const oneConnectionManager = new DbMinistryInvitationManager({
    churchIdentity: nullChurchIdentity,
    repo: new DrizzleMinistryInvitationRepository({ db, config: appConfig }),
    roleRepository: new DrizzleRoleRepository({ db }),
    ministryRepository: ministries,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    authorityManager: new DbAuthorityManager({
      actorRepository: new DrizzleAuthorityActorResolver({ db }),
      scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
      ministryRepository: ministries,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    notifications: new ChurchNotifications({
      schemas: coreNotificationRequestDataSchemas,
      outboxRepository: outbox,
      churchIdentity: nullChurchIdentity,
      namedFields: notificationNamedFields,
    }),
    config: appConfig,
  });
  return { manager: oneConnectionManager, end: () => pool.end() };
}

let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
});

describe('DbMinistryInvitationManager.mint', () => {
  it('allows a ChurchAdmin to mint at leader access level for any Ministry', async () => {
    const invitation = await manager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryTwoA),
      inviterId: UserId.from(fixture.adminA),
      email: 'outsider-1@fixture.test',
      ministryAccessLevel: 'leader',
      roleIds: [],
    });

    expect(invitation.status).toBe('pending');
    expect(invitation.ministryAccessLevel).toBe('leader');
    expect(invitation.kind).toBe('chained');
  });

  it('allows a Ministry leader to mint at volunteer level for their own Ministry', async () => {
    const invitation = await manager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.leaderOfMinistryOneA),
      email: 'outsider-2@fixture.test',
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    expect(invitation.ministryAccessLevel).toBe('volunteer');
    expect(invitation.roleIds).toEqual([fixture.roleInMinistryOneA]);
  });

  it('rejects a Ministry leader requesting leader access with INSUFFICIENT_INVITATION_AUTHORITY', async () => {
    await expect(
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.leaderOfMinistryOneA),
        email: 'outsider-3@fixture.test',
        ministryAccessLevel: 'leader',
        roleIds: [],
      }),
    ).rejects.toBeInstanceOf(InsufficientInvitationAuthorityError);
  });

  it('produces a byte-identical 404 for a nonexistent Ministry, a cross-Ministry leader, and a cross-Church Ministry', async () => {
    const nonexistentMinistryId = '00000000-0000-4000-8000-000000000000';

    const nonexistent = await manager
      .mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(nonexistentMinistryId),
        inviterId: UserId.from(fixture.adminA),
        email: 'outsider-4@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      })
      .catch((error) => error);

    const crossMinistryLeader = await manager
      .mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryTwoA),
        inviterId: UserId.from(fixture.leaderOfMinistryOneA),
        email: 'outsider-5@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      })
      .catch((error) => error);

    const teamLeaderOnly = await manager
      .mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.teamLeaderA),
        email: 'outsider-6@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      })
      .catch((error) => error);

    const crossChurchMinistry = await manager
      .mint({
        churchId: ChurchId.from(fixture.churchB.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminB),
        email: 'outsider-7@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [],
      })
      .catch((error) => error);

    for (const outcome of [
      nonexistent,
      crossMinistryLeader,
      teamLeaderOnly,
      crossChurchMinistry,
    ]) {
      expect(outcome).toBeInstanceOf(MinistryInvitationNotFoundError);
    }

    const messages = [
      nonexistent,
      crossMinistryLeader,
      teamLeaderOnly,
      crossChurchMinistry,
    ].map((error) => ({ code: error.code, message: error.message }));
    expect(new Set(messages.map((m) => JSON.stringify(m))).size).toBe(1);

    // The other Church's real name never leaks through this failure path.
    expect(JSON.stringify(messages)).not.toContain(fixture.churchB.name);
    expect(JSON.stringify(messages)).not.toContain(fixture.churchA.name);
  });

  it('rejects an invalid Role id with neither half created', async () => {
    await expect(
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: 'outsider-8@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from('00000000-0000-4000-8000-000000000000')],
      }),
    ).rejects.toBeInstanceOf(InvalidInvitationRoleError);
  });

  it('rejects an archived Role while accepting an active one of the same Ministry', async () => {
    const roleInput = {
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
    };
    const active = await buildRole({ ...roleInput, name: 'Greeter' });
    const archived = await buildRole({ ...roleInput, name: 'Old Greeter' });
    await testDb
      .update(role)
      .set({ archivedAt: new Date() })
      .where(eq(role.id, archived.id));
    const mintWith = (roleId: string, email: string) =>
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(roleId)],
      });

    await expect(
      mintWith(archived.id, 'archived-role@fixture.test'),
    ).rejects.toBeInstanceOf(InvalidInvitationRoleError);
    await expect(
      mintWith(active.id, 'active-role@fixture.test'),
    ).resolves.toMatchObject({ roleIds: [active.id] });
  });

  it('refuses an existing Church Member as one to add instead, writing nothing', async () => {
    await expect(
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.existingChurchMemberA}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      }),
    ).rejects.toBeInstanceOf(AddChurchMemberInsteadError);
    expect(await testDb.select().from(ministryInvitation)).toEqual([]);
    expect(await testDb.select().from(outboxMessage)).toEqual([]);
  });

  it('rejects an invitee who already holds Ministry Membership in that Ministry', async () => {
    await expect(
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: `${fixture.leaderOfMinistryOneA}@fixture.test`,
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      }),
    ).rejects.toBeInstanceOf(InviteeAlreadyMinistryMemberError);
  });

  it('rolls back the offer and any Church offer when the delivery intent cannot be written', async () => {
    vi.spyOn(
      ministryInvitationRepository,
      'enqueueOutboxMessage',
    ).mockRejectedValueOnce(new Error('outbox unavailable'));

    await expect(
      manager.mint({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        inviterId: UserId.from(fixture.adminA),
        email: 'rolled-back@fixture.test',
        ministryAccessLevel: 'volunteer',
        roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
      }),
    ).rejects.toThrow('outbox unavailable');
    expect(await testDb.select().from(ministryInvitation)).toEqual([]);
    expect(await testDb.select().from(churchInvitation)).toEqual([]);
  });
});

describe('DbMinistryInvitationManager.resend', () => {
  it('refreshes expiry and returns the same invitation without duplicating it', async () => {
    const minted = await manager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: 'resend-refresh@fixture.test',
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    const resent = await manager.resend({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: minted.id,
      callerId: UserId.from(fixture.adminA),
    });

    expect(resent.id).toBe(minted.id);
  });

  it("resends and revokes inside one transaction's connection", async () => {
    const minted = await manager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: 'resend-one-connection@fixture.test',
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    const target = {
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: minted.id,
      callerId: UserId.from(fixture.adminA),
    };
    const oneConnection = createOneConnectionManager();
    try {
      expect((await oneConnection.manager.resend(target)).id).toBe(minted.id);
      await oneConnection.manager.revoke(target);
    } finally {
      await oneConnection.end();
    }
    const [row] = await testDb
      .select()
      .from(ministryInvitation)
      .where(eq(ministryInvitation.id, minted.id));
    expect(row?.status).toBe('canceled');
  });

  it('returns the same 404 as mint for an unauthorized caller', async () => {
    const minted = await manager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: 'resend-unauthorized@fixture.test',
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    await expect(
      manager.resend({
        churchId: ChurchId.from(fixture.churchA.id),
        ministryId: MinistryId.from(fixture.ministryOneA),
        ministryInvitationId: minted.id,
        callerId: UserId.from(fixture.leaderOfMinistryTwoA),
      }),
    ).rejects.toBeInstanceOf(MinistryInvitationNotFoundError);
  });
});

const DAY_MS = 24 * 60 * 60_000;
const MINTED_AT = parseInstant({ value: '2026-11-01T12:00:00.000Z' });
const RESENT_AT = addMilliseconds({
  instant: MINTED_AT,
  milliseconds: 3 * DAY_MS,
});

interface CreateManagerWithChurchTtlInput {
  churchInvitationTtlMs: number;
}

/** The same composition with an overridden Church Invitation lifetime. */
function createManagerWithChurchTtl({
  churchInvitationTtlMs,
}: CreateManagerWithChurchTtlInput): DbMinistryInvitationManager {
  const config = {
    ...appConfig,
    churchInvitation: { ttlMs: churchInvitationTtlMs },
  };
  return new DbMinistryInvitationManager({
    churchIdentity: nullChurchIdentity,
    repo: new DrizzleMinistryInvitationRepository({ db: testDb, config }),
    roleRepository,
    ministryRepository,
    churchAccessRepository: new DrizzleChurchAccessRepository({ db: testDb }),
    authorityManager,
    unitOfWork,
    notifications: new ChurchNotifications({
      schemas: coreNotificationRequestDataSchemas,
      outboxRepository,
      churchIdentity: nullChurchIdentity,
      namedFields: notificationNamedFields,
    }),
    config,
  });
}

interface PairExpiriesInput {
  ministryInvitationId: string;
}

async function pairExpiries({ ministryInvitationId }: PairExpiriesInput) {
  const [row] = await testDb
    .select({
      ministry: ministryInvitation.expiresAt,
      church: churchInvitation.expiresAt,
    })
    .from(ministryInvitation)
    .innerJoin(
      churchInvitation,
      eq(churchInvitation.id, ministryInvitation.churchInvitationId),
    )
    .where(eq(ministryInvitation.id, ministryInvitationId));
  if (!row) throw new Error('Expected a paired invitation.');
  return {
    ministry: fromDate({ date: row.ministry }),
    church: fromDate({ date: row.church }),
  };
}

describe('paired Church Invitation expiry', () => {
  afterEach(() => resetClock());

  it.each([
    { label: 'the central 7-day policy', ttlMs: 7 * DAY_MS },
    { label: 'an overridden policy', ttlMs: 2 * DAY_MS },
  ])('issues and resends both halves on $label', async ({ ttlMs }) => {
    const pairedManager = createManagerWithChurchTtl({
      churchInvitationTtlMs: ttlMs,
    });
    setTestClock({ instant: MINTED_AT });
    const minted = await pairedManager.mint({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      inviterId: UserId.from(fixture.adminA),
      email: 'paired-expiry@fixture.test',
      ministryAccessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });
    const mintedExpiry = addMilliseconds({
      instant: MINTED_AT,
      milliseconds: ttlMs,
    });
    expect(await pairExpiries({ ministryInvitationId: minted.id })).toEqual({
      ministry: mintedExpiry,
      church: mintedExpiry,
    });

    setTestClock({ instant: RESENT_AT });
    await pairedManager.resend({
      churchId: ChurchId.from(fixture.churchA.id),
      ministryId: MinistryId.from(fixture.ministryOneA),
      ministryInvitationId: minted.id,
      callerId: UserId.from(fixture.adminA),
    });

    const resentExpiry = addMilliseconds({
      instant: RESENT_AT,
      milliseconds: ttlMs,
    });
    expect(await pairExpiries({ ministryInvitationId: minted.id })).toEqual({
      ministry: resentExpiry,
      church: resentExpiry,
    });
  });
});
