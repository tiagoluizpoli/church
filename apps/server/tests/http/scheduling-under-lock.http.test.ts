import {
  account,
  actuallyServes,
  assignment,
  assignmentAudit,
  availabilityAsk,
  availabilityCheck,
  churchModule,
  cycle,
  event,
  eventTimeBlock,
  ministryMembership,
  ministryParticipation,
  outboxMessage,
  scheduleLastTold,
  shift,
  shiftRequirement,
  swapRequest,
  unavailableShift,
  usualSetup,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  parseCalendarDay,
  parseTimeOfDay,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { hashPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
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
import {
  buildMinistryInvitation,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlocks,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  after,
  buildModuleChurches,
  CHURCH,
  DAY_MS,
  dateAfter,
  HOUR_MS,
  MINUTE_MS,
  moduleCalls,
  NOW,
  OTHER_CHURCH,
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
 * Volunteer Scheduling under the Billing Lock (spec #1552 section 10): on and
 * read-only. Reads and Core's work answer as with it unlocked, Scheduling's
 * integrity work goes on, `openCycle` and its changes are refused, and its
 * Notifications that ask for something new are dropped. The Lock is written
 * directly, as the job applies it.
 */

const OUTBOX_BATCH = 50;
const LOCKED = { error: 'MODULE_LOCKED', message: m.error_module_locked() };

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

afterEach(() => {
  resetClock();
});

const startOver = async () => {
  setTestClock({ instant: NOW });
  server.emailSender.sent.length = 0;
  await truncateAll();
  await buildModuleChurches();
  return buildSchedulingChurch({ server: () => server });
};

const lockedSince = (churchId: string, since: Date | null) =>
  db
    .update(churchModule)
    .set({ lockedSince: since })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    );
/** Locked as the job applies a Lock: on, read-only since now. */
const lock = (churchId = CHURCH) => lockedSince(churchId, dateAfter(0));
const unlock = (churchId = CHURCH) => lockedSince(churchId, null);

const drain = () =>
  server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });
const sentKinds = () =>
  server.emailSender.sent.map(({ kind }) => kind).toSorted();

/** One staffed Event, asked and published, with an Assignment of Vera's. */
async function buildPublished(church: SchedulingChurch) {
  const staffed = await church.staffedEvent({
    title: 'Culto',
    day: 8,
    bounds: ['09:00', '11:00'],
    blocks: [
      { label: 'Primeiro', bounds: ['09:00', '10:00'], person: 'vera' },
      { label: 'Segundo', bounds: ['10:00', '11:00'] },
    ],
  });
  await church.askAvailability(staffed.shiftIds.slice(1));
  await church.publish();
  const veraAssignmentId = idOf(church, 'vera in Culto Primeiro');
  return { ...staffed, veraAssignmentId };
}

function idOf({ labels }: SchedulingChurch, label: string): string {
  const [id] = [...labels].find(([, named]) => named === label) ?? [];
  if (!id) throw new Error(`No id named ${label}.`);
  return id;
}

/** A Draft Cycle of December with the Sunday template's Events. */
async function buildDraft(church: SchedulingChurch) {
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
  return draft.id;
}

const stateOf = async (cycleId: string) => {
  const [row] = await db
    .select({ state: cycle.state })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  return row?.state;
};

/** Scheduling's tables, and what it keeps in Core's calendar. */
const SCHEDULING_TABLES: Record<string, PgTable> = {
  actuallyServes,
  assignment,
  assignmentAudit,
  availabilityAsk,
  availabilityCheck,
  cycle,
  event,
  eventTimeBlock,
  ministryMembership,
  ministryParticipation,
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
  'joinedAt',
]);

/** Every value as text, each id by what it names, so two runs compare. */
function told(labels: Map<string, string>, value: unknown): string {
  return JSON.stringify(value, (key, field) =>
    DATABASE_TIMES.has(key) ? undefined : field,
  ).replace(UUID, (id) => labels.get(id) ?? '<new>');
}

async function schedulingRows(labels: Map<string, string>) {
  const rows: Record<string, string[]> = {};
  for (const [name, table] of Object.entries(SCHEDULING_TABLES)) {
    rows[name] = (await db.select().from(table))
      .map((row) => told(labels, row))
      .toSorted();
  }
  return rows;
}

describe('reads under the Lock (spec #1552 section 10)', () => {
  let church: SchedulingChurch;
  let published: Awaited<ReturnType<typeof buildPublished>>;

  beforeEach(async () => {
    church = await startOver();
    published = await buildPublished(church);
  });

  /** An Event of the open Cycle that no Ministry participates in yet. */
  async function buildEventWithoutParticipation(day: number) {
    const { id: eventId } = await buildEvent({
      db,
      churchId: church.churchId,
      cycleId: church.cycleId,
      title: `Sem escala ${day}`,
      start: november(day, '19:00'),
      end: november(day, '20:00'),
      status: 'scheduled',
    });
    await buildEventTimeBlocks({
      db,
      churchId: church.churchId,
      blocks: [
        {
          eventId,
          label: 'Noite',
          start: november(day, '19:00'),
          end: november(day, '20:00'),
        },
      ],
    });
    return eventId;
  }

  const participationsOf = (eventId: string) =>
    db
      .select({ ministryId: ministryParticipation.ministryId })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, eventId));

  it.each([
    ['Prepare participation', 'prepare/cycles/{cycle}/participation'],
    ['the builder data', 'assign/cycles/{cycle}/builder'],
  ])('%s: 200, and still writes the missing participation', async (_, path) => {
    const eventId = await buildEventWithoutParticipation(15);
    await lock();

    const response = await server.call({
      as: church.as,
      church: church.churchId,
      method: 'GET',
      path: `/${path.replace('{cycle}', church.cycleId)}?ministryId=${church.ministryId}`,
    });

    expect(response.statusCode).toBe(200);
    expect(await participationsOf(eventId)).toEqual([
      { ministryId: church.ministryId },
    ]);
  });

  it('answers the builder, the export, the own schedule, the Assignment and Início as unlocked', async () => {
    const { ministryId, cycleId } = church;
    const exportPath = `/export/ministries/${ministryId}/cycles/${cycleId}`;
    const reads = [
      {
        as: church.as,
        path: `/assign/cycles/${cycleId}/builder?ministryId=${ministryId}`,
      },
      { as: church.as, path: `${exportPath}/data` },
      { as: church.as, path: `${exportPath}/preview?format=png` },
      { as: church.key('vera'), path: '/volunteer/schedule' },
      {
        as: church.key('vera'),
        path: `/volunteer/assignments/${published.veraAssignmentId}`,
      },
      { as: church.key('vera'), path: '/volunteer/dashboard' },
    ];
    const readAll = async () => {
      const answers: Record<string, { statusCode: number; body: unknown }> = {};
      for (const { as, path } of reads) {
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
      return answers;
    };
    const unlocked = await readAll();
    expect(
      new Set(Object.values(unlocked).map(({ statusCode }) => statusCode)),
    ).toEqual(new Set([200]));
    const schedule = unlocked['/volunteer/schedule']?.body as {
      assignments: unknown[];
    };
    expect(schedule.assignments.length).toBeGreaterThan(0);

    await lock();

    expect(await readAll()).toEqual(unlocked);
  });

  it('answers the export file with its PDF', async () => {
    await lock();

    const response = await server.call({
      as: church.as,
      church: church.churchId,
      method: 'GET',
      path: `/export/ministries/${church.ministryId}/cycles/${church.cycleId}/file?format=pdf`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('changes under the Lock (spec #1552 section 10)', () => {
  let church: SchedulingChurch;
  let published: Awaited<ReturnType<typeof buildPublished>>;

  beforeEach(async () => {
    church = await startOver();
    published = await buildPublished(church);
  });

  const call = (
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    payload?: object,
  ) =>
    server.call({
      as: church.as,
      church: church.churchId,
      method,
      path,
      ...(payload && { payload }),
    });

  it.each([
    ['ask', 'POST', 'ask-availability', { answerBy: '2026-11-05' }],
    ['deadline', 'PUT', 'availability-deadline', { answerBy: null }],
    ['remind', 'POST', 'remind-availability', {}],
  ] as const)('refuses %s availability: 403 MODULE_LOCKED, nothing changed', async (_, method, path, body) => {
    const asks = await db.select().from(availabilityAsk);
    await lock();

    const response = await call(
      method,
      `/prepare/cycles/${church.cycleId}/${path}`,
      { ministryId: church.ministryId, ...body },
    );

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(LOCKED);
    expect(await db.select().from(availabilityAsk)).toEqual(asks);
  });

  it('refuses withdrawing your own swap request: 403 MODULE_LOCKED, still open', async () => {
    await church.ask({
      as: church.key('vera'),
      method: 'POST',
      path: `/volunteer/assignments/${published.veraAssignmentId}/swap-requests`,
      payload: { note: 'Vou viajar nesse dia.' },
    });
    await lock();

    const response = await server.call({
      as: church.key('vera'),
      church: church.churchId,
      method: 'DELETE',
      path: `/volunteer/assignments/${published.veraAssignmentId}/swap-requests/current`,
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(LOCKED);
    expect(
      (await db.select({ status: swapRequest.status }).from(swapRequest)).map(
        ({ status }) => status,
      ),
    ).toEqual(['open']);
  });

  it('refuses openCycle in Scheduling’s guardOpen: 403 MODULE_LOCKED, the Cycle stays Draft', async () => {
    const draftId = await buildDraft(church);
    const rows = await schedulingRows(church.labels);
    await lock();

    const response = await call('POST', `/admin/cycles/${draftId}/open`);

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(LOCKED);
    expect(await stateOf(draftId)).toBe('draft');
    expect(await schedulingRows(church.labels)).toEqual(rows);
  });

  it('opens the same Cycle with Scheduling off (#1549, story 35)', async () => {
    const draftId = await buildDraft(church);
    expect((await turn({ isOn: false })).statusCode).toBe(200);

    const response = await call('POST', `/admin/cycles/${draftId}/open`);

    expect(response.statusCode).toBe(204);
    expect(await stateOf(draftId)).toBe('open');
  });

  it('creates, renames, redates and deletes a Draft Cycle; deleting the open one is refused as unlocked', async () => {
    const draftId = await buildDraft(church);
    const deleteOpen = async () => {
      const response = await call('DELETE', `/admin/cycles/${church.cycleId}`);
      return { statusCode: response.statusCode, body: response.json() };
    };
    const unlocked = await deleteOpen();
    expect(unlocked.statusCode).toBeGreaterThanOrEqual(400);
    await lock();

    const created = await call('POST', '/admin/cycles', {
      name: 'Janeiro',
      startDate: '2027-01-01',
      endDate: '2027-01-31',
    });
    expect(created.statusCode).toBe(201);
    const renamed = await server.call({
      as: church.as,
      church: church.churchId,
      method: 'PATCH',
      path: `/admin/cycles/${draftId}`,
      payload: {
        name: 'Dezembro novo',
        startDate: '2026-12-01',
        endDate: '2026-12-20',
      },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({
      name: 'Dezembro novo',
      endDate: '2026-12-20',
    });
    expect((await call('DELETE', `/admin/cycles/${draftId}`)).statusCode).toBe(
      204,
    );
    expect(await stateOf(draftId)).toBeUndefined();
    expect(await deleteOpen()).toEqual(unlocked);
    expect(await stateOf(church.cycleId)).toBe('open');
  });
});

/**
 * The calendar and membership changes of section 10, through the API, after
 * everyone was told. Each answer is returned, so two runs compare.
 */
async function changeCalendarAndPeople(church: SchedulingChurch) {
  const { ask, cycleId, ministryId, people } = church;
  const one = (person?: 'vera' | 'caio') => (bounds: [string, string]) => [
    { label: 'Turno', bounds, person },
  ];
  const at = ['10:00', '11:00'] as const;
  const later = ['14:00', '15:00'] as const;
  const moved = await church.staffedEvent({
    title: 'Movido',
    day: 8,
    bounds: at,
    blocks: one('vera')([...at]),
  });
  await church.staffedEvent({
    title: 'Ocupado',
    day: 8,
    bounds: later,
    blocks: one('vera')([...later]),
  });
  const edited = await church.staffedEvent({
    title: 'Editado',
    day: 10,
    bounds: at,
    blocks: one('caio')([...at]),
  });
  await church.staffedEvent({
    title: 'Ocupado de novo',
    day: 10,
    bounds: later,
    blocks: one('caio')([...later]),
  });
  const cancelled = await church.staffedEvent({
    title: 'Cancelado',
    day: 11,
    bounds: at,
    blocks: one('vera')([...at]),
  });
  const blockCancelled = await church.staffedEvent({
    title: 'Turno cancelado',
    day: 12,
    bounds: ['10:00', '12:00'],
    blocks: [
      { label: 'Primeiro', bounds: at, person: 'caio' },
      { label: 'Segundo', bounds: ['11:00', '12:00'], person: 'vera' },
    ],
  });
  const asked = await church.staffedEvent({
    title: 'Perguntado',
    day: 13,
    bounds: at,
    blocks: one()([...at]),
  });
  await church.askAvailability(asked.shiftIds);
  await church.publish();
  const { id: otherRoleId } = await buildRole({
    db,
    churchId: church.churchId,
    ministryId,
    name: 'Teclado',
  });
  church.labels.set(otherRoleId, 'other role');
  // An asked Schedule not published yet: a new member's check opens there.
  // The night setup gets its Role, so no Shift of December is flagged.
  await db
    .update(usualSetup)
    .set({
      headcounts: [
        {
          shiftIndex: 0,
          sectorId: idOf(church, 'sector'),
          roleId: church.roleId,
          peopleNeeded: 1,
        },
      ],
    })
    .where(sql`jsonb_array_length(${usualSetup.headcounts}) = 0`);
  const draftId = await buildDraft(church);
  await ask({ method: 'POST', path: `/admin/cycles/${draftId}/open` });
  await ask({
    method: 'POST',
    path: `/prepare/cycles/${draftId}/ask-availability`,
    payload: { ministryId, answerBy: '2026-11-20' },
  });
  await ask({
    as: church.key('vera'),
    method: 'POST',
    path: `/volunteer/assignments/${idOf(church, 'vera in Cancelado Turno')}/swap-requests`,
    payload: { note: 'Vou viajar nesse dia.' },
  });
  await drain();
  server.emailSender.sent.length = 0;
  return async () => {
    const admin = `/admin/cycles/${cycleId}/events`;
    const post = (path: string, payload: object = {}) =>
      ask({ method: 'POST', path, payload });
    const [editedBlockId] = edited.blockIds;
    const [cancelledBlockId] = blockCancelled.blockIds;
    const cancel = { confirmation: 'cancelar' };
    return {
      move: await post(`${admin}/${moved.eventId}/move`, {
        start: november(8, '14:30'),
      }),
      // Onto Caio's other Shift, and with a second block: new Shifts.
      edit: await post(`${admin}/${edited.eventId}/edit`, {
        start: november(10, '14:00'),
        end: november(10, '16:00'),
        eventTimeBlocks: [
          {
            id: editedBlockId,
            label: 'Turno',
            startTime: november(10, '14:00'),
            endTime: november(10, '15:00'),
          },
          {
            label: 'Depois',
            startTime: november(10, '15:00'),
            endTime: november(10, '16:00'),
          },
        ],
      }),
      cancel: await post(`${admin}/${cancelled.eventId}/cancel`, cancel),
      blockCancel: await post(
        `${admin}/${blockCancelled.eventId}/event-time-blocks/${cancelledBlockId}/cancel`,
        cancel,
      ),
      created: await post(admin, {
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
      }),
      added: await post(`/ministries/${ministryId}/members`, {
        memberId: `m-${church.key('nina')}`,
        ministryAccessLevel: 'volunteer',
        roleIds: [church.roleId],
      }),
      roles: await ask({
        method: 'PUT',
        path: `/people/m-${church.key('caio')}/ministry-memberships/${people.caio?.membershipId}/roles`,
        payload: { roleIds: [church.roleId, otherRoleId] },
      }),
      ended: await ask({
        method: 'DELETE',
        path: `/people/m-${church.key('bento')}/ministry-memberships/${people.bento?.membershipId}`,
        payload: {},
      }),
    };
  };
}

describe('the calendar and Ministry changes of Core, locked and unlocked', () => {
  async function runWith({ locked }: { locked: boolean }) {
    const church = await startOver();
    const changes = await changeCalendarAndPeople(church);
    if (locked) await lock();
    const answers = told(church.labels, await changes());
    const rows = await schedulingRows(church.labels);
    await drain();
    return { answers, rows, sent: sentKinds() };
  }

  let unlocked: Awaited<ReturnType<typeof runWith>>;
  let locked: Awaited<ReturnType<typeof runWith>>;

  beforeAll(async () => {
    unlocked = await runWith({ locked: false });
    locked = await runWith({ locked: true });
  });

  it('answer every change as unlocked, each one 2xx', () => {
    expect(locked.answers).toEqual(unlocked.answers);
  });

  it.each(
    Object.keys(SCHEDULING_TABLES),
  )('leave the same Scheduling rows: %s', (name) => {
    expect(unlocked.rows[name]?.length).toBeGreaterThan(0);
    expect(locked.rows[name]).toEqual(unlocked.rows[name]);
  });

  it('withdraw the clashing Assignments, add the Shifts, soft-cancel and close the swap request', () => {
    const rows = locked.rows;
    expect(
      rows.assignment?.filter((row) => row.includes('"cancelled"')).length,
    ).toBeGreaterThan(0);
    expect(rows.swapRequest?.some((row) => row.includes('"open"'))).toBe(false);
    expect(rows.shift?.some((row) => row.includes('<new>'))).toBe(true);
  });

  // A new member's check opens untold (ministry-membership-add), so nothing is dropped.
  it('deliver the cancellation and change notices (N9, N10) as unlocked', () => {
    expect(unlocked.sent).toContain('event.cancelled');
    expect(unlocked.sent).toContain('event.changed');
    expect(locked.sent).toEqual(unlocked.sent);
  });
});

describe('Notification delivery under the Lock (spec #1552 section 10)', () => {
  let church: SchedulingChurch;

  beforeEach(async () => {
    church = await startOver();
  });

  /** The Notifications of these kinds, as the outbox keeps them. */
  const outcomesOf = async (kinds: string[]) =>
    (
      await db
        .select({
          payload: outboxMessage.payload,
          status: outboxMessage.status,
          channelOutcomes: outboxMessage.channelOutcomes,
        })
        .from(outboxMessage)
    )
      .map(({ payload, ...row }) => ({
        kind: (payload as { kind: string }).kind,
        ...row,
      }))
      .filter(({ kind }) => kinds.includes(kind));

  it('delivers what was queued before the Lock about what stands, a swap request to the leader too; drops the asks, never sent after unlocking', async () => {
    const published = await buildPublished(church);
    // Pat leads Louvor: the ready-to-prepare notice and the swap request reach him.
    const { id: volunteerId } = await buildVolunteer({
      db,
      churchId: church.churchId,
      userId: 'pat',
    });
    await buildMinistryMembership({
      db,
      churchId: church.churchId,
      ministryId: church.ministryId,
      volunteerId,
      ministryAccessLevel: 'leader',
      roleIds: [church.roleId],
    });
    await church.ask({
      method: 'POST',
      path: `/prepare/cycles/${church.cycleId}/remind-availability`,
      payload: { ministryId: church.ministryId },
    });
    await church.ask({
      method: 'POST',
      path: `/admin/cycles/${await buildDraft(church)}/open`,
      payload: {},
    });
    await church.ask({
      as: church.key('vera'),
      method: 'POST',
      path: `/volunteer/assignments/${published.veraAssignmentId}/swap-requests`,
      payload: { note: 'Vou viajar nesse dia.' },
    });
    const dropped = [
      'availability_opened',
      'availability_reminder',
      'cycle_ready_to_prepare',
    ];
    expect((await outcomesOf(dropped)).map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(dropped),
    );
    await lock();

    await drain();

    expect([...new Set(sentKinds())]).toEqual([
      'schedule.published',
      'swap.request',
    ]);
    for (const { status, channelOutcomes } of await outcomesOf(dropped)) {
      expect(status).toBe('sent');
      expect(channelOutcomes).toEqual({ email: 'skipped', inbox: 'skipped' });
    }

    await unlock();
    server.emailSender.sent.length = 0;
    setTestClock({ instant: after(HOUR_MS) });
    await drain();

    expect(server.emailSender.sent).toEqual([]);
  });
});

describe('the added-to-a-Ministry notice under the Lock (spec #1552, story 26)', () => {
  let church: SchedulingChurch;

  // November asks for availability for one Shift needing Voz, not published yet.
  beforeEach(async () => {
    church = await startOver();
    const asked = await church.staffedEvent({
      title: 'Culto',
      day: 8,
      bounds: ['09:00', '10:00'],
      blocks: [{ label: 'Primeiro', bounds: ['09:00', '10:00'] }],
    });
    await church.askAvailability(asked.shiftIds);
    server.emailSender.delivered.length = 0;
  });

  /** Nina, in no Ministry yet, added to Louvor as Voz; her bell's data and her email, delivered. */
  const addNina = async () => {
    await church.ask({
      method: 'POST',
      path: `/ministries/${church.ministryId}/members`,
      payload: {
        memberId: `m-${church.key('nina')}`,
        ministryAccessLevel: 'volunteer',
        roleIds: [church.roleId],
      },
    });
    // Past the add's undo window.
    setTestClock({ instant: after(5 * MINUTE_MS) });
    await drain();
    const res = await server.call({
      as: church.key('nina'),
      church: church.churchId,
      method: 'GET',
      path: '/notifications',
    });
    expect(res.statusCode).toBe(200);
    const bell = res
      .json()
      .items.find(({ kind }: { kind: string }) => kind === 'ministry_added');
    const email = server.emailSender.delivered.find(
      ({ payload }) => payload.kind === 'ministry.added',
    );
    return { bell, email: JSON.stringify(email?.request) };
  };

  const ANSWER = 'Responda sua disponibilidade para Novembro';

  it('asks for her availability unlocked', async () => {
    const { bell, email } = await addNina();

    expect(bell.data.openChecks).toEqual([
      expect.objectContaining({ cycleName: 'Novembro' }),
    ]);
    expect(email).toContain(ANSWER);
  });

  it('asks for none locked, in the bell and the email', async () => {
    await lock();

    const { bell, email } = await addNina();

    expect(bell).toBeDefined();
    expect(bell.data.openChecks ?? []).toEqual([]);
    expect(email).toContain('Você agora faz parte de Louvor');
    expect(email).not.toContain(ANSWER);
  });
});

describe('archiving a Role or Sector in a Configuração padrão under the Lock', () => {
  let church: SchedulingChurch;
  /** In a Configuração padrão only. */
  let setupRoleId: string;
  let setupSectorId: string;
  /** Only in an upcoming Shift's requirement. */
  let shiftSectorId: string;

  beforeEach(async () => {
    church = await startOver();
    const { churchId, ministryId } = church;
    const inMinistry = { db, churchId, ministryId };
    // The church's Role and Sector are in an upcoming Shift and the morning setup.
    const { shiftIds, eventId } = await church.staffedEvent({
      title: 'Culto',
      day: 8,
      bounds: ['09:00', '10:00'],
      blocks: [{ label: 'Turno', bounds: ['09:00', '10:00'], person: 'vera' }],
    });
    setupRoleId = (await buildRole({ ...inMinistry, name: 'Teclado' })).id;
    setupSectorId = (await buildSector({ ...inMinistry, name: 'Som' })).id;
    shiftSectorId = (await buildSector({ ...inMinistry, name: 'Portaria' })).id;
    const { blocks } = await buildEventTemplate({
      db,
      churchId,
      name: 'Oração',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [
        {
          label: 'Oração',
          startTime: parseTimeOfDay({ value: '19:30' }),
          endTime: parseTimeOfDay({ value: '21:30' }),
        },
      ],
    });
    await buildUsualSetup({
      ...inMinistry,
      serves: true,
      id: crypto.randomUUID(),
      sourceTemplateTimeBlockId: blocks[0]?.id ?? '',
      shiftSplit: { kind: 'equal', count: 1 },
      headcounts: [
        {
          shiftIndex: 0,
          sectorId: setupSectorId,
          roleId: setupRoleId,
          peopleNeeded: 1,
        },
      ],
    });
    const [participation] = await db
      .select({ id: ministryParticipation.id })
      .from(ministryParticipation)
      .where(eq(ministryParticipation.eventId, eventId));
    await buildShiftRequirement({
      db,
      churchId,
      participationId: participation?.id ?? '',
      shiftId: shiftIds[0] ?? '',
      roleId: church.roleId,
      sectorId: shiftSectorId,
      peopleNeeded: 1,
    });
  });

  const archive = async (path: string, confirmRemoval?: boolean) => {
    const response = await server.call({
      as: church.as,
      church: church.churchId,
      method: 'POST',
      path: `/ministries/${church.ministryId}/${path}/archive`,
      ...(confirmRemoval !== undefined && { payload: { confirmRemoval } }),
    });
    return { statusCode: response.statusCode, body: response.json() };
  };
  const setupRows = async () =>
    (await db.select().from(usualSetup)).map((row) => JSON.stringify(row));

  it.each([
    ['a Role in a Configuração padrão only', () => `roles/${setupRoleId}`],
    [
      'a Sector in a Configuração padrão only',
      () => `sectors/${setupSectorId}`,
    ],
    [
      'a Role in a Configuração padrão and an upcoming Shift',
      () => `roles/${church.roleId}`,
    ],
  ])('%s: 409 SCHEDULING_READ_ONLY with every blocker, nothing removed even when confirmed', async (_, path) => {
    const unlocked = await archive(path());
    expect(unlocked.statusCode).toBe(409);
    expect(unlocked.body.blockers.length).toBeGreaterThan(0);
    const setup = await setupRows();
    await lock();

    for (const confirmRemoval of [undefined, true]) {
      expect(await archive(path(), confirmRemoval)).toEqual({
        statusCode: 409,
        body: {
          error: 'SCHEDULING_READ_ONLY',
          message: m.error_scheduling_read_only(),
          blockers: unlocked.body.blockers,
        },
      });
    }
    expect(await setupRows()).toEqual(setup);
  });

  it('says the schedule is read-only, never to turn it on, never "unpaid"', () => {
    const sentence = m.error_scheduling_read_only();
    expect(sentence).toBe(
      'A escala está só para consulta agora: dá para ver, mas não mudar nada.',
    );
    expect(sentence).not.toMatch(/lig|pag|fatura|atras/i);
  });

  it('a Sector only in an upcoming Shift: refused as unlocked', async () => {
    const unlocked = await archive(`sectors/${shiftSectorId}`);
    expect(unlocked).toMatchObject({
      statusCode: 409,
      body: { error: 'SECTOR_IN_USE' },
    });
    await lock();

    expect(await archive(`sectors/${shiftSectorId}`)).toEqual(unlocked);
  });

  it('is never treated as off: while off, the same Role is removable', async () => {
    expect((await turn({ isOn: false })).statusCode).toBe(200);

    const off = await archive(`roles/${setupRoleId}`);

    expect(off).toMatchObject({
      statusCode: 409,
      body: { error: 'ROLE_IN_USE', blockers: [], removable: [{}] },
    });
  });
});

describe('confirmVolunteerTransfer under the Lock, both ways', () => {
  const PASSWORD = 'correct horse battery staple';

  /** Vera of the first Church moves to the second's Ministry. */
  async function runWith({ lockedIn }: { lockedIn: string | null }) {
    const first = await startOver();
    await buildPublished(first);
    const second = await buildSchedulingChurch({
      server: () => server,
      churchId: OTHER_CHURCH,
      as: 'bea',
      prefix: 'other-',
    });
    const labels = new Map([...first.labels, ...second.labels]);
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
    labels.set(invitation.id, 'invitation');
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: 'vera',
      providerId: 'credential',
      userId: 'vera',
      password: await hashPassword(PASSWORD),
    });
    if (lockedIn) await lock(lockedIn);

    const response = await server.call({
      as: 'vera',
      church: CHURCH,
      method: 'POST',
      path: `/redemption/transfer/${invitation.id}/confirm`,
      payload: {
        destinationChurchName: 'modules-b',
        password: PASSWORD,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    return {
      statusCode: response.statusCode,
      body: told(labels, response.json()),
      rows: await schedulingRows(labels),
    };
  }

  let unlocked: Awaited<ReturnType<typeof runWith>>;

  beforeAll(async () => {
    unlocked = await runWith({ lockedIn: null });
  });

  it('moves her unlocked', () => {
    expect(unlocked.statusCode).toBe(200);
    expect(JSON.parse(unlocked.body)).toMatchObject({ kind: 'transferred' });
  });

  it.each([
    ['the Church she leaves', CHURCH],
    ['the Church she goes to', OTHER_CHURCH],
  ])('moves the same Scheduling data with it locked in %s', async (_, churchId) => {
    expect(await runWith({ lockedIn: churchId })).toEqual(unlocked);
  });
});
