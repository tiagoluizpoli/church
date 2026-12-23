import { appConfig } from '@church/app-config';
import {
  accessGrant,
  grantMinistryLeader,
  identityAudit,
  member,
  ministryMembership,
  volunteer,
} from '@church/db';
import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryMembershipManager } from '@/modules/core/application/db-ministry-membership-manager';
import { DbRedemptionManager } from '@/modules/core/application/db-redemption-manager';
import { DbVolunteerTransferManager } from '@/modules/core/application/db-volunteer-transfer-manager';
import { UndoWindows } from '@/modules/core/application/undo-windows';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleMinistryMembershipRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRedemptionRepository } from '@/modules/core/infrastructure/repositories/drizzle-redemption.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { buildDrizzleMembershipChanges } from '@/tests/test-support/membership-changes';
import { createMinistryInvitationTestHarness } from '@/tests/test-support/ministry-invitation-test-harness';

/**
 * Every way the app gives or takes the leadership of a Ministry, through the
 * real managers on PostgreSQL: what the grant is afterwards, that a failure
 * after it undoes it with the membership, and that the membership is locked
 * before the grant changes.
 */
const NOW = '2026-11-03T12:00:00.000Z';
const EXPIRES_AT = new Date('2026-12-01T00:00:00Z');
const NOW_DATE = new Date(NOW);

const db = testDb;
const unitOfWork = new DrizzleUnitOfWork({ db });
const harness = createMinistryInvitationTestHarness({ db });
const { churchRepository, ministryInvitationRepository, notifications } =
  harness;
const volunteerRepository = new DrizzleVolunteerRepository({ db });
const membershipChanges = buildDrizzleMembershipChanges({ db });
const memberships = new DbMinistryMembershipManager({
  churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
  authorityManager: new DbAuthorityManager({
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: {} as never,
    ministryRepository: {} as never,
  }),
  churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
  membershipRepository: new DrizzleMinistryMembershipRepository({ db }),
  roleRepository: new DrizzleRoleRepository({ db }),
  membershipChanges,
  notifications,
  undoWindows: new UndoWindows({
    outboxRepository: new DrizzleOutboxRepository({ db }),
    config: appConfig,
  }),
  unitOfWork,
});
const redemptions = new DbRedemptionManager({
  churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
  churchRepository,
  identityGateway: {} as never,
  invitationRepository: ministryInvitationRepository,
  invitationVerificationCodeManager: {} as never,
  redemptionRepository: new DrizzleRedemptionRepository({
    db,
    volunteerRepository,
  }),
  securityLogRepository: {} as never,
  unitOfWork,
  verificationCodeRepository: {} as never,
  failureLog: { record: () => {} },
  membershipChanges,
});
const transfers = new DbVolunteerTransferManager({
  churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
  churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
  churchRepository,
  // The password is not under test here.
  identityGateway: { verifyPassword: async () => true } as never,
  invitationRepository: ministryInvitationRepository,
  notifications,
  securityLogRepository: {} as never,
  unitOfWork,
  volunteerRepository,
  volunteerTransferRepository: new DrizzleVolunteerTransferRepository({ db }),
  membershipChanges,
});

let fixture: TwoChurchIdentityFixture;

beforeEach(async () => {
  setTestClock({ instant: parseInstant({ value: NOW }) });
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db });
});

afterEach(() => {
  resetClock();
});

interface Person {
  churchId: string;
  ministryId: string;
  userId: string;
}

/** Their memberships of the Ministry and their grants for it, as stored. */
async function stored({ churchId, ministryId, userId }: Person) {
  const held = await db
    .select({ status: ministryMembership.status })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(
      and(
        eq(volunteer.userId, userId),
        eq(ministryMembership.churchId, churchId),
        eq(ministryMembership.ministryId, ministryId),
      ),
    )
    .orderBy(asc(ministryMembership.id));
  const grants = await db
    .select({ role: accessGrant.role, churchId: accessGrant.churchId })
    .from(accessGrant)
    .where(
      and(
        eq(accessGrant.userId, userId),
        eq(accessGrant.ministryId, ministryId),
      ),
    )
    .orderBy(asc(accessGrant.id));
  for (const grant of grants) {
    expect(grant).toEqual({ role: 'ministry-leader', churchId });
  }
  return {
    memberships: held.map(({ status }) => status),
    grants: grants.length,
  };
}

async function targetOf({ churchId, ministryId, userId }: Person) {
  const [row] = await db
    .select({ memberId: member.id, membershipId: ministryMembership.id })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .innerJoin(
      member,
      and(
        eq(member.userId, volunteer.userId),
        eq(member.organizationId, ministryMembership.churchId),
      ),
    )
    .where(
      and(
        eq(volunteer.userId, userId),
        eq(ministryMembership.ministryId, ministryId),
      ),
    )
    .limit(1);
  if (!row) throw new Error(`${userId} is in no membership to change`);
  return { churchId: ChurchId.from(churchId), ...row };
}

async function memberIdOf({ churchId, userId }: Person): Promise<string> {
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, churchId)))
    .limit(1);
  return row?.id ?? '';
}

/** Leads Ministry One of Church A. */
const leaderOne = (): Person => ({
  churchId: fixture.churchA.id,
  ministryId: fixture.ministryOneA,
  userId: fixture.leaderOfMinistryOneA,
});
/** Volunteers in the Ministry of Church B. */
const volunteerInB = (): Person => ({
  churchId: fixture.churchB.id,
  ministryId: fixture.ministryInB,
  userId: fixture.dualMemberAB,
});
/** A Church Member without a Volunteer profile. */
const newcomer = (): Person => ({
  churchId: fixture.churchA.id,
  ministryId: fixture.ministryOneA,
  userId: fixture.memberNoVolunteerA,
});

interface OfferInput extends Person {
  inviterId: string;
  level: 'leader' | 'volunteer';
}

const offer = ({ userId, level, ...rest }: OfferInput) =>
  buildMinistryInvitation({
    db,
    ...rest,
    inviteeUserId: userId,
    ministryAccessLevel: level,
    expiresAt: EXPIRES_AT,
  });

const addAsLeader = async (person: Person) =>
  memberships.addToMinistry({
    churchId: ChurchId.from(person.churchId),
    actorId: UserId.from(fixture.adminA),
    memberId: await memberIdOf(person),
    ministryId: MinistryId.from(person.ministryId),
    accessLevel: 'leader',
    roleIds: [],
  });

interface Prepared {
  person: Person;
  /** Sends the one request under test. */
  run: () => Promise<unknown>;
}

interface State {
  memberships: string[];
  grants: number;
}

interface WritePath {
  prepare: () => Promise<Prepared>;
  before: State;
  after: State;
}

const LEADS: State = { memberships: ['active'], grants: 1 };
const VOLUNTEERS: State = { memberships: ['active'], grants: 0 };
const NOTHING: State = { memberships: [], grants: 0 };
const ENDED: State = { memberships: ['inactive'], grants: 0 };

/** Over a membership that exists: somebody else may be changing it. */
const ON_A_MEMBERSHIP: Record<string, WritePath> = {
  'raising a volunteer': {
    before: VOLUNTEERS,
    after: LEADS,
    prepare: async () => {
      const person = volunteerInB();
      const target = await targetOf(person);
      return {
        person,
        run: () =>
          memberships.changeMinistryAccess({
            ...target,
            actorId: UserId.from(fixture.adminB),
            accessLevel: 'leader',
          }),
      };
    },
  },
  'lowering a leader': {
    before: LEADS,
    after: VOLUNTEERS,
    prepare: async () => {
      const person = leaderOne();
      const target = await targetOf(person);
      return {
        person,
        run: () =>
          memberships.changeMinistryAccess({
            ...target,
            actorId: UserId.from(fixture.adminA),
            accessLevel: 'volunteer',
            roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
          }),
      };
    },
  },
  "ending a leader's membership": {
    before: LEADS,
    after: ENDED,
    prepare: async () => {
      const person = leaderOne();
      const target = await targetOf(person);
      return {
        person,
        run: () =>
          memberships.endMinistryMembership({
            ...target,
            actorId: UserId.from(fixture.adminA),
          }),
      };
    },
  },
  'undoing the add of a leader': {
    before: LEADS,
    after: NOTHING,
    prepare: async () => {
      const person = newcomer();
      const added = await addAsLeader(person);
      if (added.kind !== 'applied') throw new Error(added.kind);
      return {
        person,
        run: () =>
          memberships.undoAdd({
            churchId: ChurchId.from(person.churchId),
            actorId: UserId.from(fixture.adminA),
            ministryId: MinistryId.from(person.ministryId),
            membershipId: added.membershipId,
            undoKey: added.undoWindow.undoKey,
          }),
      };
    },
  },
  'a volunteer accepting a leader offer': {
    before: VOLUNTEERS,
    after: LEADS,
    prepare: async () => {
      const person = volunteerInB();
      const { id } = await offer({
        ...person,
        inviterId: fixture.adminB,
        level: 'leader',
      });
      return { person, run: () => accept({ person, invitationId: id }) };
    },
  },
  'a leader leaving by Volunteer Transfer': {
    before: LEADS,
    after: ENDED,
    prepare: async () => {
      const person = volunteerInB();
      await grantMinistryLeader({ db, ...person });
      const { id } = await offer({
        ...newcomer(),
        userId: person.userId,
        inviterId: fixture.adminA,
        level: 'leader',
      });
      return { person, run: () => transfer({ person, invitationId: id }) };
    },
  },
};

/** The membership is new with the grant, so nobody else can hold it yet. */
const WITH_A_NEW_MEMBERSHIP: Record<string, WritePath> = {
  'adding somebody as leader': {
    before: NOTHING,
    after: LEADS,
    prepare: async () => {
      const person = newcomer();
      return { person, run: () => addAsLeader(person) };
    },
  },
  'accepting a leader offer': {
    before: NOTHING,
    after: LEADS,
    prepare: async () => {
      const person = newcomer();
      const { id } = await offer({
        ...person,
        inviterId: fixture.adminA,
        level: 'leader',
      });
      return { person, run: () => accept({ person, invitationId: id }) };
    },
  },
  'arriving as leader by Volunteer Transfer': {
    before: NOTHING,
    after: LEADS,
    prepare: async () => {
      const person = { ...newcomer(), userId: fixture.dualMemberAB };
      const { id } = await offer({
        ...person,
        inviterId: fixture.adminA,
        level: 'leader',
      });
      return { person, run: () => transfer({ person, invitationId: id }) };
    },
  },
};

interface RedeemInput {
  person: Person;
  invitationId: string;
}

const accept = ({ person, invitationId }: RedeemInput) =>
  redemptions.acceptPendingMinistryInvitation({
    churchId: ChurchId.from(person.churchId),
    ministryInvitationId: MinistryInvitationId.from(invitationId),
    userId: UserId.from(person.userId),
    acceptedAt: NOW_DATE,
  });

const transfer = async ({ person, invitationId }: RedeemInput) => {
  const outcome = await transfers.confirmTransfer({
    ministryInvitationId: MinistryInvitationId.from(invitationId),
    userId: UserId.from(person.userId),
    destinationChurchName: fixture.churchA.name,
    password: 'not-under-test',
    idempotencyKey: crypto.randomUUID(),
    now: NOW_DATE,
  });
  if (outcome.kind !== 'transferred') throw new Error(outcome.kind);
};

const PATHS = Object.entries({ ...ON_A_MEMBERSHIP, ...WITH_A_NEW_MEMBERSHIP });

describe('the grant of a Ministry leader', () => {
  it.each(PATHS)('follows the membership after %s', async (_, path) => {
    const { person, run } = await path.prepare();
    expect(await stored(person)).toEqual(path.before);

    await run();

    expect(await stored(person)).toEqual(path.after);
  });

  it.each(
    PATHS,
  )('stays as it was, like the membership, when %s fails at its last step', async (_, path) => {
    const { person, run } = await path.prepare();
    // Each path writes its audit row last, after the grant.
    await db.execute(sql`
      CREATE FUNCTION refuse_audit() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'planted failure'; END $$`);
    await db.execute(sql`
      CREATE TRIGGER refuse_audit BEFORE INSERT ON ${identityAudit}
        FOR EACH ROW EXECUTE FUNCTION refuse_audit()`);
    try {
      await expect(run()).rejects.toMatchObject({
        cause: { message: 'planted failure' },
      });
    } finally {
      await db.execute(sql`DROP FUNCTION refuse_audit() CASCADE`);
    }

    expect(await stored(person)).toEqual(path.before);
  });

  it.each(
    Object.entries(ON_A_MEMBERSHIP),
  )('is not touched by %s before the membership is locked', async (_, path) => {
    const { person, run } = await path.prepare();
    const { membershipId } = await targetOf(person);
    const holder = new pg.Client({
      connectionString: getIntegrationDatabaseUrl(),
    });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        'SELECT 1 FROM ministry_membership WHERE id = $1 FOR UPDATE',
        [membershipId],
      );
      const running = run();
      await expect
        .poll(
          async () => {
            await holder.query('SELECT pg_stat_clear_snapshot()');
            const { rows } = await holder.query(
              `SELECT query FROM pg_stat_activity
               WHERE datname = current_database() AND wait_event_type = 'Lock'`,
            );
            return rows.map(({ query }) => query);
          },
          { timeout: 5000 },
        )
        .toEqual([expect.stringMatching(/from "ministry_membership".* for /)]);
      // Had the waiting request written the grant already, one of these waits for it.
      await holder.query(`SET LOCAL lock_timeout = '500ms'`);
      const grantOf = [person.userId, person.churchId, person.ministryId];
      const { rowCount } = await holder.query(
        `SELECT 1 FROM access_grant
         WHERE user_id = $1 AND church_id = $2 AND ministry_id = $3 FOR UPDATE`,
        grantOf,
      );
      expect(rowCount).toBe(path.before.grants);
      await holder.query(
        `INSERT INTO access_grant (user_id, church_id, ministry_id, role)
         VALUES ($1, $2, $3, 'ministry-leader') ON CONFLICT DO NOTHING`,
        grantOf,
      );
      await holder.query('ROLLBACK');
      await running;
    } finally {
      await holder.end();
    }

    expect(await stored(person)).toEqual(path.after);
  });

  it('left behind without a membership, goes when the person returns as a volunteer', async () => {
    const person = newcomer();
    await grantMinistryLeader({ db, ...person });

    const added = await memberships.addToMinistry({
      churchId: ChurchId.from(person.churchId),
      actorId: UserId.from(fixture.adminA),
      memberId: await memberIdOf(person),
      ministryId: MinistryId.from(person.ministryId),
      accessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryOneA)],
    });

    expect(added.kind).toBe('applied');
    expect(await stored(person)).toEqual(VOLUNTEERS);
  });

  it('stays when a leader accepts a volunteer offer', async () => {
    const person = leaderOne();
    const { id } = await offer({
      ...person,
      inviterId: fixture.adminA,
      level: 'volunteer',
    });

    await accept({ person, invitationId: id });

    expect(await stored(person)).toEqual(LEADS);
  });
});

describe('the Owner of a Church, with one Admin beside them', () => {
  let owner: Person;

  beforeEach(async () => {
    owner = volunteerInB();
    const inChurchB = eq(accessGrant.churchId, owner.churchId);
    await db.delete(accessGrant).where(inChurchB);
    await db.insert(accessGrant).values([
      { churchId: owner.churchId, userId: owner.userId, role: 'owner' },
      { churchId: owner.churchId, userId: fixture.adminB, role: 'admin' },
    ]);
  });

  const churchRoles = async () => {
    const grants = await db
      .select({ userId: accessGrant.userId, role: accessGrant.role })
      .from(accessGrant)
      .where(
        and(
          eq(accessGrant.churchId, owner.churchId),
          isNull(accessGrant.ministryId),
        ),
      )
      .orderBy(asc(accessGrant.role));
    return grants;
  };
  const ownerAndAdmin = () => [
    { userId: fixture.adminB, role: 'admin' },
    { userId: owner.userId, role: 'owner' },
  ];

  it.each([
    ['the Admin', () => fixture.adminB],
    ['themselves', () => owner.userId],
  ])('is made a Ministry leader and lowered as one by %s, and stays Owner', async (_, actor) => {
    const change = {
      ...(await targetOf(owner)),
      actorId: UserId.from(actor()),
    };

    const raised = await memberships.changeMinistryAccess({
      ...change,
      accessLevel: 'leader',
    });
    expect(raised).toMatchObject({ kind: 'applied', changed: true });
    expect(await stored(owner)).toEqual(LEADS);
    expect(await churchRoles()).toEqual(ownerAndAdmin());

    const lowered = await memberships.changeMinistryAccess({
      ...change,
      accessLevel: 'volunteer',
      roleIds: [RoleId.from(fixture.roleInMinistryInB)],
    });
    expect(lowered).toMatchObject({ kind: 'applied', changed: true });
    expect(await stored(owner)).toEqual(VOLUNTEERS);
    expect(await churchRoles()).toEqual(ownerAndAdmin());
  });

  it('stays Owner when a Volunteer Transfer takes them to another Church', async () => {
    const { id } = await offer({
      ...newcomer(),
      userId: owner.userId,
      inviterId: fixture.adminA,
      level: 'leader',
    });

    await transfer({ person: owner, invitationId: id });

    expect(await stored(owner)).toEqual(ENDED);
    expect(await churchRoles()).toEqual(ownerAndAdmin());
  });
});
