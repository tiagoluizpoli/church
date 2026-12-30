import { accessGrant, grantMinistryLeader, member } from '@church/db';
import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChurchRecipients } from '@/modules/core/application/church-recipients';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbPeopleListManager } from '@/modules/core/application/db-people-list-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '@/modules/core/domain/branded-ids/ministry-invitation-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { PeopleListFilters } from '@/modules/core/domain/entities/people-list-item';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzlePeopleListRepository } from '@/modules/core/infrastructure/repositories/drizzle-people-list.repository';
import { DrizzleVolunteerRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer.repository';
import { DrizzleVolunteerTransferRepository } from '@/modules/core/infrastructure/repositories/drizzle-volunteer-transfer.repository';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import {
  seedTwoChurchIdentityFixture,
  type TwoChurchIdentityFixture,
} from '@/tests/test-support/identity-fixtures';
import { endTransferredThrough } from '@/tests/test-support/membership-changes';
import { testOwnershipTransferManager } from '@/tests/test-support/ownership-transfer-manager';

// One case per place that tells, shows or counts the admins of a Church, in a
// Church whose only admin is its Owner: a place that forgot the Owner would
// lose a notice, and nothing would fail.
const COMMIT = new Date('2026-09-15T12:00:00.000Z');
const unitOfWork = new DrizzleUnitOfWork({ db: testDb });
const recipients = new ChurchRecipients({
  churchRepository: new DrizzleChurchRepository({ db: testDb }),
  volunteerRepository: new DrizzleVolunteerRepository({ db: testDb }),
});
const authorityManager = new DbAuthorityManager({
  actorRepository: new DrizzleAuthorityActorResolver({ db: testDb }),
  scopeRepository: {} as never,
  ministryRepository: {} as never,
});
// The Owner's real rules, and the manager's own question about Church access.
const people = new DbPeopleListManager({
  peopleListRepository: new DrizzlePeopleListRepository({ db: testDb }),
  authorityManager,
  ownershipTransferManager: testOwnershipTransferManager({
    db: testDb,
    authorityManager,
  }),
  config: {
    people: { pageSize: 20, maxPageSize: 50, answersMaxPageSize: 200 },
  },
  grantableRoles: ['admin', 'finance'],
});

let fixture: TwoChurchIdentityFixture;
let churchId: ChurchId;
let ministryId: MinistryId;
let ownerId: UserId;

beforeEach(async () => {
  await truncateAll();
  fixture = await seedTwoChurchIdentityFixture({ db: testDb });
  churchId = ChurchId.from(fixture.churchB.id);
  ministryId = MinistryId.from(fixture.ministryInB);
  ownerId = UserId.from(fixture.adminB);
  const grants = await testDb
    .select({ userId: accessGrant.userId, role: accessGrant.role })
    .from(accessGrant)
    .where(eq(accessGrant.churchId, churchId));
  expect(grants).toEqual([{ userId: ownerId, role: 'owner' }]);
});

/** What the Owner may see of people, as the gatekeeper gives it. */
const ofOwner = async () => ({
  access: await authorityManager.resolveAccess({ churchId, userId: ownerId }),
  permission: 'core:people.view' as const,
});

const listPeople = async (filters: PeopleListFilters = {}) =>
  people.list({ churchId, visibleTo: await ofOwner(), filters });

describe('a Church whose only admin is its Owner', () => {
  it('tells the Owner of a Swap request in a Ministry without a leader', async () => {
    const told = await unitOfWork.run((tx) =>
      recipients.ministryLeadersOrAdmins({ tx, churchId, ministryId }),
    );
    expect(told).toEqual([{ userId: ownerId, churchId }]);
  });

  it('tells the Owner of a changed Event of a Ministry without a leader', async () => {
    const told = await unitOfWork.run((tx) =>
      recipients.eventChangedRecipients({
        tx,
        churchId,
        ministryIds: [ministryId],
        actingUserId: UserId.from(fixture.dualMemberAB),
      }),
    );
    expect(told).toEqual([
      { userId: ownerId, churchId, ministryIds: [ministryId] },
    ]);
  });

  it('sends the Owner the digest of a transfer that leaves a Ministry without a leader', async () => {
    const userId = UserId.from(fixture.dualMemberAB);
    await grantMinistryLeader({ db: testDb, churchId, ministryId, userId });
    const invitation = await buildMinistryInvitation({
      db: testDb,
      churchId: fixture.churchA.id,
      ministryId: fixture.ministryOneA,
      inviteeUserId: userId,
      ministryAccessLevel: 'volunteer',
      inviterId: fixture.adminA,
      roleIds: [fixture.roleInMinistryOneA],
      expiresAt: new Date('2026-12-01T00:00:00Z'),
    });

    const outcome = await unitOfWork.run((tx) =>
      new DrizzleVolunteerTransferRepository({ db: testDb }).executeTransfer({
        userId,
        ministryInvitationId: MinistryInvitationId.from(invitation.id),
        sourceChurchId: churchId,
        destinationChurchId: ChurchId.from(fixture.churchA.id),
        confirmedAt: COMMIT,
        correlationId: 'only-the-owner',
        endMemberships: endTransferredThrough({
          db: testDb,
          churchId,
          userId,
          correlationId: 'only-the-owner',
          at: COMMIT,
          tx,
        }),
        tx,
      }),
    );

    expect(outcome).toMatchObject({
      kind: 'transferred',
      digests: [
        {
          kind: 'transfer_leaderless_ministry',
          ministryId,
          recipientUserIds: [ownerId],
        },
      ],
    });
  });

  it('badges the Owner as Responsável in People, never as Administrador', async () => {
    const { items } = await listPeople();
    expect(items).toHaveLength(2);
    expect(
      items.filter(({ isOwner }) => isOwner).map(({ name }) => name),
    ).toEqual([await ownerName()]);
    expect(items.filter(({ isAdmin }) => isAdmin)).toEqual([]);
  });

  it('counts no admins in People: the Owner is not one', async () => {
    const { counts } = await listPeople();
    expect(counts).toMatchObject({ total: 2, admins: 0 });
  });

  it('lists the Owner under the owner filter in People, and not under admin', async () => {
    const owners = await listPeople({ access: 'owner' });
    expect(owners.items.map(({ name }) => name)).toEqual([await ownerName()]);
    expect((await listPeople({ access: 'admin' })).items).toEqual([]);
  });

  it("gives the Owner's access as admin on their own page", async () => {
    const [row] = await testDb
      .select({ id: member.id })
      .from(member)
      .where(
        and(eq(member.organizationId, churchId), eq(member.userId, ownerId)),
      );
    const person = await people.get({
      churchId,
      visibleTo: await ofOwner(),
      memberId: row?.id ?? '',
      callerId: ownerId,
    });
    expect(person?.churchAccess).toEqual({
      accessLevel: 'admin',
      isOwner: true,
      isSelf: true,
      canGiveRoles: true,
      roles: [{ role: 'owner', since: expect.any(String), canTakeAway: false }],
      givableRoles: [],
      ownershipTransfer: { pending: null, start: null },
    });
  });

  it('gives the Owner admin access to it in the Church switcher', async () => {
    const churches = new DrizzleChurchMembershipRepository({ db: testDb });
    const input = { userId: ownerId };
    expect(await churches.listByUserId(input)).toEqual([
      { churchId, accessLevel: 'admin' },
    ]);
    expect(await churches.listComparisonsByUserId(input)).toMatchObject([
      { churchId, accessLevel: 'admin', isOwner: true },
    ]);
    const scopes = new DrizzleSchedulingScopeResolver({ db: testDb });
    expect(
      await scopes.listSchedulingScopes({ ...input, churchIds: [churchId] }),
    ).toEqual([
      {
        churchId,
        churchAccessLevel: 'admin',
        leadsMinistry: false,
        modulesOn: ['scheduling'],
      },
    ]);
  });
});

async function ownerName(): Promise<string | undefined> {
  const owner = await testDb.query.user.findFirst({
    where: (user, { eq: equals }) => equals(user.id, ownerId),
  });
  return owner?.name;
}
