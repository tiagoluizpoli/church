import { churchModule, event, ministryParticipation } from '@church/db';
import { env } from '@church/env/server';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import { buildVolunteer } from '@/seeds/builders/volunteer';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  type AccountDeletionApp,
  requestDeletion,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
import {
  raceOnChurchLock,
  raceOnLock,
} from '@/tests/test-support/church-lock-holder';
import { moduleCalls } from '@/tests/test-support/church-modules';
import { buildLaunchPrices } from '@/tests/test-support/price-table';
import {
  DELETION_AT,
  type FilledChurch,
  plantFilledChurch,
} from '@/tests/test-support/retention-filled-church';
import { buildRetentionJob } from '@/tests/test-support/retention-job';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * #1820's test 7: each path that writes the Church's Scheduling data races the
 * deletion on real connections, one held at the lock, in both orders. Each is
 * seen failing once with its protection removed (step3-report.md).
 */

const FILLED = '9c111111-1111-4111-8111-111111111111';

interface Reply {
  statusCode: number;
  body: string;
  json(): unknown;
}

let server: UserHeaderApp;
let accounts: AccountDeletionApp;
let job: RetainOffModuleDataJob;
const logged: string[] = [];
let filled: FilledChurch;

beforeAll(async () => {
  server = await startUserHeaderApp();
  accounts = await startAccountDeletionApp();
});

afterAll(async () => {
  await server.app.close();
  await accounts.app.close();
});

beforeEach(async () => {
  await truncateAll();
  setTestClock({ instant: parseInstant({ value: '2027-01-04T12:00:00Z' }) });
  await buildLaunchPrices();
  filled = await plantFilledChurch({
    churchId: FILLED,
    slug: 'ret-race',
    isOff: true,
  });
  logged.length = 0;
  job = buildRetentionJob({ logged });
  // Everything is due: the job deletes C1 unless something else gets there first.
  setTestClock({ instant: DELETION_AT });
});

afterEach(() => {
  resetClock();
});

const runJob = () => job.run();

async function countOf(table: string) {
  const { rows } = await db.execute<{ count: number }>(sql`
    select count(*)::int as count from ${sql.identifier(table)}
    where church_id = ${FILLED}`);
  return rows[0]?.count ?? 0;
}

async function moduleState() {
  const [row] = await db
    .select({
      isOn: churchModule.isOn,
      dataDeletedAt: churchModule.dataDeletedAt,
    })
    .from(churchModule)
    .where(
      and(
        eq(churchModule.churchId, FILLED),
        eq(churchModule.module, 'scheduling'),
      ),
    );
  return row;
}

const deletedLines = () =>
  logged.filter((line) => line.startsWith('[ModuleRetention] deleted'));

async function expectDeleted() {
  expect(await countOf('assignment')).toBe(0);
  expect(await countOf('availability_check')).toBe(0);
  expect((await moduleState())?.dataDeletedAt).not.toBeNull();
  expect(deletedLines()).toHaveLength(1);
}

/** A Church member with a password and a Volunteer profile, outside Ministry M1. */
async function signedInMember(key: string) {
  const person = {
    id: `ret-race-${key}`,
    name: `Pessoa ${key}`,
    email: `${key}@race.test`,
  };
  await seedAccount(person);
  await buildChurchMembership({
    db,
    churchId: FILLED,
    userId: person.id,
    accessLevel: 'member',
  });
  const volunteer = await buildVolunteer({
    db,
    churchId: FILLED,
    userId: person.id,
  });
  const cookie = await signIn({ app: accounts.app, email: person.email });
  return { ...person, volunteerId: volunteer.id, cookie };
}

describe('against turning on', () => {
  const turnOn = () =>
    moduleCalls(() => server).turn({
      as: filled.user('own'),
      church: FILLED,
      isOn: true,
    });

  it('turned on first: the deletion reads "on" and skips; nothing is deleted', async () => {
    const before = await countOf('assignment');

    const [turned] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [turnOn, runJob],
    })) as [Reply];

    expect(turned.statusCode, turned.body).toBe(200);
    expect(await moduleState()).toEqual({ isOn: true, dataDeletedAt: null });
    expect(await countOf('assignment')).toBe(before);
    expect(deletedLines()).toEqual([]);
  });

  it('deleted first: the turn-on waits, then turns on an empty Module', async () => {
    const [, turned] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [runJob, turnOn],
    })) as [unknown, Reply];

    await expectDeleted();
    expect(turned.statusCode, turned.body).toBe(200);
    expect((await moduleState())?.isOn).toBe(true);
  });
});

describe('against an invitation accepted into a Ministry with an open ask', () => {
  /** Part B's open ask Q1 is M1's in K1; this member is invited to M1. */
  async function invited() {
    const person = await signedInMember('invited');
    const invitation = await buildMinistryInvitation({
      db,
      churchId: FILLED,
      ministryId: filled.id('M1'),
      inviteeUserId: person.id,
      inviterId: filled.user('own'),
      expiresAt: new Date('2028-03-10T12:00:00Z'),
    });
    const headers = { cookie: person.cookie, origin: env.CORS_ORIGIN };
    const review = await accounts.app.inject({
      method: 'GET',
      url: `/api/v1/redemption/ministry/${invitation.id}`,
      headers,
    });
    const { reviewToken } = review.json() as { reviewToken: string };
    const accept = () =>
      accounts.app.inject({
        method: 'POST',
        url: `/api/v1/redemption/ministry/${invitation.id}/accept`,
        headers,
        payload: { idempotencyKey: crypto.randomUUID(), reviewToken },
      });
    return { person, accept };
  }

  const checksOf = async (volunteerId: string) => {
    const { rows } = await db.execute<{ count: number }>(sql`
      select count(*)::int as count from availability_check
      where church_id = ${FILLED} and volunteer_id = ${volunteerId}`);
    return rows[0]?.count ?? 0;
  };

  it('accepted first: its availability check is written, then deleted', async () => {
    const { person, accept } = await invited();

    const [accepted] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [accept, runJob],
    })) as [Reply];

    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    await expectDeleted();
    expect(await checksOf(person.volunteerId)).toBe(0);
  });

  it('deleted first: the acceptance finds no ask and writes nothing', async () => {
    const { person, accept } = await invited();

    const [, accepted] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [runJob, accept],
    })) as [unknown, Reply];

    await expectDeleted();
    expect(accepted.json()).toMatchObject({ kind: 'full-success' });
    expect(await checksOf(person.volunteerId)).toBe(0);
  });
});

describe('against a member joining a Ministry with an open ask', () => {
  const join = () =>
    server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/ministries/${filled.id('M1')}/members`,
      payload: {
        memberId: `m-${filled.user('fin')}`,
        ministryAccessLevel: 'volunteer',
        roleIds: [filled.id('R1')],
      },
    });

  it('joined first: the availability check is written, then deleted', async () => {
    const [joined] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [join, runJob],
    })) as [Reply];

    expect(joined.statusCode, joined.body).toBe(201);
    await expectDeleted();
  });

  it('deleted first: the join finds no ask and writes nothing', async () => {
    const [, joined] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [runJob, join],
    })) as [unknown, Reply];

    await expectDeleted();
    expect(joined.statusCode, joined.body).toBe(201);
  });
});

describe('against an Event added to an Open Cycle', () => {
  /** Holds the calendar lock (`acquireChurchLock`), which the deletion takes second. */
  const raceOnCalendarLock = (racers: (() => Promise<unknown>)[]) =>
    raceOnLock({
      lock: {
        text: 'SELECT pg_advisory_xact_lock(hashtext($1))',
        values: [FILLED],
      },
      waitingFor: 'pg_advisory_xact_lock',
      racers,
    });

  const add = () =>
    server.call({
      as: filled.user('own'),
      church: FILLED,
      method: 'POST',
      path: `/admin/cycles/${filled.id('K1')}/events`,
      payload: {
        title: 'Vigília',
        start: '2028-03-20T22:00:00.000Z',
        end: '2028-03-20T23:00:00.000Z',
        eventTimeBlocks: [
          {
            label: 'Noite',
            startTime: '2028-03-20T22:00:00.000Z',
            endTime: '2028-03-20T23:00:00.000Z',
          },
        ],
      },
    });

  /** The added Event's participations: each an empty one, at the first stage. */
  async function addedParticipations() {
    return await db
      .select({
        state: ministryParticipation.state,
        touchedAt: ministryParticipation.touchedAt,
      })
      .from(ministryParticipation)
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(and(eq(event.churchId, FILLED), eq(event.title, 'Vigília')));
  }

  it('added first: its participation is kept as a shell', async () => {
    const [added] = (await raceOnCalendarLock([add, runJob])) as [Reply];

    expect(added.statusCode, added.body).toBe(201);
    await expectDeleted();
    const kept = await addedParticipations();
    expect(kept).not.toEqual([]);
    for (const row of kept) {
      expect(row).toEqual({ state: 'preparing', touchedAt: null });
    }
    expect(await countOf('shift_requirement')).toBe(0);
  });

  it('deleted first: it waits, then writes an empty participation', async () => {
    const [, added] = (await raceOnCalendarLock([runJob, add])) as [
      unknown,
      Reply,
    ];

    await expectDeleted();
    expect(added.statusCode, added.body).toBe(201);
    for (const row of await addedParticipations()) {
      expect(row).toEqual({ state: 'preparing', touchedAt: null });
    }
    expect(await countOf('shift_requirement')).toBe(0);
  });
});

describe('against a volunteer deleting their account (#1775)', () => {
  const userExists = async (userId: string) => {
    const { rows } = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from "user" where id = ${userId}`,
    );
    return (rows[0]?.count ?? 0) > 0;
  };

  it('account deleted first: anonymised, then deleted by retention', async () => {
    const person = await signedInMember('leaving');

    const [deleted] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [
        () => requestDeletion({ app: accounts.app, cookie: person.cookie }),
        runJob,
      ],
    })) as [Reply];

    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await userExists(person.id)).toBe(false);
    await expectDeleted();
  });

  it('retention first: the account deletion’s Scheduling share finds nothing', async () => {
    const person = await signedInMember('leaving');

    const [, deleted] = (await raceOnChurchLock({
      churchId: FILLED,
      racers: [
        runJob,
        () => requestDeletion({ app: accounts.app, cookie: person.cookie }),
      ],
    })) as [unknown, Reply];

    await expectDeleted();
    expect(deleted.json()).toEqual({ kind: 'deleted' });
    expect(await userExists(person.id)).toBe(false);
  });
});

describe('against a second run of the job (a lease taken again)', () => {
  it('the second reads "already deleted" and skips: one deletion, one record', async () => {
    await raceOnChurchLock({ churchId: FILLED, racers: [runJob, runJob] });

    await expectDeleted();
    const { rows } = await db.execute<{ count: number }>(sql`
      select count(*)::int as count from identity_audit
      where church_id = ${FILLED} and action = 'module_data_deleted'`);
    expect(rows[0]?.count).toBe(1);
  });
});
