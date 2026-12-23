import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  accessGrant,
  assignment,
  church,
  invitation as churchInvitation,
  member,
  user,
} from '@church/db';
import { env } from '@church/env/server';
import { parseCalendarDay, parseInstant, setTestClock } from '@lunalabs/time';
import { APIError } from 'better-auth/api';
import { and, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { auth } from '@/main/di/server-auth';
import type { IAccountDeletionShare } from '@/modules/core/domain/contracts/application/account-deletion-share';
import { PLATFORM_OPERATOR_EMAIL } from '@/modules/core/domain/platform-operator';
import { SCHEDULING_MODULE } from '@/modules/scheduling/domain/scheduling-module';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildChurchInvitation } from '@/seeds/builders/invitation';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import {
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { readCatalog } from '@/tests/integration/person-data-check';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  ACCOUNT_PASSWORD,
  type AccountDeletionApp,
  appAccountDeletionShares,
  readDeletion,
  requestDeletion,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';

const NOW = parseInstant({ value: '2026-11-15T12:00:00Z' });
const CHURCH_A = '00000000-0000-4000-8000-00000000000a';
const CHURCH_B = '00000000-0000-4000-8000-00000000000b';

let server: AccountDeletionApp;

beforeAll(async () => {
  server = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  server.emailSender.sent.length = 0;
  await truncateAll();
  for (const [id, name, slug] of [
    [CHURCH_A, 'Igreja Alfa', 'igreja-alfa'],
    [CHURCH_B, 'Igreja Beta', 'igreja-beta'],
  ] as const) {
    await buildChurch({ db, id, name, slug, timezone: 'UTC' });
  }
});

/** Every table's rows, hashed: two equal snapshots mean nothing changed. */
async function snapshotDatabase(): Promise<Record<string, string>> {
  const catalog = await readCatalog({ db });
  const snapshot: Record<string, string> = {};
  for (const table of catalog.tables) {
    const { rows } = await db.execute<{ hash: string | null }>(sql`
      select md5(string_agg(whole_row::text, '|' order by whole_row::text)) as hash
      from ${sql.identifier(table)} as whole_row`);
    snapshot[table] = rows[0]?.hash ?? '';
  }
  return snapshot;
}

interface PersonInput {
  name: string;
  churches?: readonly { churchId: string; accessLevel: 'admin' | 'member' }[];
  email?: string;
}

/** A person who can sign in, a Church Member where asked; signed in once. */
async function signedInPerson({ name, churches = [], email }: PersonInput) {
  const id = randomUUID();
  const address =
    email ??
    `${name
      .normalize('NFD')
      .replace(/[^a-zA-Z ]/g, '')
      .toLowerCase()
      .replace(/\s+/g, '.')}@deletion.test`;
  await seedAccount({ id, name, email: address });
  for (const { churchId, accessLevel } of churches) {
    await buildChurchMembership({ db, churchId, userId: id, accessLevel });
  }
  const cookie = await signIn({ app: server.app, email: address });
  return { id, email: address, cookie };
}

/** Someone else in the Church, so its Owner is not its sole member. */
async function addMember(churchId: string) {
  const id = randomUUID();
  await buildUser({ db, id, name: 'Bruno Neves', email: `${id}@other.test` });
  await buildChurchMembership({
    db,
    churchId,
    userId: id,
    accessLevel: 'member',
  });
}

describe('GET and POST /api/v1/account/deletion', () => {
  it('reads the consequences of a plain Member, with the privacy email', async () => {
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    // The screen shows each withdrawn Shift in its own Church's time zone.
    await db
      .update(church)
      .set({ timezone: 'America/Sao_Paulo' })
      .where(eq(church.id, CHURCH_A));

    const response = await readDeletion({ app: server.app, ...person });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      refusals: [],
      churches: [
        {
          churchId: CHURCH_A,
          churchName: 'Igreja Alfa',
          timezone: 'America/Sao_Paulo',
          endedMinistries: [],
          leaderlessMinistries: [],
          withdrawnAssignments: [],
        },
      ],
      privacyEmail: appConfig.privacyEmail,
    });
  });

  it('deletes a plain Member, logs it and sends the final email', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });

    const response = await requestDeletion({ app: server.app, ...person });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ kind: 'deleted' });
    expect(await db.select().from(user).where(eq(user.id, person.id))).toEqual(
      [],
    );
    expect(info).toHaveBeenCalledWith(
      '[AccountDeletion] deleted',
      expect.stringContaining(`"userId":"${person.id}"`),
    );
    info.mockRestore();
    expect(server.emailSender.sent).toEqual([
      expect.objectContaining({
        kind: 'auth.account-deleted',
        to: person.email,
        privacyEmail: appConfig.privacyEmail,
      }),
    ]);
  });
});

describe('refusals', () => {
  it('refuses the Owner of one Church, naming it, and changes nothing', async () => {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    await addMember(CHURCH_A);
    const before = await snapshotDatabase();

    const read = await readDeletion({ app: server.app, ...owner });
    const response = await requestDeletion({ app: server.app, ...owner });

    const refusals = [
      {
        module: 'core',
        reason: 'church-owner',
        churchId: CHURCH_A,
        churchName: 'Igreja Alfa',
      },
    ];
    expect(read.json()).toMatchObject({ refusals });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'ACCOUNT_DELETION_REFUSED',
      refusals,
    });
    expect(await snapshotDatabase()).toEqual(before);
    expect(server.emailSender.sent).toEqual([]);
  });

  it('refuses the Owner of two Churches, naming both', async () => {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [
        { churchId: CHURCH_A, accessLevel: 'admin' },
        { churchId: CHURCH_B, accessLevel: 'admin' },
      ],
    });
    await addMember(CHURCH_A);
    const before = await snapshotDatabase();

    const response = await requestDeletion({ app: server.app, ...owner });

    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().refusals).toEqual([
      {
        module: 'core',
        reason: 'church-owner',
        churchId: CHURCH_A,
        churchName: 'Igreja Alfa',
      },
      // Alone in it: ticket 6 (#1778) deletes such a Church with its Owner.
      {
        module: 'core',
        reason: 'sole-member-owner',
        churchId: CHURCH_B,
        churchName: 'Igreja Beta',
      },
    ]);
    expect(await snapshotDatabase()).toEqual(before);
  });

  it("refuses the Platform Operator's User", async () => {
    const operator = await signedInPerson({
      name: 'Platform Operator',
      email: PLATFORM_OPERATOR_EMAIL,
    });
    const before = await snapshotDatabase();

    const response = await requestDeletion({ app: server.app, ...operator });

    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().refusals).toEqual([
      {
        module: 'core',
        reason: 'platform-operator',
        churchId: null,
        churchName: null,
      },
    ]);
    expect(await snapshotDatabase()).toEqual(before);
  });

  describe('with a made-up Module', () => {
    let kids: AccountDeletionApp;
    const refusing: IAccountDeletionShare = {
      module: 'kids',
      lock: async () => undefined,
      refuse: async ({ churchIds }) =>
        churchIds.map((churchId) => ({
          module: 'kids',
          reason: 'child-checked-in',
          churchId,
        })),
      describe: async () => [],
      delete: async () => {
        throw new Error('A refused deletion must not reach the shares.');
      },
    };

    beforeAll(async () => {
      kids = await startAccountDeletionApp({
        accountDeletionShares: [refusing, ...appAccountDeletionShares()],
      });
    });

    afterAll(async () => {
      await kids.app.close();
    });

    it("refuses with the Module's own reason, naming the Church", async () => {
      const person = await signedInPerson({
        name: 'Marta Leme',
        churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
      });
      const before = await snapshotDatabase();

      const response = await requestDeletion({ app: kids.app, ...person });

      expect(response.statusCode, response.body).toBe(409);
      expect(response.json().refusals).toEqual([
        {
          module: 'kids',
          reason: 'child-checked-in',
          churchId: CHURCH_A,
          churchName: 'Igreja Alfa',
        },
      ]);
      expect(await snapshotDatabase()).toEqual(before);
    });
  });

  describe('when a share throws after Scheduling has done its part', () => {
    let broken: AccountDeletionApp;

    beforeAll(async () => {
      const [scheduling, ...rest] = appAccountDeletionShares();
      if (scheduling?.module !== SCHEDULING_MODULE) {
        throw new Error('Scheduling runs first.');
      }
      const throwing: IAccountDeletionShare = {
        module: 'kids',
        lock: async () => undefined,
        refuse: async () => [],
        describe: async () => [],
        delete: async () => {
          throw new Error('The made-up share fails.');
        },
      };
      broken = await startAccountDeletionApp({
        accountDeletionShares: [scheduling, throwing, ...rest],
      });
    });

    afterAll(async () => {
      await broken.app.close();
    });

    it('leaves everything as it was', async () => {
      const person = await signedInPerson({
        name: 'Marta Leme',
        churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
      });
      await scheduleFutureShift({ userId: person.id });
      const before = await snapshotDatabase();

      const response = await requestDeletion({ app: broken.app, ...person });

      expect(response.statusCode).toBe(500);
      expect(await snapshotDatabase()).toEqual(before);
      expect(broken.emailSender.sent).toEqual([]);
    });
  });
});

describe('the last check', () => {
  it('fails the whole deletion when a Church would have an Admin and no Owner', async () => {
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    await signedInPerson({
      name: 'Carla Dias',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    // What only a race could leave: Carla an Admin, and nobody the Owner.
    await db
      .delete(accessGrant)
      .where(
        and(eq(accessGrant.userId, owner.id), eq(accessGrant.role, 'owner')),
      );
    const before = await snapshotDatabase();

    const response = await requestDeletion({ app: server.app, ...person });

    expect(response.statusCode).toBe(500);
    expect(await snapshotDatabase()).toEqual(before);
    expect(server.emailSender.sent).toEqual([]);
  });
});

interface ScheduleInput {
  userId: string;
}

/** One Assignment of hers in a Shift a week ahead. */
async function scheduleFutureShift({ userId }: ScheduleInput) {
  await scheduleShifts({
    userId,
    blockStart: '2026-11-22T09:00:00Z',
    shiftStarts: ['2026-11-22T09:00:00Z'],
  });
}

interface ScheduleShiftsInput extends ScheduleInput {
  blockStart: string;
  /** Each Shift lasts half an hour, inside the one two-hour time block. */
  shiftStarts: readonly string[];
}

/** Her Assignments, one per Shift, in one published Event time block. */
async function scheduleShifts({
  userId,
  blockStart,
  shiftStarts,
}: ScheduleShiftsInput) {
  const ministry = await buildMinistry({
    db,
    churchId: CHURCH_A,
    name: 'Louvor',
  });
  const inMinistry = { db, churchId: CHURCH_A, ministryId: ministry.id };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  const { id: volunteerId } = await buildVolunteer({
    db,
    churchId: CHURCH_A,
    userId,
  });
  await buildMinistryMembership({
    ...inMinistry,
    volunteerId,
    ministryAccessLevel: 'volunteer',
    roleIds: [role.id],
  });
  const cycle = await buildCycle({
    db,
    churchId: CHURCH_A,
    name: 'Novembro',
    startDate: parseCalendarDay({ value: '2026-11-01' }),
    endDate: parseCalendarDay({ value: '2026-11-30' }),
    state: 'open',
  });
  const start = parseInstant({ value: blockStart });
  const end = parseInstant({
    value: new Date(
      new Date(blockStart).getTime() + 2 * 3_600_000,
    ).toISOString(),
  });
  const event = await buildEvent({
    db,
    churchId: CHURCH_A,
    cycleId: cycle.id,
    title: 'Culto',
    start,
    end,
    status: 'scheduled',
  });
  const participation = await buildMinistryParticipation({
    ...inMinistry,
    eventId: event.id,
    state: 'published',
    eventTimeBlockIds: [],
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH_A,
    eventId: event.id,
    start,
    end,
  });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const assignmentIds: string[] = [];
  for (const shiftStart of shiftStarts) {
    const from = parseInstant({ value: shiftStart });
    const shift = await buildShift({
      db,
      churchId: CHURCH_A,
      participationId: participation.id,
      eventTimeBlockId: block.id,
      start: from,
      end: parseInstant({
        value: new Date(
          new Date(shiftStart).getTime() + 1_800_000,
        ).toISOString(),
      }),
    });
    const requirement = await buildShiftRequirement({
      db,
      churchId: CHURCH_A,
      participationId: participation.id,
      shiftId: shift.id,
      roleId: role.id,
      sectorId: sector.id,
      peopleNeeded: 1,
    });
    const booked = await buildAssignment({
      db,
      churchId: CHURCH_A,
      participationId: participation.id,
      shiftId: shift.id,
      volunteerId,
      roleId: role.id,
      shiftRequirementId: requirement.id,
      status: 'pending',
    });
    assignmentIds.push(booked.id);
  }
  return assignmentIds;
}

describe('the cut at the Shift start', () => {
  it.each([
    {
      shift: 'has not started',
      blockStart: '2026-11-15T13:00:00Z',
      shiftStart: '2026-11-15T13:00:00Z',
      withdrawn: true,
    },
    {
      shift: 'starts at that exact moment',
      blockStart: '2026-11-15T12:00:00Z',
      shiftStart: '2026-11-15T12:00:00Z',
      withdrawn: false,
    },
    {
      shift: 'has started',
      blockStart: '2026-11-15T11:00:00Z',
      shiftStart: '2026-11-15T11:00:00Z',
      withdrawn: false,
    },
    {
      shift: 'starts later than its running time block',
      blockStart: '2026-11-15T11:00:00Z',
      shiftStart: '2026-11-15T12:30:00Z',
      withdrawn: true,
    },
  ])('a Shift that $shift', async ({ blockStart, shiftStart, withdrawn }) => {
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const [assignmentId = ''] = await scheduleShifts({
      userId: person.id,
      blockStart,
      shiftStarts: [shiftStart],
    });

    const read = await readDeletion({ app: server.app, ...person });
    const response = await requestDeletion({ app: server.app, ...person });

    expect(read.json().churches).toEqual(
      withdrawn
        ? [
            expect.objectContaining({
              churchId: CHURCH_A,
              withdrawnAssignments: [
                expect.objectContaining({
                  eventName: 'Culto',
                  roleName: 'Voz',
                }),
              ],
            }),
          ]
        : [expect.objectContaining({ withdrawnAssignments: [] })],
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(
      await db
        .select({
          status: assignment.status,
          volunteerId: assignment.volunteerId,
        })
        .from(assignment)
        .where(eq(assignment.id, assignmentId)),
    ).toEqual([
      { status: withdrawn ? 'cancelled' : 'pending', volunteerId: null },
    ]);
  });
});

describe('the Shifts it lists', () => {
  it('lists each later Shift at its own start, one line each', async () => {
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    // A block running since 11:00, two later Shifts of the same Role.
    const assignmentIds = await scheduleShifts({
      userId: person.id,
      blockStart: '2026-11-15T11:00:00Z',
      shiftStarts: ['2026-11-15T12:15:00Z', '2026-11-15T12:30:00Z'],
    });

    const read = await readDeletion({ app: server.app, ...person });

    expect(read.json().churches).toEqual([
      expect.objectContaining({
        withdrawnAssignments: [
          {
            assignmentId: assignmentIds[0],
            eventName: 'Culto',
            shiftStart: '2026-11-15T12:15:00.000Z',
            roleName: 'Voz',
          },
          {
            assignmentId: assignmentIds[1],
            eventName: 'Culto',
            shiftStart: '2026-11-15T12:30:00.000Z',
            roleName: 'Voz',
          },
        ],
      }),
    ]);
  });
});

describe('the password and the sessions', () => {
  it('answers a wrong password as Volunteer Transfer does, deleting nothing', async () => {
    const person = await signedInPerson({ name: 'Marta Leme' });
    const before = await snapshotDatabase();

    const response = await requestDeletion({
      app: server.app,
      ...person,
      password: 'not-the-password',
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ kind: 'password-mismatch' });
    expect(await snapshotDatabase()).toEqual(before);
  });

  it('answers too many attempts with 429 RATE_LIMITED', async () => {
    const person = await signedInPerson({ name: 'Marta Leme' });
    const attempt = () =>
      requestDeletion({
        app: server.app,
        ...person,
        password: 'not-the-password',
      });
    for (let i = 0; i < appConfig.volunteerTransferRateLimit.maxRequests; i++) {
      expect((await attempt()).statusCode).toBe(200);
    }

    const last = await attempt();

    expect(last.statusCode).toBe(429);
    expect(last.json()).toMatchObject({ error: 'RATE_LIMITED' });
  });

  it('signs out every other session of the person: 401, never a 500', async () => {
    const person = await signedInPerson({
      name: 'Marta Leme',
      churches: [{ churchId: CHURCH_A, accessLevel: 'member' }],
    });
    const other = await signIn({ app: server.app, email: person.email });

    await requestDeletion({ app: server.app, ...person });

    for (const cookie of [person.cookie, other]) {
      const read = await readDeletion({ app: server.app, cookie });
      expect(read.statusCode, read.body).toBe(401);
      const again = await requestDeletion({ app: server.app, cookie });
      expect(again.statusCode, again.body).toBe(401);
    }
  });
});

describe('an invitation sent to the deleted person', () => {
  /** Better Auth's own answer: refused as a client error, never a 500. */
  async function expectClientError(call: () => Promise<unknown>) {
    const error = await call().then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(error).toBeInstanceOf(APIError);
    expect((error as APIError).statusCode).toBeLessThan(500);
  }

  it('is cancelled and emptied; Better Auth and a new invitation still work', async () => {
    const owner = await signedInPerson({
      name: 'Otília Prado',
      churches: [{ churchId: CHURCH_A, accessLevel: 'admin' }],
    });
    const person = await signedInPerson({ name: 'Marta Leme' });
    const invitationId = randomUUID();
    await buildChurchInvitation({
      db,
      id: invitationId,
      churchId: CHURCH_A,
      email: person.email,
      accessLevel: 'member',
      inviterId: owner.id,
      createdAt: new Date('2026-11-14T12:00:00Z'),
      expiresAt: new Date('2026-11-28T12:00:00Z'),
    });

    const response = await requestDeletion({ app: server.app, ...person });

    expect(response.statusCode, response.body).toBe(200);
    expect(
      await db
        .select({
          email: churchInvitation.email,
          status: churchInvitation.status,
        })
        .from(churchInvitation)
        .where(eq(churchInvitation.id, invitationId)),
    ).toEqual([{ email: '', status: 'canceled' }]);

    // Signing up again with the same address is a new, unrelated User.
    const signedUp = await auth.api.signUpEmail({
      body: {
        email: person.email,
        name: 'Marta Leme',
        password: ACCOUNT_PASSWORD,
      },
    });
    expect(signedUp.user.id).not.toBe(person.id);
    expect(
      await db.select().from(member).where(eq(member.userId, signedUp.user.id)),
    ).toEqual([]);
    const cookie = await signIn({ app: server.app, email: person.email });
    const headers = new Headers({ cookie, origin: env.CORS_ORIGIN });

    await expectClientError(() =>
      auth.api.acceptInvitation({ body: { invitationId }, headers }),
    );
    await expectClientError(() =>
      auth.api.rejectInvitation({ body: { invitationId }, headers }),
    );
    await expectClientError(() =>
      auth.api.getInvitation({ query: { id: invitationId }, headers }),
    );

    await server.app.inject({
      method: 'POST',
      url: '/api/v1/active-church/select',
      headers: { cookie: owner.cookie, origin: env.CORS_ORIGIN },
      payload: { churchId: CHURCH_A },
    });
    const minted = await server.app.inject({
      method: 'POST',
      url: '/api/v1/invitations/admin',
      headers: { cookie: owner.cookie, origin: env.CORS_ORIGIN },
      payload: { email: person.email },
    });
    expect(minted.statusCode, minted.body).toBeLessThan(300);
    expect(
      await db
        .select({ status: churchInvitation.status })
        .from(churchInvitation)
        .where(eq(churchInvitation.email, person.email)),
    ).toEqual([{ status: 'pending' }]);
  });
});
