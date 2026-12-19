import { outboxMessage } from '@church/db';
import { EmailSendError } from '@lunalabs/email';
import { resetClock, setTestClock } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  after,
  buildModuleChurches,
  CHURCH,
  HOUR_MS,
  MINUTE_MS,
  moduleCalls,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { buildReadySchedule } from '@/tests/test-support/ready-schedule';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * Volunteer Scheduling's Notifications while it is off: skipped for good on
 * the attempt that finds it off, for the Church each message belongs to. The
 * whole app delivers them, as the composition root wires it.
 */

const OUTBOX_BATCH = 20;

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  server.emailSender.sent.length = 0;
  server.emailSender.delivered.length = 0;
  await truncateAll();
  await buildModuleChurches();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetClock();
});

const schedule = (input = {}) =>
  buildReadySchedule({ server: () => server, ...input });

const drain = () =>
  server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });

const switchTo = async (isOn: boolean) => {
  expect((await turn({ isOn })).statusCode).toBe(200);
};

const messagesOf = (churchId: string) =>
  db
    .select({
      status: outboxMessage.status,
      outcomes: outboxMessage.channelOutcomes,
    })
    .from(outboxMessage)
    .where(eq(outboxMessage.churchId, churchId));

const inboxKinds = async (as: string, church: string) => {
  const res = await server.call({
    as,
    church,
    method: 'GET',
    path: '/notifications',
  });
  expect(res.statusCode).toBe(200);
  return res.json().items.map(({ kind }: { kind: string }) => kind);
};

const emailedKinds = () => server.emailSender.sent.map(({ kind }) => kind);

const LEVEL_BODY = {
  schedules: 'Você agora cuida das escalas e das pessoas deste ministério.',
  peopleOnly: 'Você agora cuida das pessoas deste ministério.',
};

const SKIPPED = { email: 'skipped', inbox: 'skipped' };
const DELIVERED = { email: 'delivered', inbox: 'delivered' };

describe('a Scheduling Notification while the Module is off', () => {
  it('is skipped when it is off before the first attempt, and never sent after', async () => {
    const { publish, userId } = await schedule();
    expect((await publish()).statusCode).toBe(200);
    await switchTo(false);

    await drain();

    expect(await messagesOf(CHURCH)).toEqual([
      { status: 'sent', outcomes: SKIPPED },
    ]);

    await switchTo(true);
    setTestClock({ instant: after(HOUR_MS) });
    expect(await drain()).toEqual({ claimed: 0, sent: 0, failed: 0 });
    expect(emailedKinds()).toEqual([]);
    expect(await inboxKinds(userId, CHURCH)).toEqual([]);
  });

  it('is skipped between a failed email and its retry; the inbox notice stays', async () => {
    const { publish, userId } = await schedule();
    await publish();
    const deliver = vi
      .spyOn(server.emailSender, 'deliver')
      .mockRejectedValueOnce(
        new EmailSendError({ message: 'busy', retryable: true }),
      );
    await drain();
    expect(await messagesOf(CHURCH)).toEqual([
      { status: 'pending', outcomes: { inbox: 'delivered' } },
    ]);
    await switchTo(false);

    setTestClock({ instant: after(HOUR_MS) });
    await drain();

    const settled = [
      {
        status: 'sent',
        outcomes: { email: 'skipped', inbox: 'delivered' },
      },
    ];
    expect(await messagesOf(CHURCH)).toEqual(settled);

    await switchTo(true);
    setTestClock({ instant: after(2 * HOUR_MS) });
    await drain();
    expect(await messagesOf(CHURCH)).toEqual(settled);
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(await inboxKinds(userId, CHURCH)).toEqual(['schedule_published']);
  });

  it("goes out for another Church, and so does this Church's own Core Notification", async () => {
    const { publish, ministryId, roleId } = await schedule();
    const other = await schedule({
      churchId: OTHER_CHURCH,
      as: 'bea',
      person: 'otto',
    });
    await publish();
    await other.publish();
    const added = await server.call({
      as: 'olga',
      church: CHURCH,
      method: 'POST',
      path: `/ministries/${ministryId}/members`,
      payload: {
        memberId: 'm-pat',
        ministryAccessLevel: 'volunteer',
        roleIds: [roleId],
      },
    });
    expect(added.statusCode).toBe(201);
    await switchTo(false);

    // Past the add's undo window.
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();

    const own = await messagesOf(CHURCH);
    expect(own).toHaveLength(2);
    expect(own).toEqual(
      expect.arrayContaining([
        { status: 'sent', outcomes: SKIPPED },
        { status: 'sent', outcomes: DELIVERED },
      ]),
    );
    expect(await messagesOf(OTHER_CHURCH)).toEqual([
      { status: 'sent', outcomes: DELIVERED },
    ]);
    expect(await inboxKinds('pat', CHURCH)).toEqual(['ministry_added']);
    expect(await inboxKinds(other.userId, OTHER_CHURCH)).toEqual([
      'schedule_published',
    ]);
    expect(emailedKinds().toSorted()).toEqual([
      'ministry.added',
      'schedule.published',
    ]);
  });
});

describe('the Notification of a new Ministry leader', () => {
  const changeLevel = async (
    membershipId: string,
    accessLevel: 'leader' | 'volunteer',
  ) => {
    const res = await server.call({
      as: 'olga',
      church: CHURCH,
      method: 'PATCH',
      path: `/people/m-pat/ministry-memberships/${membershipId}/access`,
      payload: { accessLevel },
    });
    expect(res.statusCode).toBe(200);
  };

  /** Pat, a volunteer already told of it, and nothing left to send. */
  const addPat = async () => {
    const { ministryId, roleId } = await schedule();
    const added = await server.call({
      as: 'olga',
      church: CHURCH,
      method: 'POST',
      path: `/ministries/${ministryId}/members`,
      payload: {
        memberId: 'm-pat',
        ministryAccessLevel: 'volunteer',
        roleIds: [roleId],
      },
    });
    expect(added.statusCode).toBe(201);
    return added.json().membershipId as string;
  };

  /** What the bell stored and the email said, per level change told. */
  const told = async () => {
    const res = await server.call({
      as: 'pat',
      church: CHURCH,
      method: 'GET',
      path: '/notifications',
    });
    return {
      bell: res
        .json()
        .items.filter(
          ({ kind }: { kind: string }) =>
            kind === 'ministry_leader_level_changed',
        )
        .map(({ data }: { data: object }) => data),
      emails: server.emailSender.delivered
        .filter(
          ({ payload }) => payload.kind === 'ministry.leader-level-changed',
        )
        .map(({ request: { text } }) =>
          Object.values(LEVEL_BODY).filter((body) => text.includes(body)),
        ),
    };
  };

  it('speaks of schedules while Scheduling is on, storing nothing new', async () => {
    const membershipId = await addPat();
    await changeLevel(membershipId, 'leader');
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();

    const { bell, emails } = await told();
    expect(bell).toHaveLength(1);
    expect(bell[0]).not.toHaveProperty('peopleOnly');
    expect(emails).toEqual([[LEVEL_BODY.schedules]]);
  });

  it('says only people when it was off as the level changed, in the bell and the email, even once it is on again', async () => {
    const membershipId = await addPat();
    await switchTo(false);
    await changeLevel(membershipId, 'leader');
    // On again before the delivery: what was stored decides, not the state now.
    await switchTo(true);
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();

    const { bell, emails } = await told();
    expect(bell).toEqual([
      expect.objectContaining({
        ministryAccessLevel: 'leader',
        peopleOnly: true,
      }),
    ]);
    expect(emails).toEqual([[LEVEL_BODY.peopleOnly]]);
  });

  it('keeps what it said of schedules when it goes off before the delivery', async () => {
    const membershipId = await addPat();
    await changeLevel(membershipId, 'leader');
    await switchTo(false);
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();

    const { bell, emails } = await told();
    expect(bell).toHaveLength(1);
    expect(bell[0]).not.toHaveProperty('peopleOnly');
    expect(emails).toEqual([[LEVEL_BODY.schedules]]);
  });

  it('leaves a new volunteer their own text while it is off', async () => {
    const membershipId = await addPat();
    await changeLevel(membershipId, 'leader');
    await switchTo(false);
    await changeLevel(membershipId, 'volunteer');
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();

    const { bell } = await told();
    expect(bell).toHaveLength(2);
    for (const data of bell) expect(data).not.toHaveProperty('peopleOnly');
  });
});
