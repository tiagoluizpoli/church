import { churchModule } from '@church/db';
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
} from 'vitest';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildModuleChurches,
  CHURCH,
  DAY_MS,
  dateAfter,
  moduleCalls,
  NOW,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import {
  buildSchedulingChurch,
  type SchedulingChurch,
} from '@/tests/test-support/scheduling-church';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * The done-line of spec #1549, on the server: a Church turns Volunteer
 * Scheduling off and on again through the API and finds everything as it left
 * it; meanwhile Core's answers hide it, and a second Church sees no change.
 */

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

/** Standing answers of the Ministry, none of them the default. */
const SWITCHES = { prepMinutes: 20, wrapUpMinutes: 35 };

let first: SchedulingChurch;
let second: SchedulingChurch;
/** Vera's answered Availability Check, by Church. */
const checkOf = new Map<string, string>();

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

async function buildUsed(
  input: Omit<Parameters<typeof buildSchedulingChurch>[0], 'server'> = {},
) {
  const church = await buildSchedulingChurch({
    server: () => server,
    ...input,
  });
  const { shiftIds } = await church.staffedEvent({
    title: 'Culto',
    day: 8,
    bounds: ['09:00', '11:00'],
    blocks: [
      { label: 'Primeiro', bounds: ['09:00', '10:00'], person: 'vera' },
      { label: 'Segundo', bounds: ['10:00', '11:00'] },
    ],
  });
  const checkId = await church.askAvailability(shiftIds.slice(1));
  checkOf.set(church.churchId, checkId);
  await church.publish();
  await church.ask({
    method: 'PATCH',
    path: `/ministries/${church.ministryId}/scheduling`,
    payload: SWITCHES,
  });
  return church;
}

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  first = await buildUsed();
  second = await buildUsed({
    churchId: OTHER_CHURCH,
    as: 'bea',
    prefix: 'other-',
  });
});

afterEach(() => {
  resetClock();
});

const switchTo = async (isOn: boolean) => {
  expect((await turn({ isOn })).statusCode).toBe(200);
};

/** What each person reads of Volunteer Scheduling, by path. */
function schedulingPaths({ churchId, cycleId, ministryId }: SchedulingChurch) {
  const ofMinistry = `?ministryId=${ministryId}`;
  return {
    leader: [
      '/prepare/schedules',
      '/prepare/insights',
      `/prepare/schedules/${ministryId}/${cycleId}`,
      `/prepare/cycles/${cycleId}/participation${ofMinistry}`,
      `/prepare/cycles/${cycleId}/availability-status${ofMinistry}`,
      `/prepare/ministries/${ministryId}/cycles-summary`,
      `/assign/cycles/${cycleId}/builder${ofMinistry}`,
      `/export/ministries/${ministryId}/cycles/${cycleId}/data`,
      `/ministries/${ministryId}/usual-setup`,
      `/ministries/${ministryId}/event-groups`,
      `/ministries/${ministryId}/scheduling`,
      `/ministries/${ministryId}/swap-requests`,
    ],
    volunteer: [
      '/volunteer/schedule',
      '/volunteer/availability-checks',
      `/volunteer/availability-checks/${checkOf.get(churchId)}`,
      `/volunteer/ministries/${ministryId}/schedule?cycleId=${cycleId}`,
    ],
  };
}

async function readAll({
  church,
  paths,
}: {
  church: SchedulingChurch;
  paths: Record<'leader' | 'volunteer', string[]>;
}) {
  const callers = [
    { as: church.as, own: paths.leader },
    { as: church.key('vera'), own: paths.volunteer },
  ];
  const answers: Record<string, { statusCode: number; body: unknown }> = {};
  for (const { as, own } of callers) {
    for (const path of own) {
      const response = await server.call({
        as,
        church: church.churchId,
        method: 'GET',
        path,
      });
      answers[path] = {
        statusCode: response.statusCode,
        body: response.json(),
      };
    }
  }
  return answers;
}

const readScheduling = (church: SchedulingChurch) =>
  readAll({ church, paths: schedulingPaths(church) });

const readCore = (church: SchedulingChurch) =>
  readAll({
    church,
    paths: {
      leader: ['/ministries', '/ministries/directory'],
      volunteer: ['/volunteer/dashboard'],
    },
  });

const statusesOf = (answers: Awaited<ReturnType<typeof readAll>>) => [
  ...new Set(Object.values(answers).map(({ statusCode }) => statusCode)),
];

describe('a Church that turns Volunteer Scheduling off and on again', () => {
  it('reads the same Schedules, Assignments, answers, Configuração padrão, Event groups and switches', async () => {
    const before = {
      scheduling: await readScheduling(first),
      core: await readCore(first),
    };
    const beside = {
      scheduling: await readScheduling(second),
      core: await readCore(second),
    };
    expect(statusesOf(before.scheduling)).toEqual([200]);
    expect(statusesOf(before.core)).toEqual([200]);

    await switchTo(false);

    expect(statusesOf(await readScheduling(first))).toEqual([403]);
    expect(statusesOf(await readCore(first))).toEqual([200]);
    expect({
      scheduling: await readScheduling(second),
      core: await readCore(second),
    }).toEqual(beside);

    await switchTo(true);

    expect({
      scheduling: await readScheduling(first),
      core: await readCore(first),
    }).toEqual(before);
    expect({
      scheduling: await readScheduling(second),
      core: await readCore(second),
    }).toEqual(beside);
  });

  it('what it reads is there to lose', async () => {
    const { cycleId, ministryId, people } = first;
    const read = async (path: string, as = first.as) =>
      first.ask({ method: 'GET', path, as });
    const groups = await read(`/ministries/${ministryId}/event-groups`);
    expect(groups).toMatchObject({
      groups: [{ name: 'Domingos' }],
      catchAllName: 'Demais',
    });
    expect(await read(`/ministries/${ministryId}/scheduling`)).toMatchObject(
      SWITCHES,
    );
    expect(
      JSON.stringify(
        await read(
          `/assign/cycles/${cycleId}/builder?ministryId=${ministryId}`,
        ),
      ),
    ).toContain(people.vera?.volunteerId);
    const { checks } = await read(
      '/volunteer/availability-checks',
      first.key('vera'),
    );
    expect(checks).toMatchObject([
      { state: 'confirmed', unavailableShiftCount: 1 },
    ]);
  });
});

describe("Core's answers while it is off", () => {
  const home = async ({ ask, key }: SchedulingChurch) =>
    ask({ as: key('vera'), method: 'GET', path: '/volunteer/dashboard' });
  const reviewOf = async ({ ask }: SchedulingChurch) => {
    const list = await ask({ method: 'GET', path: '/ministries' });
    const directory = await ask({
      method: 'GET',
      path: '/ministries/directory',
    });
    return {
      list: JSON.stringify(list).match(/"needsReview[^,}]*/g),
      directory: JSON.stringify(directory).match(/"needsReview[^,}]*/g),
    };
  };

  it('Início names no Assignment; the Ministries stay', async () => {
    const on = await home(first);
    expect(on.nextAssignment).toBeTruthy();
    expect(on.upcomingAssignments).not.toEqual([]);

    await switchTo(false);

    const off = await home(first);
    expect(off.nextAssignment ?? null).toBeNull();
    expect(off.upcomingAssignments).toEqual([]);
    expect(off.servingHistory).toEqual([]);
    expect(off.ministryOptions).toEqual(on.ministryOptions);
    expect((await home(second)).nextAssignment).toBeTruthy();
  });

  it('no Ministry needs review', async () => {
    const on = await reviewOf(first);
    expect(JSON.stringify(on)).toMatch(/true/);

    await switchTo(false);

    const off = await reviewOf(first);
    expect(JSON.stringify(off)).not.toMatch(/true|:[1-9]/);
    expect(await reviewOf(second)).toEqual(on);
  });

  it('the Church picker offers the Schedules only of the Churches that have it on', async () => {
    await buildChurchMembership({
      db,
      id: 'm-olga-second',
      churchId: OTHER_CHURCH,
      userId: 'olga',
      accessLevel: 'admin',
    });
    const areas = async () => {
      const { churches } = await first.ask({
        method: 'GET',
        path: '/active-church/options',
      });
      return Object.fromEntries(
        churches.map(
          (option: { churchId: string; availableAreas: string[] }) => [
            option.churchId,
            option.availableAreas.includes('scheduling'),
          ],
        ),
      );
    };
    expect(await areas()).toEqual({ [CHURCH]: true, [OTHER_CHURCH]: true });

    await switchTo(false);
    expect(await areas()).toEqual({ [CHURCH]: false, [OTHER_CHURCH]: true });

    await switchTo(true);
    expect(await areas()).toEqual({ [CHURCH]: true, [OTHER_CHURCH]: true });
  });

  it.each([
    ['the Church they leave', CHURCH, 'ada', 0, []],
    ['the Church they go to', OTHER_CHURCH, 'bea', 1, ['scheduling']],
  ])("a transfer's preview, with it off in %s", async (_, church, as, listed, sourceModulesOn) => {
    const invitation = await buildMinistryInvitation({
      db,
      churchId: OTHER_CHURCH,
      ministryId: second.ministryId,
      inviteeUserId: 'vera',
      inviterId: 'bea',
      expiresAt: dateAfter(DAY_MS),
      ministryAccessLevel: 'volunteer',
      roleIds: [second.roleId],
    });
    const preview = () =>
      first.ask({
        as: 'vera',
        method: 'GET',
        path: `/redemption/transfer/${invitation.id}/preview`,
      });
    const on = await preview();
    expect(on).toMatchObject({
      kind: 'reviewable',
      sourceModulesOn: ['scheduling'],
      withdrawnAssignments: [{ eventName: 'Culto' }],
    });

    expect((await turn({ as, church, isOn: false })).statusCode).toBe(200);

    expect(await preview()).toEqual({
      ...on,
      sourceModulesOn,
      withdrawnAssignments: on.withdrawnAssignments.slice(0, listed),
    });
  });
});

describe("Core's answers while it is locked: on, read-only (spec #1552)", () => {
  /** Locked as the job applies a Lock: on, read-only since now. */
  const lockIn = (churchId: string) =>
    db
      .update(churchModule)
      .set({ lockedSince: dateAfter(0) })
      .where(eq(churchModule.churchId, churchId));
  const home = async ({ ask, key }: SchedulingChurch) =>
    ask({ as: key('vera'), method: 'GET', path: '/volunteer/dashboard' });

  it('Início names the Assignments as with it unlocked', async () => {
    const unlocked = await home(first);
    expect(unlocked.nextAssignment).toBeTruthy();

    await lockIn(CHURCH);

    expect(await home(first)).toEqual(unlocked);
  });

  it("a transfer's preview, with it locked in the Church they leave, lists its Assignments", async () => {
    const invitation = await buildMinistryInvitation({
      db,
      churchId: OTHER_CHURCH,
      ministryId: second.ministryId,
      inviteeUserId: 'vera',
      inviterId: 'bea',
      expiresAt: dateAfter(DAY_MS),
      ministryAccessLevel: 'volunteer',
      roleIds: [second.roleId],
    });
    const preview = () =>
      first.ask({
        as: 'vera',
        method: 'GET',
        path: `/redemption/transfer/${invitation.id}/preview`,
      });
    const unlocked = await preview();
    expect(unlocked).toMatchObject({
      kind: 'reviewable',
      sourceModulesOn: ['scheduling'],
      withdrawnAssignments: [{ eventName: 'Culto' }],
    });

    await lockIn(CHURCH);

    expect(await preview()).toEqual(unlocked);
  });
});
