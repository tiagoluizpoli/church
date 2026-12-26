import { randomUUID } from 'node:crypto';
import {
  invitation,
  member,
  ministryInvitation,
  ministryMembership,
  volunteer,
} from '@church/db';
import { env } from '@church/env/server';
import { and, eq, isNull } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildChurchInvitation } from '@/seeds/builders/invitation';
import {
  buildMinistry,
  buildMinistryInvitation,
  buildRole,
} from '@/seeds/builders/ministry';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import { raceOnChurchLock } from '@/tests/test-support/church-lock-holder';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';

/**
 * One Church Membership per person and Church (#1906), over the whole app with
 * real sessions. A race queues its requests at the Church lock, in the order
 * given; each has to answer what it answers one after the other.
 */

const CHURCH = '00000000-0000-4000-8000-000000001906';
const HOUR_MS = 60 * 60_000;

type Reply = LightMyRequestResponse;
type Request = () => Promise<Reply>;

interface Person {
  id: string;
  email: string;
  cookie: string;
  memberId: string;
}

let server: AccountDeletionApp;
let owner: Person;
let marta: Person;

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

async function churchMember(
  name: string,
  accessLevel: 'admin' | 'member',
): Promise<Person> {
  const id = randomUUID();
  const email = `${id}@one.test`;
  const memberId = randomUUID();
  await seedAccount({ id, name, email });
  await buildChurchMembership({
    db,
    id: memberId,
    churchId: CHURCH,
    userId: id,
    accessLevel,
  });
  const cookie = await signIn({ app: server.app, email });
  return { id, email, cookie, memberId };
}

beforeEach(async () => {
  await truncateAll();
  await buildChurch({
    db,
    id: CHURCH,
    name: 'Igreja Alfa',
    slug: 'igreja-alfa',
    timezone: 'UTC',
  });
  owner = await churchMember('Otília Prado', 'admin');
  marta = await churchMember('Marta Leme', 'member');
});

interface CallInput {
  as: Person;
  method: 'GET' | 'POST';
  url: string;
  payload?: Record<string, unknown>;
}

function call({ as, method, url, payload }: CallInput) {
  return server.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { cookie: as.cookie, origin: env.CORS_ORIGIN },
    ...(payload ? { payload } : {}),
  });
}

/** Marta's acceptance of an offer she has read; each call is a new submit. */
async function reviewed(path: string, reviewPath = path): Promise<Request> {
  const review = await call({ as: marta, method: 'GET', url: reviewPath });
  expect(review.json(), review.body).toMatchObject({ kind: 'redeemable' });
  const { reviewToken } = review.json();
  return () =>
    call({
      as: marta,
      method: 'POST',
      url: `${path}/accept`,
      payload: { idempotencyKey: randomUUID(), reviewToken },
    });
}

/** An admin offer to Marta, made before she became a member another way. */
async function adminOffer({
  expiresAt = new Date(Date.now() + HOUR_MS),
} = {}): Promise<string> {
  const id = randomUUID();
  await buildChurchInvitation({
    db,
    id,
    churchId: CHURCH,
    email: marta.email,
    accessLevel: 'admin',
    inviterId: owner.id,
    createdAt: new Date(Date.now() - HOUR_MS),
    expiresAt,
  });
  return id;
}

async function ministryWithRole(name: string) {
  const ministry = await buildMinistry({ db, churchId: CHURCH, name });
  const role = await buildRole({
    db,
    churchId: CHURCH,
    ministryId: ministry.id,
    name: 'Voz',
  });
  return { ministryId: ministry.id, roleId: role.id };
}

type InvitedMinistry = Awaited<ReturnType<typeof ministryWithRole>>;

async function acceptanceInto(
  { ministryId, roleId }: InvitedMinistry,
  churchInvitationId?: string,
): Promise<Request> {
  const half = await buildMinistryInvitation({
    db,
    churchId: CHURCH,
    ministryId,
    inviterId: owner.id,
    expiresAt: new Date(Date.now() + HOUR_MS),
    ministryAccessLevel: 'volunteer',
    roleIds: [roleId],
    ...(churchInvitationId
      ? { churchInvitationId }
      : { inviteeUserId: marta.id }),
  });
  return reviewed(`/redemption/ministry/${half.id}`);
}

const membershipsOfMarta = () =>
  db
    .select({ id: member.id, role: storedChurchRole })
    .from(member)
    .where(and(eq(member.userId, marta.id), eq(member.organizationId, CHURCH)));

const activeProfiles = () =>
  db
    .select({ churchId: volunteer.churchId })
    .from(volunteer)
    .where(and(eq(volunteer.userId, marta.id), isNull(volunteer.leftAt)));

const activeMinistries = async () => {
  const rows = await db
    .select({ ministryId: ministryMembership.ministryId })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(
      and(
        eq(volunteer.userId, marta.id),
        eq(ministryMembership.status, 'active'),
      ),
    );
  return rows.map(({ ministryId }) => ministryId).sort();
};

const offerStatuses = (invitationId: string) =>
  db
    .select({ church: invitation.status, ministry: ministryInvitation.status })
    .from(invitation)
    .innerJoin(
      ministryInvitation,
      eq(ministryInvitation.churchInvitationId, invitation.id),
    )
    .where(eq(invitation.id, invitationId));

async function expectOneAdminMembership(invitationId: string) {
  expect(await membershipsOfMarta()).toEqual([
    { id: marta.memberId, role: 'admin' },
  ]);
  const [offer] = await db
    .select({
      status: invitation.status,
      acceptedAt: invitation.acceptedAt,
      acceptedById: invitation.acceptedById,
    })
    .from(invitation)
    .where(eq(invitation.id, invitationId));
  expect(offer).toEqual({
    status: 'accepted',
    acceptedAt: expect.any(Date),
    acceptedById: marta.id,
  });
}

describe('a member accepts a Church Invitation that was still pending', () => {
  const acceptanceOf = (invitationId: string) =>
    reviewed(
      `/redemption/church/${invitationId}`,
      `/redemption/church/${invitationId}/review`,
    );

  it('makes them an Admin on the row they have, once in Pessoas and its totals', async () => {
    const invitationId = await adminOffer();
    const accept = await acceptanceOf(invitationId);

    const accepted = await accept();

    expect(accepted.statusCode, accepted.body).toBe(200);
    expect(accepted.json()).toEqual({ kind: 'full-success', churchId: CHURCH });
    await expectOneAdminMembership(invitationId);
    const people = await call({ as: owner, method: 'GET', url: '/people' });
    expect(people.statusCode, people.body).toBe(200);
    const { items, counts } = people.json();
    expect(items.map(({ id }: { id: string }) => id).sort()).toEqual(
      [owner.memberId, marta.memberId].sort(),
    );
    expect(counts).toMatchObject({ total: 2, admins: 1 });
  });

  it('gives a paired offer whole: Admin on the same row, and the Ministry', async () => {
    const invitationId = await adminOffer();
    const louvor = await ministryWithRole('Louvor');
    const accept = await acceptanceInto(louvor, invitationId);

    const accepted = await accept();

    expect(accepted.json(), accepted.body).toMatchObject({
      kind: 'full-success',
    });
    await expectOneAdminMembership(invitationId);
    expect(await activeMinistries()).toEqual([louvor.ministryId]);
  });

  it('refuses a paired offer whole when its Church Invitation has expired', async () => {
    const invitationId = await adminOffer({
      expiresAt: new Date(Date.now() - 60_000),
    });
    const accept = await acceptanceInto(
      await ministryWithRole('Louvor'),
      invitationId,
    );

    const refused = await accept();

    expect(refused.json(), refused.body).toEqual({
      kind: 'terminal-failure',
      reason: 'IDENTITY_FAILED',
    });
    expect(await membershipsOfMarta()).toEqual([
      { id: marta.memberId, role: 'member' },
    ]);
    expect(await offerStatuses(invitationId)).toEqual([
      { church: 'pending', ministry: 'pending' },
    ]);
    expect(await activeProfiles()).toEqual([]);
  });

  it('leaves one row when two acceptances meet', async () => {
    const invitationId = await adminOffer();
    const accept = await acceptanceOf(invitationId);

    const replies = (await raceOnChurchLock({
      churchId: CHURCH,
      racers: [accept, accept],
    })) as Reply[];

    expect(replies.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(replies.map((reply) => reply.json())).toEqual([
      { kind: 'full-success', churchId: CHURCH },
      { kind: 'already-accepted', churchId: CHURCH },
    ]);
    await expectOneAdminMembership(invitationId);
  });
});

const oneAfterTheOther = async (racers: Request[]) => {
  const replies: Reply[] = [];
  for (const racer of racers) replies.push(await racer());
  return replies;
};

const atOnce = async (racers: Request[]) =>
  (await raceOnChurchLock({ churchId: CHURCH, racers })) as Reply[];

describe.each([
  ['one after the other', oneAfterTheOther],
  ['at the same moment', atOnce],
] as const)('a member without a Volunteer profile, %s', (_, run) => {
  let louvor: InvitedMinistry;

  beforeEach(async () => {
    louvor = await ministryWithRole('Louvor');
  });

  const add = () =>
    call({
      as: owner,
      method: 'POST',
      url: `/ministries/${louvor.ministryId}/members`,
      payload: {
        memberId: marta.memberId,
        ministryAccessLevel: 'volunteer',
        roleIds: [louvor.roleId],
      },
    });

  async function expectOnlyIn(ministryIds: string[]) {
    expect(await activeProfiles()).toEqual([{ churchId: CHURCH }]);
    expect(await activeMinistries()).toEqual([...ministryIds].sort());
  }

  it('is added, then accepts: both succeed', async () => {
    const accept = await acceptanceInto(louvor);

    const [added, accepted] = await run([add, accept]);

    expect(added?.statusCode, added?.body).toBe(201);
    expect(accepted?.json()).toMatchObject({ kind: 'full-success' });
    await expectOnlyIn([louvor.ministryId]);
  });

  it('accepts, then is added: the add says they already are in the Ministry', async () => {
    const accept = await acceptanceInto(louvor);

    const [accepted, added] = await run([accept, add]);

    expect(accepted?.json()).toMatchObject({ kind: 'full-success' });
    expect(added?.statusCode, added?.body).toBe(409);
    expect(added?.json().error).toBe('ALREADY_MINISTRY_MEMBER');
    await expectOnlyIn([louvor.ministryId]);
  });

  it('accepts two Ministries: both on one profile', async () => {
    const recepcao = await ministryWithRole('Recepção');
    const racers = [
      await acceptanceInto(louvor),
      await acceptanceInto(recepcao),
    ];

    const replies = await run(racers);

    expect(replies.map((reply) => reply.json().kind)).toEqual([
      'full-success',
      'full-success',
    ]);
    await expectOnlyIn([louvor.ministryId, recepcao.ministryId]);
  });
});
