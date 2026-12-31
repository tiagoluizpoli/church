import { randomUUID } from 'node:crypto';
import { appConfig } from '@church/app-config';
import {
  actuallyServes,
  churchModule,
  event,
  eventTimeBlock,
  ministry,
  ministryParticipation,
  ministrySchedulingSettings,
  outboxMessage,
  shift,
} from '@church/db';
import {
  addMinutes,
  fromDate,
  type Instant,
  parseCalendarDay,
  parseTimeOfDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { buildChurch, buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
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
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { startChurchApp } from '@/tests/test-support/seeded-church-app';

const db = testDb;
const CHURCH_ID = 'c5000000-0000-4000-8000-000000000001';
const OTHER_CHURCH_ID = 'c5000000-0000-4000-8000-000000000002';
const ADMIN = 'serving-admin';
const KIDS_LEADER = 'serving-kids-leader';
/** Wednesday 2026-06-10, 09:00 in the Church's America/Sao_Paulo. */
const NOW = fromDate({ date: new Date('2026-06-10T12:00:00.000Z') });
const at = (minutes: number) => addMinutes({ instant: NOW, minutes });

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await startChurchApp({ churchId: ChurchId.from(CHURCH_ID) });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  setTestClock({ instant: NOW });
  await truncateAll();
});

afterEach(() => resetClock());

interface Fixture {
  kidsId: string;
  worshipId: string;
  /** June, open: the Cycle under way. */
  juneCycleId: string;
  kidsLeaderVolunteerId: string;
}

async function seed(): Promise<Fixture> {
  await buildChurch({
    db,
    id: CHURCH_ID,
    name: 'Serving',
    slug: 'serving',
    timezone: 'America/Sao_Paulo',
  });
  await buildChurch({
    db,
    id: OTHER_CHURCH_ID,
    name: 'Other',
    slug: 'serving-other',
    timezone: 'UTC',
  });
  const kids = await buildMinistry({ db, churchId: CHURCH_ID, name: 'Kids' });
  const worship = await buildMinistry({
    db,
    churchId: CHURCH_ID,
    name: 'Worship',
  });
  for (const [id, accessLevel] of [
    [ADMIN, 'admin'],
    [KIDS_LEADER, 'member'],
  ] as const) {
    await buildUser({ db, id, name: id, email: `${id}@serving.test` });
    await buildChurchMembership({
      db,
      churchId: CHURCH_ID,
      userId: id,
      accessLevel,
    });
  }
  const leader = await buildVolunteer({
    db,
    churchId: CHURCH_ID,
    userId: KIDS_LEADER,
  });
  await buildMinistryMembership({
    db,
    churchId: CHURCH_ID,
    volunteerId: leader.id,
    ministryId: kids.id,
    ministryAccessLevel: 'leader',
    roleIds: [],
  });
  const june = await buildCycle({
    db,
    churchId: CHURCH_ID,
    name: 'June',
    startDate: parseCalendarDay({ value: '2026-06-01' }),
    endDate: parseCalendarDay({ value: '2026-06-30' }),
    state: 'open',
  });
  return {
    kidsId: kids.id,
    worshipId: worship.id,
    juneCycleId: june.id,
    kidsLeaderVolunteerId: leader.id,
  };
}

interface EventInput {
  cycleId: string;
  title: string;
  start: Instant;
  end: Instant;
}

/** An Event of one block that nobody takes part in yet. */
async function addEvent({ cycleId, title, start, end }: EventInput) {
  const eventRow = await buildEvent({
    db,
    churchId: CHURCH_ID,
    cycleId,
    title,
    start,
    end,
    status: 'scheduled',
  });
  const block = await buildEventTimeBlock({
    db,
    churchId: CHURCH_ID,
    eventId: eventRow.id,
    start,
    end,
    label: title,
  });
  return { eventId: eventRow.id, eventTimeBlockId: block.id };
}

interface ServeInput extends EventInput {
  ministryId: string;
}

/** An Event whose one block the Ministry serves. */
async function serve({ ministryId, ...input }: ServeInput) {
  const added = await addEvent(input);
  const participation = await buildMinistryParticipation({
    db,
    churchId: CHURCH_ID,
    ministryId,
    eventId: added.eventId,
    state: 'preparing',
    eventTimeBlockIds: [added.eventTimeBlockId],
  });
  return { ...added, participationId: participation.id };
}

function getScheduling(ministryId: string, userId = ADMIN) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/ministries/${ministryId}/scheduling`,
    headers: { 'x-user': userId },
  });
}

function updateScheduling(ministryId: string, body: object, userId = ADMIN) {
  return app.inject({
    method: 'PATCH',
    url: `/api/v1/ministries/${ministryId}/scheduling`,
    headers: { 'x-user': userId },
    payload: body,
  });
}

async function stop(ministryId: string) {
  const response = await updateScheduling(ministryId, { serving: false });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** The Ministry loses its settings row, which then reads as serving, Prep 0 and Wrap-up 0. */
async function dropSettingsRow(ministryId: string) {
  await db
    .delete(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
}

/** What a Ministry configures for Volunteer Scheduling, each through its own route. */
async function configuration(ministryId: string) {
  const { blocks } = await buildEventTemplate({
    db,
    churchId: CHURCH_ID,
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        label: 'Service',
        startTime: parseTimeOfDay({ value: '10:00' }),
        endTime: parseTimeOfDay({ value: '12:00' }),
      },
    ],
  });
  const blockId = blocks[0]?.id;
  if (!blockId) throw new Error('Sunday has no block');
  const child = { db, churchId: CHURCH_ID, ministryId };
  const sector = await buildSector({ ...child, name: 'Room' });
  const role = await buildRole({ ...child, name: 'Teacher' });
  const url = `/ministries/${ministryId}`;
  const write = (method: 'PUT' | 'PATCH', path: string, payload: object) => {
    return (userId: string) =>
      app.inject({
        method,
        url: `/api/v1${path}`,
        headers: { 'x-user': userId },
        payload,
      });
  };
  const read = async (path: string) => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1${path}`,
      headers: { 'x-user': ADMIN },
    });
    expect(response.statusCode).toBe(200);
    return response.json();
  };
  return {
    /** Who may save each one today, beside an administrator. */
    writes: {
      usualSetup: write('PUT', `${url}/usual-setup/${blockId}`, {
        serves: true,
        shiftSplit: { kind: 'equal', count: 1 },
        headcounts: [
          {
            shiftIndex: 0,
            sectorId: sector.id,
            roleId: role.id,
            peopleNeeded: 2,
          },
        ],
      }),
      eventGroups: write('PUT', `${url}/event-groups`, {
        groups: [{ name: 'Evenings', templateIds: [] }],
        catchAllName: 'Rest',
      }),
      minutes: write('PATCH', `${url}/scheduling`, { prepMinutes: 30 }),
      defaultDirection: write('PATCH', `/admin${url}/default-direction`, {
        defaultDirection: 'all_in',
      }),
    },
    stored: async () => ({
      usualSetup: await read(`${url}/usual-setup`),
      eventGroups: await read(`${url}/event-groups`),
      minutes: (await read(`${url}/scheduling`)).prepMinutes,
      directions: await db
        .select({
          defaultDirection: ministrySchedulingSettings.defaultDirection,
        })
        .from(ministrySchedulingSettings)
        .where(eq(ministrySchedulingSettings.ministryId, ministryId)),
    }),
  };
}

const WRITERS = [
  ['usualSetup', ADMIN],
  ['usualSetup', KIDS_LEADER],
  ['eventGroups', ADMIN],
  ['eventGroups', KIDS_LEADER],
  ['minutes', ADMIN],
  ['minutes', KIDS_LEADER],
  ['defaultDirection', ADMIN],
] as const;

describe('saving what a Ministry configures for Volunteer Scheduling (#2072)', () => {
  it.each(
    WRITERS,
  )('%s by %s: refused once stopped, with nothing changed', async (what, userId) => {
    const { kidsId } = await seed();
    const { writes, stored } = await configuration(kidsId);
    const saved = await writes[what](userId);
    expect(saved.statusCode).toBe(200);
    expect(await stop(kidsId)).toMatchObject({ state: 'stopped' });
    const before = await stored();

    const refused = await writes[what](userId);

    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toEqual({
      error: 'MINISTRY_NOT_SERVING',
      message: expect.any(String),
    });
    expect(await stored()).toEqual(before);
  });

  it.each(
    WRITERS,
  )('%s by %s: still saved while stopping', async (what, userId) => {
    const { kidsId, juneCycleId } = await seed();
    const { writes } = await configuration(kidsId);
    await serve({
      ministryId: kidsId,
      cycleId: juneCycleId,
      title: 'Last',
      start: at(60),
      end: at(120),
    });
    expect(await stop(kidsId)).toMatchObject({ state: 'stopping' });

    expect((await writes[what](userId)).statusCode).toBe(200);
  });

  it.each(
    WRITERS,
  )('%s by %s: MODULE_OFF, not the Ministry, while the Church has it off', async (what, userId) => {
    const { kidsId } = await seed();
    const { writes } = await configuration(kidsId);
    await stop(kidsId);
    await db
      .update(churchModule)
      .set({ isOn: false })
      .where(eq(churchModule.churchId, CHURCH_ID));

    const refused = await writes[what](userId);

    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe('MODULE_OFF');
  });

  it('brings back what was configured when it is turned on again', async () => {
    const { kidsId } = await seed();
    const { writes, stored } = await configuration(kidsId);
    for (const [what, userId] of WRITERS) {
      expect((await writes[what](userId)).statusCode).toBe(200);
    }
    const before = await stored();
    await stop(kidsId);

    expect((await updateScheduling(kidsId, { serving: true })).statusCode).toBe(
      200,
    );

    expect(await stored()).toEqual(before);
    expect(before).toMatchObject({
      minutes: 30,
      directions: [{ defaultDirection: 'all_in' }],
      eventGroups: { catchAllName: 'Rest' },
    });
    expect((await writes.usualSetup(KIDS_LEADER)).statusCode).toBe(200);
  });

  it('takes minutes with the switch that turns it on, not with one that keeps it off', async () => {
    const { kidsId } = await seed();
    await stop(kidsId);

    const kept = await updateScheduling(kidsId, {
      serving: false,
      prepMinutes: 5,
    });
    expect(kept.statusCode).toBe(409);
    const turnedOn = await updateScheduling(kidsId, {
      serving: true,
      prepMinutes: 5,
    });
    expect(turnedOn.json()).toMatchObject({ state: 'serving', prepMinutes: 5 });
  });
});

describe('GET and PATCH /ministries/:ministryId/scheduling', () => {
  it('answers a new Ministry serving, with nothing to wait for and no Prep or Wrap-up time', async () => {
    const fixture = await seed();

    const response = await getScheduling(fixture.kidsId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      state: 'serving',
      stopWouldWait: false,
      stopWouldEndAfter: null,
      stoppingAfter: null,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });
  });

  it('answers a Ministry without its settings row serving, with no Prep or Wrap-up time', async () => {
    const fixture = await seed();
    await dropSettingsRow(fixture.kidsId);

    const response = await getScheduling(fixture.kidsId);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      state: 'serving',
      stopWouldWait: false,
      stopWouldEndAfter: null,
      stoppingAfter: null,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });
  });

  it('saves a Ministry without its settings row, writing the row', async () => {
    const fixture = await seed();
    await dropSettingsRow(fixture.kidsId);
    await dropSettingsRow(fixture.worshipId);

    const stopped = await updateScheduling(fixture.kidsId, {
      serving: false,
      wrapUpMinutes: 10,
    });
    const timed = await updateScheduling(fixture.worshipId, {
      prepMinutes: 15,
    });

    expect(stopped.statusCode).toBe(200);
    expect(stopped.json()).toEqual({
      state: 'stopped',
      stopWouldWait: false,
      stopWouldEndAfter: null,
      stoppingAfter: null,
      prepMinutes: 0,
      wrapUpMinutes: 10,
    });
    expect(timed.statusCode).toBe(200);
    expect(timed.json()).toEqual({
      state: 'serving',
      stopWouldWait: false,
      stopWouldEndAfter: null,
      stoppingAfter: null,
      prepMinutes: 15,
      wrapUpMinutes: 0,
    });
    expect(await stopRequestedAt(fixture.kidsId)).toEqual(
      toDate({ instant: NOW }),
    );
    expect(await stopRequestedAt(fixture.worshipId)).toBeNull();
    expect((await getScheduling(fixture.kidsId)).json()).toEqual(
      stopped.json(),
    );
    expect((await getScheduling(fixture.worshipId)).json()).toEqual(
      timed.json(),
    );
  });

  it("answers not found for another Church's Ministry, with or without its settings row, and for an unknown id", async () => {
    await seed();
    const foreign = await buildMinistry({
      db,
      churchId: OTHER_CHURCH_ID,
      name: 'Foreign',
    });
    const rowless = await buildMinistry({
      db,
      churchId: OTHER_CHURCH_ID,
      name: 'Foreign without a row',
    });
    await dropSettingsRow(rowless.id);
    const unknownId = randomUUID();

    for (const ministryId of [foreign.id, rowless.id, unknownId]) {
      expect((await getScheduling(ministryId)).statusCode, ministryId).toBe(
        404,
      );
      const patched = await updateScheduling(ministryId, {
        serving: false,
        prepMinutes: 15,
      });
      expect(patched.statusCode, ministryId).toBe(404);
    }
    expect(await stopRequestedAt(foreign.id)).toBeNull();
    expect(await stopRequestedAt(rowless.id)).toBeUndefined();
    expect(await stopRequestedAt(unknownId)).toBeUndefined();
  });

  it('lets a leader change the minutes of their own Ministry and nothing else (#2017)', async () => {
    const fixture = await seed();
    const foreign = await buildMinistry({
      db,
      churchId: OTHER_CHURCH_ID,
      name: 'Foreign',
    });

    const saved = await updateScheduling(
      fixture.kidsId,
      { prepMinutes: 25, wrapUpMinutes: 10 },
      KIDS_LEADER,
    );

    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({
      state: 'serving',
      prepMinutes: 25,
      wrapUpMinutes: 10,
    });
    for (const body of [
      { serving: false },
      { serving: true },
      { serving: false, prepMinutes: 5 },
    ]) {
      const refused = await updateScheduling(fixture.kidsId, body, KIDS_LEADER);
      expect(refused.statusCode).toBe(403);
      expect(refused.json().error).toBe('FORBIDDEN');
    }
    for (const ministryId of [fixture.worshipId, foreign.id]) {
      const refused = await updateScheduling(
        ministryId,
        { prepMinutes: 5 },
        KIDS_LEADER,
      );
      expect(refused.statusCode).toBe(404);
    }
    expect((await getScheduling(fixture.kidsId)).json()).toEqual(saved.json());
    expect((await getScheduling(fixture.worshipId)).json()).toMatchObject({
      prepMinutes: 0,
    });
  });

  it('is Stopping until the last Event under way ends, then stopped', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Earlier',
      start: at(-60),
      end: at(30),
    });
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Last',
      start: at(60),
      end: at(120),
    });
    expect((await getScheduling(fixture.kidsId)).json()).toMatchObject({
      state: 'serving',
      stopWouldWait: true,
    });

    expect(await stop(fixture.kidsId)).toEqual({
      state: 'stopping',
      stopWouldWait: true,
      stopWouldEndAfter: null,
      stoppingAfter: {
        lastEnd: at(120).toString(),
        cycleNames: ['June'],
      },
      prepMinutes: 0,
      wrapUpMinutes: 0,
    });

    setTestClock({ instant: at(119) });
    expect((await getScheduling(fixture.kidsId)).json()).toMatchObject({
      state: 'stopping',
      stopWouldWait: true,
    });
    setTestClock({ instant: at(120) });
    expect((await getScheduling(fixture.kidsId)).json()).toMatchObject({
      state: 'stopped',
      stopWouldWait: false,
    });
  });

  it('answers before a stop what it would wait for, only to who may stop it (#2038)', async () => {
    const fixture = await seed();
    const july = await buildCycle({
      db,
      churchId: CHURCH_ID,
      name: 'July',
      startDate: parseCalendarDay({ value: '2026-07-01' }),
      endDate: parseCalendarDay({ value: '2026-07-31' }),
      state: 'open',
    });
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'June Event',
      start: at(60),
      end: at(120),
    });
    const before = (await getScheduling(fixture.kidsId)).json();
    expect(before).toMatchObject({
      state: 'serving',
      stopWouldWait: true,
      stopWouldEndAfter: {
        lastEnd: at(120).toString(),
        cycleNames: ['June'],
      },
      stoppingAfter: null,
    });

    const leaderReads = await getScheduling(fixture.kidsId, KIDS_LEADER);
    expect(leaderReads.json()).toMatchObject({
      stopWouldWait: true,
      stopWouldEndAfter: null,
    });
    const leaderSaves = await updateScheduling(
      fixture.kidsId,
      { prepMinutes: 5 },
      KIDS_LEADER,
    );
    expect(leaderSaves.statusCode).toBe(200);
    expect(leaderSaves.json()).toMatchObject({ stopWouldEndAfter: null });

    // More work comes in while the dialog is open: the stop answers with it.
    const lastEnd = at(30 * 24 * 60 + 60);
    await serve({
      ministryId: fixture.kidsId,
      cycleId: july.id,
      title: 'July Event',
      start: at(30 * 24 * 60),
      end: lastEnd,
    });
    const wouldBe = (await getScheduling(fixture.kidsId)).json();
    const stopped = await stop(fixture.kidsId);
    expect(stopped).toMatchObject({
      state: 'stopping',
      stopWouldEndAfter: null,
      stoppingAfter: {
        lastEnd: lastEnd.toString(),
        cycleNames: ['June', 'July'],
      },
    });
    expect(wouldBe.stopWouldEndAfter).toEqual(stopped.stoppingAfter);
  });

  it('never counts a Draft Cycle as work under way', async () => {
    const fixture = await seed();
    const july = await buildCycle({
      db,
      churchId: CHURCH_ID,
      name: 'July',
      startDate: parseCalendarDay({ value: '2026-07-01' }),
      endDate: parseCalendarDay({ value: '2026-07-31' }),
      state: 'draft',
    });
    await serve({
      ministryId: fixture.kidsId,
      cycleId: july.id,
      title: 'Draft',
      start: at(30 * 24 * 60),
      end: at(30 * 24 * 60 + 60),
    });

    expect((await getScheduling(fixture.kidsId)).json()).toMatchObject({
      stopWouldWait: false,
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });
  });

  it('keeps the first stop asked for, and serving: true serves again', async () => {
    const fixture = await seed();
    await stop(fixture.kidsId);
    const firstStop = await stopRequestedAt(fixture.kidsId);
    setTestClock({ instant: at(5) });
    await stop(fixture.kidsId);
    expect(await stopRequestedAt(fixture.kidsId)).toEqual(firstStop);

    const response = await updateScheduling(fixture.kidsId, { serving: true });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ state: 'serving' });
    expect(await stopRequestedAt(fixture.kidsId)).toBeNull();
  });

  it('saves whole minutes from 0 to 240 and refuses others', async () => {
    const fixture = await seed();

    const saved = await updateScheduling(fixture.kidsId, {
      prepMinutes: 240,
      wrapUpMinutes: 0,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ prepMinutes: 240, wrapUpMinutes: 0 });
    const flipped = await updateScheduling(fixture.kidsId, {
      prepMinutes: 0,
      wrapUpMinutes: 240,
    });
    expect(flipped.json()).toMatchObject({
      prepMinutes: 0,
      wrapUpMinutes: 240,
    });
    for (const field of ['prepMinutes', 'wrapUpMinutes']) {
      for (const minutes of [-1, 241, 1.5, '30']) {
        const refused = await updateScheduling(fixture.kidsId, {
          [field]: minutes,
        });
        expect(refused.statusCode, `${field} ${minutes}`).toBe(422);
      }
    }
    expect((await getScheduling(fixture.kidsId)).json()).toMatchObject({
      prepMinutes: 0,
      wrapUpMinutes: 240,
    });
  });

  it("lets a leader read their own Ministry's part and not another's", async () => {
    const fixture = await seed();

    expect((await getScheduling(fixture.kidsId, KIDS_LEADER)).statusCode).toBe(
      200,
    );
    expect(
      (await getScheduling(fixture.worshipId, KIDS_LEADER)).statusCode,
    ).toBe(404);
  });
});

async function stopRequestedAt(ministryId: string) {
  const [row] = await db
    .select({ at: ministrySchedulingSettings.stopRequestedAt })
    .from(ministrySchedulingSettings)
    .where(eq(ministrySchedulingSettings.ministryId, ministryId));
  return row?.at;
}

interface SaveBlockInput {
  participationId: string;
  eventTimeBlockId: string;
  serves: boolean;
  locale?: string;
}

/** The Kids leader's save of one block in Prepare. */
function saveBlock({
  participationId,
  eventTimeBlockId,
  serves,
  locale = 'pt-BR',
}: SaveBlockInput) {
  return app.inject({
    method: 'PUT',
    url: `/api/v1/prepare/participations/${participationId}/event-time-blocks/${eventTimeBlockId}/preparation`,
    headers: { 'x-user': KIDS_LEADER },
    cookies: { [appConfig.localeCookieName]: locale },
    payload: { serves },
  });
}

/** The Ministries serving a block of the Cycle, by name. */
async function servingInCycle(cycleId: string) {
  const rows = await db
    .selectDistinct({ name: ministry.name })
    .from(actuallyServes)
    .innerJoin(ministry, eq(ministry.id, actuallyServes.ministryId))
    .innerJoin(
      eventTimeBlock,
      eq(eventTimeBlock.id, actuallyServes.eventTimeBlockId),
    )
    .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
    .where(eq(event.cycleId, cycleId))
    .orderBy(asc(ministry.name));
  return rows.map(({ name }) => name);
}

/** The Ministries taking part in the Event, by name. */
async function participatingIn(eventId: string) {
  const rows = await db
    .select({ name: ministry.name })
    .from(ministryParticipation)
    .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
    .where(eq(ministryParticipation.eventId, eventId))
    .orderBy(asc(ministry.name));
  return rows.map(({ name }) => name);
}

/** July, draft, with Sunday applied; Kids and Worship usually serve it. */
async function draftJuly(fixture: Fixture) {
  const sunday = await buildEventTemplate({
    db,
    churchId: CHURCH_ID,
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        label: 'Service',
        startTime: parseTimeOfDay({ value: '10:00' }),
        endTime: parseTimeOfDay({ value: '12:00' }),
      },
    ],
  });
  const [service] = sunday.blocks;
  if (!service) throw new Error('template block');
  for (const ministryId of [fixture.kidsId, fixture.worshipId]) {
    await buildUsualSetup({
      db,
      churchId: CHURCH_ID,
      ministryId,
      sourceTemplateTimeBlockId: service.id,
      id: randomUUID(),
      serves: true,
      shiftSplit: { kind: 'equal', count: 1 },
      headcounts: [],
    });
  }
  const july = await buildCycle({
    db,
    churchId: CHURCH_ID,
    name: 'July',
    startDate: parseCalendarDay({ value: '2026-07-01' }),
    endDate: parseCalendarDay({ value: '2026-07-31' }),
    state: 'draft',
  });
  const applied = await app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${july.id}/apply-templates`,
    headers: { 'x-user': ADMIN },
    payload: { templateIds: [sunday.template.id] },
  });
  expect(applied.statusCode).toBe(201);
  return july.id;
}

function openCycle(cycleId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/open`,
    headers: { 'x-user': ADMIN },
  });
}

describe('way in 1: opening a Cycle', () => {
  it('gives a Stopping Ministry no actual blocks', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const julyId = await draftJuly(fixture);
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    expect((await openCycle(julyId)).statusCode).toBe(204);

    expect(await servingInCycle(julyId)).toEqual(['Worship']);
  });

  it('gives a stopped Ministry no actual blocks', async () => {
    const fixture = await seed();
    const julyId = await draftJuly(fixture);
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });

    expect((await openCycle(julyId)).statusCode).toBe(204);

    expect(await servingInCycle(julyId)).toEqual(['Worship']);
  });

  it('includes a Ministry whose stop was cancelled', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const julyId = await draftJuly(fixture);
    await stop(fixture.kidsId);
    expect(
      (await updateScheduling(fixture.kidsId, { serving: true })).json(),
    ).toMatchObject({ state: 'serving' });

    expect((await openCycle(julyId)).statusCode).toBe(204);

    expect(await servingInCycle(julyId)).toEqual(['Kids', 'Worship']);
  });

  it('includes a Ministry without its settings row', async () => {
    const fixture = await seed();
    const julyId = await draftJuly(fixture);
    await dropSettingsRow(fixture.kidsId);

    expect((await openCycle(julyId)).statusCode).toBe(204);

    expect(await servingInCycle(julyId)).toEqual(['Kids', 'Worship']);
  });
});

describe('the Open summary', () => {
  it('counts neither a Stopping Ministry nor a stopped one as pre-filled', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const julyId = await draftJuly(fixture);
    const prefilledCount = async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/admin/cycles/${julyId}/open-summary`,
        headers: { 'x-user': ADMIN },
      });
      expect(response.statusCode).toBe(200);
      return response.json().prefilledMinistryCount;
    };
    expect(await prefilledCount()).toBe(2);

    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });
    expect(await prefilledCount()).toBe(1);

    expect(await stop(fixture.worshipId)).toMatchObject({ state: 'stopped' });
    expect(await prefilledCount()).toBe(0);
  });
});

describe('"Needs review" on the Ministries list', () => {
  it('flags a serving or Stopping Ministry, and no longer once it stopped', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const template = await buildEventTemplate({
      db,
      churchId: CHURCH_ID,
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          label: 'Service',
          startTime: parseTimeOfDay({ value: '10:00' }),
          endTime: parseTimeOfDay({ value: '12:00' }),
        },
      ],
    });
    const [service] = template.blocks;
    if (!service) throw new Error('template block');
    for (const ministryId of [fixture.kidsId, fixture.worshipId]) {
      await buildUsualSetup({
        db,
        churchId: CHURCH_ID,
        ministryId,
        sourceTemplateTimeBlockId: service.id,
        id: randomUUID(),
        serves: true,
        // Ends after the block: needs review.
        shiftSplit: {
          kind: 'manual',
          spans: [
            {
              startTime: parseTimeOfDay({ value: '10:00' }),
              endTime: parseTimeOfDay({ value: '13:00' }),
            },
          ],
        },
        headcounts: [],
      });
    }
    const flagged = async () => {
      const read = async (query: string) => {
        const response = await app.inject({
          method: 'GET',
          url: `/api/v1/ministries/directory?limit=50${query}`,
          headers: { 'x-user': ADMIN },
        });
        expect(response.statusCode).toBe(200);
        return response.json();
      };
      const names = (rows: { name: string }[]) => rows.map(({ name }) => name);
      const all = await read('');
      const review = await read('&status=review');
      const marked = all.ministries.filter(
        (row: { needsReview: boolean }) => row.needsReview,
      );
      expect(names(review.ministries)).toEqual(names(marked));
      expect(all.counts.review).toBe(marked.length);
      return names(marked);
    };
    expect(await flagged()).toEqual(['Kids', 'Worship']);

    // Worship has no work under way; Kids keeps its Event until it ends.
    await stop(fixture.worshipId);
    await stop(fixture.kidsId);
    expect(await flagged()).toEqual(['Kids']);

    setTestClock({ instant: at(120) });
    expect(await flagged()).toEqual([]);

    await updateScheduling(fixture.worshipId, { serving: true });
    expect(await flagged()).toEqual(['Worship']);

    // Without its settings row, Kids serves again.
    await dropSettingsRow(fixture.kidsId);
    expect(await flagged()).toEqual(['Kids', 'Worship']);
  });
});

describe('"Hora de preparar" when a Cycle opens', () => {
  const KIDS_AND_WORSHIP_LEADER = 'serving-two-leader';

  /** Who leads Kids and Worship, beside the one who leads only Kids. */
  async function leaderOfBoth(fixture: Fixture) {
    const userId = KIDS_AND_WORSHIP_LEADER;
    const scope = { db, churchId: CHURCH_ID };
    await buildUser({
      db,
      id: userId,
      name: userId,
      email: `${userId}@serving.test`,
    });
    await buildChurchMembership({ ...scope, userId, accessLevel: 'member' });
    const profile = await buildVolunteer({ ...scope, userId });
    for (const ministryId of [fixture.kidsId, fixture.worshipId]) {
      await buildMinistryMembership({
        ...scope,
        volunteerId: profile.id,
        ministryId,
        ministryAccessLevel: 'leader',
        roleIds: [],
      });
    }
  }

  /** Who was told to prepare, and for which Ministries. */
  async function toldToPrepare() {
    const rows = await db
      .select({ payload: outboxMessage.payload })
      .from(outboxMessage);
    const told = rows.map(
      ({ payload }) =>
        payload as {
          kind: string;
          to: { userId: string };
          data: { ministryIds: string[] };
        },
    );
    return told
      .filter(({ kind }) => kind === 'cycle_ready_to_prepare')
      .map(({ to, data }) => ({
        userId: to.userId,
        ministryIds: data.ministryIds.toSorted(),
      }))
      .toSorted((left, right) => left.userId.localeCompare(right.userId));
  }

  it('tells every leader of a serving Ministry', async () => {
    const fixture = await seed();
    await leaderOfBoth(fixture);
    const julyId = await draftJuly(fixture);

    expect((await openCycle(julyId)).statusCode).toBe(204);

    const { kidsId, worshipId } = fixture;
    expect(await toldToPrepare()).toEqual([
      { userId: KIDS_LEADER, ministryIds: [kidsId] },
      {
        userId: KIDS_AND_WORSHIP_LEADER,
        ministryIds: [kidsId, worshipId].toSorted(),
      },
    ]);
  });

  it.each([
    { state: 'stopping', workUnderWay: true },
    { state: 'stopped', workUnderWay: false },
  ])('leaves out a $state Ministry, and a leader left with none', async ({
    state,
    workUnderWay,
  }) => {
    const fixture = await seed();
    await leaderOfBoth(fixture);
    if (workUnderWay) {
      await serve({
        ministryId: fixture.kidsId,
        cycleId: fixture.juneCycleId,
        title: 'Under way',
        start: at(60),
        end: at(120),
      });
    }
    const julyId = await draftJuly(fixture);
    expect(await stop(fixture.kidsId)).toMatchObject({ state });

    expect((await openCycle(julyId)).statusCode).toBe(204);

    expect(await toldToPrepare()).toEqual([
      { userId: KIDS_AND_WORSHIP_LEADER, ministryIds: [fixture.worshipId] },
    ]);
  });
});

function createEvent(cycleId: string, title: string) {
  const start = '2026-06-20T22:00:00.000Z';
  const end = '2026-06-20T23:00:00.000Z';
  return app.inject({
    method: 'POST',
    url: `/api/v1/admin/cycles/${cycleId}/events`,
    headers: { 'x-user': ADMIN },
    payload: {
      title,
      start,
      end,
      eventTimeBlocks: [{ label: 'Culto', startTime: start, endTime: end }],
    },
  });
}

describe('way in 2: an Event added to an Open Cycle', () => {
  it('seeds no participation for a Stopping Ministry', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    const created = await createEvent(fixture.juneCycleId, 'Added');

    expect(created.statusCode).toBe(201);
    expect(await participatingIn(created.json().event.id)).toEqual(['Worship']);
  });

  it('seeds no participation for a stopped Ministry', async () => {
    const fixture = await seed();
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });

    const created = await createEvent(fixture.juneCycleId, 'Added');

    expect(created.statusCode).toBe(201);
    expect(await participatingIn(created.json().event.id)).toEqual(['Worship']);
  });

  it('seeds a participation for a Ministry without its settings row', async () => {
    const fixture = await seed();
    await dropSettingsRow(fixture.kidsId);

    const created = await createEvent(fixture.juneCycleId, 'Added');

    expect(created.statusCode).toBe(201);
    expect(await participatingIn(created.json().event.id)).toEqual([
      'Kids',
      'Worship',
    ]);
  });
});

describe('way in 3: create-on-read when a leader opens Prepare', () => {
  function openPrepare(fixture: Fixture) {
    return app.inject({
      method: 'GET',
      url: `/api/v1/prepare/cycles/${fixture.juneCycleId}/participation?ministryId=${fixture.kidsId}`,
      headers: { 'x-user': KIDS_LEADER },
    });
  }

  async function eventTitles(fixture: Fixture) {
    const response = await openPrepare(fixture);
    expect(response.statusCode).toBe(200);
    const { events } = response.json() as {
      events: { event: { title: string } }[];
    };
    return events.map(({ event: { title } }) => title);
  }

  it('creates nothing for a new Event while Stopping, keeps the Events it has, and creates it once serving again', async () => {
    const fixture = await seed();
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const fresh = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'New',
      start: at(24 * 60),
      end: at(24 * 60 + 60),
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    expect(await eventTitles(fixture)).toEqual(['Under way']);
    expect(await participatingIn(fresh.eventId)).toEqual([]);

    await updateScheduling(fixture.kidsId, { serving: true });
    expect(await eventTitles(fixture)).toEqual(['Under way', 'New']);
    expect(await participatingIn(fresh.eventId)).toEqual(['Kids']);
  });

  it('creates nothing for a new Event once stopped', async () => {
    const fixture = await seed();
    const fresh = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'New',
      start: at(24 * 60),
      end: at(24 * 60 + 60),
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });

    expect(await eventTitles(fixture)).toEqual([]);
    expect(await participatingIn(fresh.eventId)).toEqual([]);
  });

  it('creates the participation for a new Event of a Ministry without its settings row', async () => {
    const fixture = await seed();
    const fresh = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'New',
      start: at(24 * 60),
      end: at(24 * 60 + 60),
    });
    await dropSettingsRow(fixture.kidsId);

    expect(await eventTitles(fixture)).toEqual(['New']);
    expect(await participatingIn(fresh.eventId)).toEqual(['Kids']);
  });
});

describe('way in 4: turning a block on by hand', () => {
  /** Kids serves the first block of "Served" and takes part in "Unserved" serving none. */
  async function servedAndUnserved(fixture: Fixture) {
    const served = await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Served',
      start: at(60),
      end: at(120),
    });
    const secondBlock = await buildEventTimeBlock({
      db,
      churchId: CHURCH_ID,
      eventId: served.eventId,
      start: at(60),
      end: at(120),
      label: 'Second',
    });
    const unserved = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'Unserved',
      start: at(24 * 60),
      end: at(24 * 60 + 60),
    });
    const unservedParticipation = await buildMinistryParticipation({
      db,
      churchId: CHURCH_ID,
      ministryId: fixture.kidsId,
      eventId: unserved.eventId,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    return {
      served: { ...served, secondBlockId: secondBlock.id },
      unserved: {
        participationId: unservedParticipation.id,
        eventTimeBlockId: unserved.eventTimeBlockId,
      },
    };
  }

  function turnOn(
    participationId: string,
    eventTimeBlockId: string,
    locale?: string,
  ) {
    return saveBlock({
      participationId,
      eventTimeBlockId,
      serves: true,
      locale,
    });
  }

  async function kidsServes(fixture: Fixture, eventTimeBlockId: string) {
    const rows = await db
      .select({ ministryId: actuallyServes.ministryId })
      .from(actuallyServes)
      .where(
        and(
          eq(actuallyServes.ministryId, fixture.kidsId),
          eq(actuallyServes.eventTimeBlockId, eventTimeBlockId),
        ),
      );
    return rows.length > 0;
  }

  const REFUSAL =
    'Este ministério está encerrando a Escala de voluntários. Ele termina os eventos em que já atua, mas não entra em eventos novos. Para voltar a escalar aqui, um administrador da igreja pode cancelar o encerramento na página do ministério, em Configurações › Escala de voluntários.';
  const NOT_SERVING =
    'Este ministério não usa a Escala de voluntários. Para usar, um administrador da igreja pode ligá-la na página do ministério, em Configurações › Escala de voluntários.';
  const NOT_SERVING_EN =
    "This Ministry doesn't use Volunteer Scheduling. To use it, a church administrator can switch it on in the Ministry's page, in Settings › Volunteer Scheduling.";

  it('turns a block on in an Event the Stopping Ministry already serves, and refuses one in an Event it does not', async () => {
    const fixture = await seed();
    const { served: inServed, unserved } = await servedAndUnserved(fixture);
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    const allowed = await turnOn(
      inServed.participationId,
      inServed.secondBlockId,
    );
    expect(allowed.statusCode).toBe(200);
    expect(await kidsServes(fixture, inServed.secondBlockId)).toBe(true);

    const refused = await turnOn(
      unserved.participationId,
      unserved.eventTimeBlockId,
    );
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: 'MINISTRY_STOPPING',
      message: REFUSAL,
    });
    expect(await kidsServes(fixture, unserved.eventTimeBlockId)).toBe(false);
  });

  it('turns a block on in an Event it does not serve yet, for a Ministry without its settings row', async () => {
    const fixture = await seed();
    const { unserved } = await servedAndUnserved(fixture);
    await dropSettingsRow(fixture.kidsId);

    const saved = await turnOn(
      unserved.participationId,
      unserved.eventTimeBlockId,
    );

    expect(saved.statusCode, saved.body).toBe(200);
    expect(await kidsServes(fixture, unserved.eventTimeBlockId)).toBe(true);
  });

  it('refuses a block once stopped, in an Event it served that has ended too', async () => {
    const fixture = await seed();
    const ended = await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Ended',
      start: at(-120),
      end: at(-60),
    });
    const endedSecondBlock = await buildEventTimeBlock({
      db,
      churchId: CHURCH_ID,
      eventId: ended.eventId,
      start: at(-120),
      end: at(-60),
      label: 'Second',
    });
    const unserved = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'Unserved',
      start: at(24 * 60),
      end: at(24 * 60 + 60),
    });
    const participation = await buildMinistryParticipation({
      db,
      churchId: CHURCH_ID,
      ministryId: fixture.kidsId,
      eventId: unserved.eventId,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });

    const refused = await turnOn(participation.id, unserved.eventTimeBlockId);

    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: 'MINISTRY_NOT_SERVING',
      message: NOT_SERVING,
    });
    const inEnded = await turnOn(
      ended.participationId,
      endedSecondBlock.id,
      'en',
    );
    expect(inEnded.statusCode).toBe(409);
    expect(inEnded.json()).toMatchObject({
      error: 'MINISTRY_NOT_SERVING',
      message: NOT_SERVING_EN,
    });
  });

  it('while Stopping, still saves blocks of an Event it serves that has ended', async () => {
    const fixture = await seed();
    const ended = await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Ended',
      start: at(-120),
      end: at(-60),
    });
    const endedSecondBlock = await buildEventTimeBlock({
      db,
      churchId: CHURCH_ID,
      eventId: ended.eventId,
      start: at(-120),
      end: at(-60),
      label: 'Second',
    });
    const { unserved } = await servedAndUnserved(fixture);
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    for (const blockId of [ended.eventTimeBlockId, endedSecondBlock.id]) {
      const saved = await turnOn(ended.participationId, blockId);
      expect(saved.statusCode).toBe(200);
      expect(await kidsServes(fixture, blockId)).toBe(true);
    }
    const refused = await turnOn(
      unserved.participationId,
      unserved.eventTimeBlockId,
    );
    expect(refused.json()).toMatchObject({ error: 'MINISTRY_STOPPING' });
  });

  it('does not count a cancelled block as serving the Event', async () => {
    const fixture = await seed();
    const { served: inServed } = await servedAndUnserved(fixture);
    await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Elsewhere',
      start: at(180),
      end: at(240),
    });
    await db
      .update(eventTimeBlock)
      .set({ status: 'cancelled' })
      .where(eq(eventTimeBlock.id, inServed.eventTimeBlockId));
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });

    const refused = await turnOn(
      inServed.participationId,
      inServed.secondBlockId,
    );

    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: 'MINISTRY_STOPPING' });
    expect(await kidsServes(fixture, inServed.secondBlockId)).toBe(false);
  });

  it('does not count a cancelled Event as work under way', async () => {
    const fixture = await seed();
    const { served: inServed, unserved } = await servedAndUnserved(fixture);
    await db
      .update(event)
      .set({ status: 'cancelled' })
      .where(eq(event.id, inServed.eventId));
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopped' });

    const elsewhere = await turnOn(
      unserved.participationId,
      unserved.eventTimeBlockId,
    );
    expect(elsewhere.statusCode).toBe(409);
    expect(elsewhere.json()).toMatchObject({ error: 'MINISTRY_NOT_SERVING' });
    const inCancelled = await turnOn(
      inServed.participationId,
      inServed.secondBlockId,
    );
    expect(inCancelled.statusCode).toBe(409);
    expect(inCancelled.json()).toMatchObject({ error: 'EVENT_CANCELLED' });
    expect(await kidsServes(fixture, inServed.secondBlockId)).toBe(false);
  });
});

describe('an Event edit that adds a block', () => {
  interface TakePartInput {
    ministryId: string;
    eventId: string;
  }

  /** The Ministry takes part in the Event and serves none of its blocks. */
  async function takePart({ ministryId, eventId }: TakePartInput) {
    const { id } = await buildMinistryParticipation({
      db,
      churchId: CHURCH_ID,
      ministryId,
      eventId,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    return id;
  }

  interface EditInput {
    fixture: Fixture;
    eventId: string;
    /** Left out, the Event's first block is dropped. */
    keptBlockId?: string;
  }

  /** The 60–120 Event grows to 180, with an "Extra" block in the new hour. */
  async function addBlockByEdit({ fixture, eventId, keptBlockId }: EditInput) {
    const kept = {
      id: keptBlockId,
      label: 'Kept',
      startTime: iso(60),
      endTime: iso(120),
    };
    const extra = {
      label: 'Extra',
      startTime: iso(120),
      endTime: iso(180),
    };
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/cycles/${fixture.juneCycleId}/events/${eventId}/edit`,
      headers: { 'x-user': ADMIN },
      payload: {
        start: iso(60),
        end: iso(180),
        eventTimeBlocks: keptBlockId ? [kept, extra] : [extra],
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const [added] = await db
      .select({ id: eventTimeBlock.id })
      .from(eventTimeBlock)
      .where(
        and(
          eq(eventTimeBlock.eventId, eventId),
          eq(eventTimeBlock.label, 'Extra'),
        ),
      );
    if (!added) throw new Error('no block added');
    return added.id;
  }

  const iso = (minutes: number) =>
    toDate({ instant: at(minutes) }).toISOString();

  /** The Ministries with a Shift in the block, by name. */
  async function shiftsIn(eventTimeBlockId: string) {
    const rows = await db
      .select({ name: ministry.name })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .where(eq(shift.eventTimeBlockId, eventTimeBlockId))
      .orderBy(asc(ministry.name));
    return rows.map(({ name }) => name);
  }

  /** "Under way", which Kids serves, and "Unserved", where both take part and neither serves. */
  async function underWayAndUnserved(fixture: Fixture) {
    const underWay = await serve({
      ministryId: fixture.kidsId,
      cycleId: fixture.juneCycleId,
      title: 'Under way',
      start: at(60),
      end: at(120),
    });
    const unserved = await unservedEvent(fixture);
    return { underWay, unserved };
  }

  async function unservedEvent(fixture: Fixture) {
    const added = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'Unserved',
      start: at(60),
      end: at(120),
    });
    const { eventId } = added;
    await takePart({ ministryId: fixture.worshipId, eventId });
    const kidsParticipationId = await takePart({
      ministryId: fixture.kidsId,
      eventId,
    });
    return { ...added, kidsParticipationId };
  }

  it('gives no Ministry a Shift, also one that serves another block of the Event (#1894)', async () => {
    const fixture = await seed();
    const { underWay, unserved } = await underWayAndUnserved(fixture);
    await buildShift({
      db,
      churchId: CHURCH_ID,
      participationId: underWay.participationId,
      eventTimeBlockId: underWay.eventTimeBlockId,
      start: at(60),
      end: at(120),
    });

    const inUnserved = await addBlockByEdit({
      fixture,
      eventId: unserved.eventId,
      keptBlockId: unserved.eventTimeBlockId,
    });
    const inServed = await addBlockByEdit({
      fixture,
      eventId: underWay.eventId,
      keptBlockId: underWay.eventTimeBlockId,
    });

    expect(await shiftsIn(inUnserved)).toEqual([]);
    expect(await shiftsIn(inServed)).toEqual([]);
    expect(await shiftsIn(underWay.eventTimeBlockId)).toEqual(['Kids']);
  });

  it('gives the Ministry its Shift once the leader turns the block on', async () => {
    const fixture = await seed();
    const { underWay } = await underWayAndUnserved(fixture);
    const added = await addBlockByEdit({
      fixture,
      eventId: underWay.eventId,
      keptBlockId: underWay.eventTimeBlockId,
    });

    const turnedOn = await saveBlock({
      participationId: underWay.participationId,
      eventTimeBlockId: added,
      serves: true,
    });

    expect(turnedOn.statusCode, turnedOn.body).toBe(200);
    expect(await shiftsIn(added)).toEqual(['Kids']);
  });

  it('lets the leader clear a Shift a block got before #1894, and then ask for availability', async () => {
    const fixture = await seed();
    const { underWay, unserved } = await underWayAndUnserved(fixture);
    await staffWithEligibleVolunteer({ fixture, ...underWay });
    const added = await addBlockByEdit({
      fixture,
      eventId: unserved.eventId,
      keptBlockId: unserved.eventTimeBlockId,
    });
    // The empty Shift an added block used to get, kept by #1894.
    await buildShift({
      db,
      churchId: CHURCH_ID,
      participationId: unserved.kidsParticipationId,
      eventTimeBlockId: added,
      start: at(120),
      end: at(180),
    });
    expect(await stop(fixture.kidsId)).toMatchObject({ state: 'stopping' });
    const blocked = await askAvailability(fixture);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({
      error: 'ASK_BLOCKED_FLAGGED_SHIFTS',
    });

    const cleared = await saveBlock({
      participationId: unserved.kidsParticipationId,
      eventTimeBlockId: added,
      serves: false,
    });

    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(await shiftsIn(added)).toEqual([]);
    const asked = await askAvailability(fixture);
    expect(asked.statusCode, asked.body).toBe(200);
  });

  function askAvailability(fixture: Fixture) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/prepare/cycles/${fixture.juneCycleId}/ask-availability`,
      headers: { 'x-user': KIDS_LEADER },
      payload: { ministryId: fixture.kidsId },
    });
  }

  interface StaffInput {
    fixture: Fixture;
    participationId: string;
    eventTimeBlockId: string;
  }

  /** The 60–120 block needs one Helper, a Role one Kids Volunteer holds. */
  async function staffWithEligibleVolunteer({
    fixture: { kidsId },
    participationId,
    eventTimeBlockId,
  }: StaffInput) {
    const scope = { db, churchId: CHURCH_ID };
    const helper = await buildRole({
      ...scope,
      ministryId: kidsId,
      name: 'Helper',
    });
    const room = await buildSector({
      ...scope,
      ministryId: kidsId,
      name: 'Room',
    });
    const needed = await buildShift({
      ...scope,
      participationId,
      eventTimeBlockId,
      start: at(60),
      end: at(120),
    });
    await buildShiftRequirement({
      ...scope,
      participationId,
      shiftId: needed.id,
      roleId: helper.id,
      sectorId: room.id,
      peopleNeeded: 1,
    });
    const userId = 'serving-helper';
    await buildUser({
      db,
      id: userId,
      name: userId,
      email: `${userId}@serving.test`,
    });
    await buildChurchMembership({ ...scope, userId, accessLevel: 'member' });
    const profile = await buildVolunteer({ ...scope, userId });
    await buildMinistryMembership({
      ...scope,
      volunteerId: profile.id,
      ministryId: kidsId,
      ministryAccessLevel: 'volunteer',
      roleIds: [helper.id],
    });
  }
});

describe('a stop saved while a way in runs', () => {
  type Request = () => ReturnType<typeof openCycle>;

  interface RaceInput {
    /** The table `first` is held at: it keeps its locks and cannot commit. */
    heldTable: string;
    first: Request;
    second: Request;
  }

  async function lockWaiters() {
    const { rows } = await db.execute<{ waiting: number }>(
      sql`select count(*)::int as waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    return rows[0]?.waiting ?? 0;
  }

  /** `second` starts with `first` in flight, and must wait for its commit. */
  async function race({ heldTable, first, second }: RaceInput) {
    const started: ReturnType<Request>[] = [];
    await db
      .transaction(async (tx) => {
        // Lets `first` read the table and lock its rows, but not write it.
        await tx.execute(
          sql`lock table ${sql.identifier(heldTable)} in share mode`,
        );
        for (const request of [first, second]) {
          started.push(request());
          await expect
            .poll(lockWaiters, { timeout: 5_000 })
            .toBe(started.length);
        }
      })
      .catch(async (error) => {
        await Promise.allSettled(started);
        throw error;
      });
    const [firstAnswer, secondAnswer] = await Promise.all(started);
    if (!firstAnswer || !secondAnswer) throw new Error('both requests start');
    return { firstAnswer, secondAnswer };
  }

  /** The stop holds the Ministry and is about to write its settings. */
  async function stopThen(fixture: Fixture, wayIn: Request) {
    const { firstAnswer, secondAnswer } = await race({
      heldTable: 'ministry_scheduling_settings',
      first: () => updateScheduling(fixture.kidsId, { serving: false }),
      second: wayIn,
    });
    expect(firstAnswer.statusCode).toBe(200);
    return secondAnswer;
  }

  interface ThenStopInput {
    fixture: Fixture;
    /** A table the way in writes after it read whether Kids serves. */
    heldTable: string;
    wayIn: Request;
  }

  async function thenStop({ fixture, heldTable, wayIn }: ThenStopInput) {
    const { firstAnswer, secondAnswer } = await race({
      heldTable,
      first: wayIn,
      second: () => updateScheduling(fixture.kidsId, { serving: false }),
    });
    expect(secondAnswer.statusCode).toBe(200);
    return { answer: firstAnswer, stopped: secondAnswer.json() };
  }

  it('leaves Kids out of a Cycle opening while the stop is in flight', async () => {
    const fixture = await seed();
    const julyId = await draftJuly(fixture);

    const opened = await stopThen(fixture, () => openCycle(julyId));

    expect(opened.statusCode).toBe(204);
    expect(await servingInCycle(julyId)).toEqual(['Worship']);
  });

  it('leaves Kids out of a Cycle opening while a stop without its settings row is in flight', async () => {
    const fixture = await seed();
    const julyId = await draftJuly(fixture);
    await dropSettingsRow(fixture.kidsId);

    const opened = await stopThen(fixture, () => openCycle(julyId));

    expect(opened.statusCode).toBe(204);
    expect(await servingInCycle(julyId)).toEqual(['Worship']);
    expect(await stopRequestedAt(fixture.kidsId)).toEqual(
      toDate({ instant: NOW }),
    );
  });

  it('counts the Cycle that opens first as work under way', async () => {
    const fixture = await seed();
    const julyId = await draftJuly(fixture);

    const { answer, stopped } = await thenStop({
      fixture,
      heldTable: 'outbox_message',
      wayIn: () => openCycle(julyId),
    });

    expect(answer.statusCode).toBe(204);
    expect(await servingInCycle(julyId)).toEqual(['Kids', 'Worship']);
    expect(stopped).toMatchObject({ state: 'stopping' });
  });

  it('leaves Kids out of an Event added while the stop is in flight', async () => {
    const fixture = await seed();

    const created = await stopThen(fixture, () =>
      createEvent(fixture.juneCycleId, 'Added'),
    );

    expect(created.statusCode).toBe(201);
    expect(await participatingIn(created.json().event.id)).toEqual(['Worship']);
  });

  it('waits for an Event being added, which Kids then takes part in', async () => {
    const fixture = await seed();

    const { answer, stopped } = await thenStop({
      fixture,
      heldTable: 'outbox_message',
      wayIn: () => createEvent(fixture.juneCycleId, 'Added'),
    });

    expect(answer.statusCode).toBe(201);
    expect(await participatingIn(answer.json().event.id)).toEqual([
      'Kids',
      'Worship',
    ]);
    expect(stopped).toMatchObject({ state: 'stopped' });
  });

  /** An Event Kids takes part in and serves no block of, and that block's save. */
  async function unservedBlock(fixture: Fixture) {
    const { eventId, eventTimeBlockId } = await addEvent({
      cycleId: fixture.juneCycleId,
      title: 'Unserved',
      start: at(60),
      end: at(120),
    });
    const { id: participationId } = await buildMinistryParticipation({
      db,
      churchId: CHURCH_ID,
      ministryId: fixture.kidsId,
      eventId,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
    return () => saveBlock({ participationId, eventTimeBlockId, serves: true });
  }

  it('refuses a block saved while the stop is in flight', async () => {
    const fixture = await seed();
    const turnOn = await unservedBlock(fixture);

    const refused = await stopThen(fixture, turnOn);

    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: 'MINISTRY_NOT_SERVING' });
    expect(await servingInCycle(fixture.juneCycleId)).toEqual([]);
  });

  it('counts the block that is saved first as work under way', async () => {
    const fixture = await seed();
    const turnOn = await unservedBlock(fixture);

    const { answer, stopped } = await thenStop({
      fixture,
      heldTable: 'shift',
      wayIn: turnOn,
    });

    expect(answer.statusCode).toBe(200);
    expect(await servingInCycle(fixture.juneCycleId)).toEqual(['Kids']);
    expect(stopped).toMatchObject({ state: 'stopping' });
  });
});
