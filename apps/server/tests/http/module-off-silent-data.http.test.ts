import {
  actuallyServes,
  assignment,
  assignmentAudit,
  availabilityAsk,
  availabilityCheck,
  cycle,
  event,
  eventGroup,
  eventGroupTemplate,
  eventTimeBlock,
  ministryParticipation,
  ministrySchedulingSettings,
  outboxMessage,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
  unavailableShift,
  usualSetup,
} from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { ne } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { buildCycle } from '@/seeds/builders/scheduling';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  after,
  buildModuleChurches,
  HOUR_MS,
  moduleCalls,
  NOW,
} from '@/tests/test-support/church-modules';
import {
  buildSchedulingChurch,
  november,
  type SchedulingChurch,
} from '@/tests/test-support/scheduling-church';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

/**
 * While Volunteer Scheduling is off its data stays in step, silently: the same
 * changes to the calendar and to a Ministry leave the same Scheduling rows as
 * while it is on, and only Core's answers hide what they did.
 */

const OUTBOX_BATCH = 50;

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

const startOver = async () => {
  setTestClock({ instant: NOW });
  server.emailSender.sent.length = 0;
  await truncateAll();
  await buildModuleChurches();
  return buildSchedulingChurch({ server: () => server });
};

afterEach(() => {
  resetClock();
});

const switchTo = async (isOn: boolean) => {
  expect((await turn({ isOn })).statusCode).toBe(200);
};

/** Events to move, edit and cancel, one per way; everyone was told. */
async function buildNovember(church: SchedulingChurch) {
  const { staffedEvent } = church;
  const one = (person?: 'vera' | 'caio') => (bounds: [string, string]) => [
    { label: 'Turno', bounds, person },
  ];
  const at = ['10:00', '11:00'] as const;
  const later = ['14:00', '15:00'] as const;
  const events = {
    moved: await staffedEvent({
      title: 'Movido',
      day: 8,
      bounds: at,
      blocks: one('vera')([...at]),
    }),
    // Vera serves here already, when the one above lands on it.
    movedOnto: await staffedEvent({
      title: 'Ocupado',
      day: 8,
      bounds: later,
      blocks: one('vera')([...later]),
    }),
    blockMoved: await staffedEvent({
      title: 'Turno movido',
      day: 9,
      bounds: ['09:00', '16:00'],
      blocks: one('caio')([...at]),
    }),
    blockMovedOnto: await staffedEvent({
      title: 'Também ocupado',
      day: 9,
      bounds: later,
      blocks: one('caio')([...later]),
    }),
    edited: await staffedEvent({
      title: 'Editado',
      day: 10,
      bounds: at,
      blocks: one('vera')([...at]),
    }),
    editedOnto: await staffedEvent({
      title: 'Ocupado de novo',
      day: 10,
      bounds: later,
      blocks: one('vera')([...later]),
    }),
    cancelled: await staffedEvent({
      title: 'Cancelado',
      day: 11,
      bounds: at,
      blocks: one('vera')([...at]),
    }),
    blockCancelled: await staffedEvent({
      title: 'Turno cancelado',
      day: 12,
      bounds: ['10:00', '12:00'],
      blocks: [
        { label: 'Primeiro', bounds: at, person: 'caio' },
        { label: 'Segundo', bounds: ['11:00', '12:00'], person: 'vera' },
      ],
    }),
    nobodys: await staffedEvent({
      title: 'Sem ninguém',
      day: 13,
      bounds: at,
      blocks: one()([...at]),
    }),
  };
  await church.askAvailability(events.nobodys.shiftIds);
  await church.publish();
  // Vera asks for a swap in the Event that is cancelled.
  const [swapped] = [...church.labels].find(
    ([, label]) => label === 'vera in Cancelado Turno',
  ) ?? [''];
  await church.ask({
    as: church.key('vera'),
    method: 'POST',
    path: `/volunteer/assignments/${swapped}/swap-requests`,
    payload: { note: 'Vou viajar nesse dia.' },
  });
  const draft = await buildCycle({
    db,
    churchId: church.churchId,
    name: 'Dezembro',
    startDate: parseCalendarDay({ value: '2026-12-01' }),
    endDate: parseCalendarDay({ value: '2026-12-13' }),
    state: 'draft',
  });
  church.labels.set(draft.id, 'December');
  await church.ask({
    method: 'POST',
    path: `/admin/cycles/${draft.id}/apply-templates`,
    payload: { templateIds: [church.templateId] },
  });
  return { ...events, draftId: draft.id };
}

type November = Awaited<ReturnType<typeof buildNovember>>;

/** Every change of section 7 of the spec, through the API, with what each answered. */
async function changeEverything(church: SchedulingChurch, seeded: November) {
  const { ask, cycleId, ministryId, people } = church;
  const admin = `/admin/cycles/${cycleId}/events`;
  const post = (path: string, payload: object = {}) =>
    ask({ method: 'POST', path, payload });
  const { moved, blockMoved, edited, cancelled, blockCancelled, nobodys } =
    seeded;
  const [movedBlockId] = blockMoved.blockIds;
  const [editedBlockId] = edited.blockIds;
  const [cancelledBlockId] = blockCancelled.blockIds;

  const move = { start: november(8, '14:30') };
  const movePath = `${admin}/${moved.eventId}/move`;
  const blockMove = { start: november(9, '14:30') };
  const blockMovePath = `${admin}/${blockMoved.eventId}/event-time-blocks/${movedBlockId}/move`;
  const edit = {
    start: november(10, '14:00'),
    end: november(10, '15:00'),
    eventTimeBlocks: [
      {
        id: editedBlockId,
        label: 'Turno',
        startTime: november(10, '14:00'),
        endTime: november(10, '15:00'),
      },
    ],
  };
  const editPath = `${admin}/${edited.eventId}/edit`;
  const cancel = { confirmation: 'cancelar' };
  const cancelPath = `${admin}/${cancelled.eventId}/cancel`;
  const blockCancelPath = `${admin}/${blockCancelled.eventId}/event-time-blocks/${cancelledBlockId}/cancel`;

  const answers = {
    openSummary: await ask({
      method: 'GET',
      path: `/admin/cycles/${seeded.draftId}/open-summary`,
    }),
    movePreview: await post(`${movePath}/preview`, move),
    move: await post(movePath, move),
    blockMovePreview: await post(`${blockMovePath}/preview`, blockMove),
    blockMove: await post(blockMovePath, blockMove),
    editPreview: await post(`${editPath}/preview`, edit),
    edit: await post(editPath, edit),
    cancelPreview: await post(`${cancelPath}/preview`),
    cancel: await post(cancelPath, cancel),
    blockCancelPreview: await post(`${blockCancelPath}/preview`),
    blockCancel: await post(blockCancelPath, cancel),
    nobodysCancelPreview: await post(
      `${admin}/${nobodys.eventId}/cancel/preview`,
    ),
  };

  await post(`/admin/cycles/${seeded.draftId}/open`);
  await post(admin, {
    title: 'Vigília',
    start: november(20, '20:00'),
    end: november(20, '22:00'),
    eventTimeBlocks: [
      {
        label: 'Noite',
        startTime: november(20, '20:00'),
        endTime: november(20, '22:00'),
      },
    ],
  });
  await post(`/ministries/${ministryId}/members`, {
    memberId: `m-${church.key('nina')}`,
    ministryAccessLevel: 'volunteer',
    roleIds: [church.roleId],
  });
  await ask({
    method: 'DELETE',
    path: `/people/m-${church.key('bento')}/ministry-memberships/${people.bento?.membershipId}`,
    payload: {},
  });
  return answers;
}

/** Scheduling's tables and what it keeps in Core's calendar. */
const SCHEDULING_TABLES: Record<string, PgTable> = {
  actuallyServes,
  assignment,
  assignmentAudit,
  availabilityAsk,
  availabilityCheck,
  cycle,
  event,
  eventGroup,
  eventGroupTemplate,
  eventTimeBlock,
  ministryParticipation,
  ministrySchedulingSettings,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
  unavailableShift,
  usualSetup,
};

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
/** Written by the database's own clock, which no test sets. */
const DATABASE_TIMES: ReadonlySet<string> = new Set([
  'createdAt',
  'updatedAt',
  'timestamp',
  'assignedAt',
  'toldAt',
]);

/** Every row as text, each id by what it names, so two runs compare. */
async function schedulingRows({ labels }: SchedulingChurch) {
  const told = (rows: object[]) =>
    rows
      .map((row) =>
        JSON.stringify(row, (key, value) =>
          DATABASE_TIMES.has(key) ? undefined : value,
        ).replace(UUID, (id) => labels.get(id) ?? '<new>'),
      )
      .toSorted();
  const rows: Record<string, string[]> = {};
  for (const [name, table] of Object.entries(SCHEDULING_TABLES)) {
    rows[name] = told(await db.select().from(table));
  }
  // Core's own notice leaves Scheduling's facts out while off; its tests say so.
  rows.queued = told(
    (
      await db
        .select({ payload: outboxMessage.payload })
        .from(outboxMessage)
        .where(ne(outboxMessage.status, 'sent'))
    ).filter(({ payload }) => !JSON.stringify(payload).includes('ministry_')),
  );
  return rows;
}

async function runWith({ isOn }: { isOn: boolean }) {
  const church = await startOver();
  const seeded = await buildNovember(church);
  if (!isOn) await switchTo(false);
  const answers = await changeEverything(church, seeded);
  return { answers, rows: await schedulingRows(church) };
}

describe('the same changes while Volunteer Scheduling is on, and while it is off', () => {
  let on: Awaited<ReturnType<typeof runWith>>;
  let off: Awaited<ReturnType<typeof runWith>>;

  beforeAll(async () => {
    on = await runWith({ isOn: true });
    off = await runWith({ isOn: false });
  });

  it.each([
    ...Object.keys(SCHEDULING_TABLES),
    'queued',
  ])('leave the same rows: %s', (name) => {
    expect(on.rows[name]?.length).toBeGreaterThan(0);
    expect(off.rows[name]).toEqual(on.rows[name]);
  });

  it('count no pre-filled Ministry in the Open summary while off', () => {
    const { eventCount } = on.answers.openSummary;
    expect(on.answers.openSummary).toEqual({
      eventCount,
      prefilledMinistryCount: 1,
    });
    expect(off.answers.openSummary).toEqual({
      eventCount,
      prefilledMinistryCount: 0,
    });
  });

  it.each([
    ['movePreview', 'clashes'],
    ['blockMovePreview', 'clashes'],
    ['editPreview', 'clashes'],
    ['move', 'withdrawn'],
    ['blockMove', 'withdrawn'],
    ['edit', 'withdrawn'],
  ] as const)('%s: whoever the change withdraws shows only while on', (answer, field) => {
    expect(on.answers[answer][field]).toHaveLength(1);
    expect(off.answers[answer][field]).toEqual([]);
  });

  const NOBODY = {
    volunteerCount: 0,
    ministryCount: 0,
    ministries: [],
    openSwapRequestCount: 0,
  };

  it.each([
    ['cancelPreview', 1],
    ['cancel', 1],
    ['blockCancelPreview', 0],
    ['blockCancel', 0],
  ] as const)('%s: who is told shows while on; off, only that nobody is', (answer, swaps) => {
    expect(on.answers[answer]).toMatchObject({
      volunteerCount: 1,
      ministryCount: 1,
      ministries: [{ ministryName: 'Louvor', volunteerCount: 1 }],
      openSwapRequestCount: swaps,
      peopleAssignedNotTold: false,
    });
    expect(off.answers[answer]).toMatchObject({
      ...NOBODY,
      peopleAssignedNotTold: true,
    });
  });

  it('an Event nobody is assigned to: no warning, on or off', () => {
    for (const { answers } of [on, off]) {
      expect(answers.nobodysCancelPreview.peopleAssignedNotTold).toBe(false);
    }
    expect(off.answers.nobodysCancelPreview).toMatchObject(NOBODY);
  });
});

describe('what the leader still has to send, once it is on again', () => {
  let church: SchedulingChurch;
  let seeded: November;

  beforeEach(async () => {
    church = await startOver();
    seeded = await buildNovember(church);
  });

  /** The people the Schedule still has to tell, as the Schedules list counts them. */
  async function toTell() {
    const { schedules } = await church.ask({
      method: 'GET',
      path: '/prepare/schedules',
    });
    const { affectedVolunteerCount } = schedules.find(
      (schedule: { cycle: { id: string } }) =>
        schedule.cycle.id === church.cycleId,
    );
    return affectedVolunteerCount;
  }

  const inCycle = (path: string, payload: object) =>
    church.ask({
      method: 'POST',
      path: `/admin/cycles/${church.cycleId}/events/${path}`,
      payload,
    });

  it.each([
    ['a move', '17:00'],
    ['a move that withdrew someone', '14:30'],
  ])('%s: one person to tell', async (_, time) => {
    expect(await toTell()).toBe(0);
    await switchTo(false);

    await inCycle(`${seeded.moved.eventId}/move`, {
      start: november(8, time),
    });

    await switchTo(true);
    expect(await toTell()).toBe(1);
  });

  // Known limit, accepted in the spec (section 7): the record drops the Shift
  // as if they had been told, so nobody hears of it, ever.
  it('a cancellation: nobody to tell, and nothing ever arrives', async () => {
    await server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });
    server.emailSender.sent.length = 0;
    await switchTo(false);

    await inCycle(`${seeded.cancelled.eventId}/cancel`, {
      confirmation: 'cancelar',
    });
    await server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });

    await switchTo(true);
    expect(await toTell()).toBe(0);
    setTestClock({ instant: after(HOUR_MS) });
    await server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });
    expect(server.emailSender.sent).toEqual([]);
  });

  // Known limit, accepted in the spec (section 7): the publish recorded them as
  // told, and what it queued is dropped, so the record says told and they aren't.
  it('a publish just before, not delivered yet: nobody to tell, and nothing ever arrives', async () => {
    await switchTo(false);
    await server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });

    await switchTo(true);
    setTestClock({ instant: after(HOUR_MS) });
    await server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });

    expect(await toTell()).toBe(0);
    expect(server.emailSender.sent).toEqual([]);
    const { assignments } = await church.ask({
      as: church.key('vera'),
      method: 'GET',
      path: '/volunteer/schedule',
    });
    expect(assignments.length).toBeGreaterThan(0);
  });
});
