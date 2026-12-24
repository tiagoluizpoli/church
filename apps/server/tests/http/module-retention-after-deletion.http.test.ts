import {
  event,
  eventTimeBlock,
  notification,
  organization,
  shiftRequirement,
} from '@church/db';
import { env } from '@church/env/server';
import {
  type Instant,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { and, eq, inArray, sql } from 'drizzle-orm';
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
import { schedulingNotificationKindCategories } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildMinistryInvitation } from '@/seeds/builders/ministry';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  ACCOUNT_PASSWORD,
  type AccountDeletionApp,
  seedAccount,
  signIn,
  startAccountDeletionApp,
} from '@/tests/test-support/account-deletion-app';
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
  type UserHeaderCall,
} from '@/tests/test-support/user-header-app';

/**
 * #1820's tests 5 (deleting once is enough, decision 6) and 6 (turning on the
 * day after). Both start from the filled Church of part B deleted at T, Thu
 * 02/03/2028, and go through the API as its people would.
 */

const FILLED = '9b111111-1111-4111-8111-111111111111';
const SCHEDULING_KINDS = Object.keys(schedulingNotificationKindCategories);
const DESTINATION = '9b222222-2222-4222-8222-222222222222';

/** The tables that hold a person (decision 6). */
const PERSON_TABLES = [
  'assignment',
  'availability_check',
  'unavailable_shift',
  'schedule_last_told',
  'swap_request',
  'assignment_audit',
  'assignment_proposal_application',
] as const;

let server: UserHeaderApp;
let accounts: AccountDeletionApp;
let job: RetainOffModuleDataJob;
let filled: FilledChurch;
let destination: FilledChurch;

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
  destination = await plantFilledChurch({
    churchId: DESTINATION,
    slug: 'ret-dst',
    isOff: false,
  });
  filled = await plantFilledChurch({
    churchId: FILLED,
    holdsSharedProfile: true,
    slug: 'ret-src',
    isOff: true,
    transferTo: destination,
  });
  job = buildRetentionJob({ logged: [] });
  server.emailSender.sent.length = 0;
  setTestClock({ instant: DELETION_AT });
  await job.run();
});

afterEach(() => {
  resetClock();
});

const at = (value: string) => parseInstant({ value });

/** A call in the filled Church, as one of its people (the Owner unless said). */
async function ask(
  input: Omit<UserHeaderCall, 'as' | 'church'> & { as?: string },
) {
  const response = await server.call({
    ...input,
    as: input.as ?? filled.user('own'),
    church: FILLED,
  });
  expect(
    response.statusCode,
    `${input.method} ${input.path}: ${response.body}`,
  ).toBeLessThan(300);
  return response;
}

const post = (path: string, payload: object = {}, as?: string) =>
  ask({ method: 'POST', path, payload, as });

async function countOf(table: string, churchId = FILLED) {
  const { rows } = await db.execute<{ count: number }>(sql`
    select count(*)::int as count from ${sql.identifier(table)}
    where church_id = ${churchId}`);
  return rows[0]?.count ?? 0;
}

async function idOfEvent(title: string) {
  const [found] = await db
    .select({ id: event.id })
    .from(event)
    .where(and(eq(event.churchId, FILLED), eq(event.title, title)));
  return found?.id ?? '';
}

async function blocksOf(eventId: string) {
  return await db
    .select({ id: eventTimeBlock.id })
    .from(eventTimeBlock)
    .where(eq(eventTimeBlock.eventId, eventId));
}

/** A one-hour Event with one block, as the admin screen sends it. */
const oneHour = (title: string, start: Instant, end: Instant) => ({
  title,
  start,
  end,
  eventTimeBlocks: [{ label: 'Turno', startTime: start, endTime: end }],
});

/** A C1 member with a password, in Ministry M1, invited to the destination. */
async function buildMover() {
  const mover = {
    id: 'ret-src-mover',
    name: 'Mauro Mudança',
    email: 'mover@retention.test',
  };
  await seedAccount(mover);
  await buildChurchMembership({
    db,
    churchId: FILLED,
    userId: mover.id,
    accessLevel: 'member',
  });
  const volunteer = await buildVolunteer({
    db,
    churchId: FILLED,
    userId: mover.id,
  });
  await buildMinistryMembership({
    db,
    churchId: FILLED,
    ministryId: filled.id('M1'),
    volunteerId: volunteer.id,
    ministryAccessLevel: 'volunteer',
    roleIds: [filled.id('R1')],
  });
  // A transfer moves a member of both Churches, as V3's did (part B's VT1).
  await buildChurchMembership({
    db,
    churchId: DESTINATION,
    userId: mover.id,
    accessLevel: 'member',
  });
  const invitation = await buildMinistryInvitation({
    db,
    churchId: DESTINATION,
    ministryId: destination.id('M1'),
    inviteeUserId: mover.id,
    inviterId: destination.user('own'),
    expiresAt: new Date('2028-03-10T12:00:00Z'),
  });
  return { ...mover, invitationId: invitation.id };
}

/** The outbox drained: the Church's Scheduling bells and the emails sent, both sorted: no order is promised. */
async function drained() {
  await server.root.outboxDrainer.drainOnce({ limit: 100 });
  const bells = await db
    .select({ kind: notification.kind })
    .from(notification)
    .where(
      and(
        eq(notification.churchId, FILLED),
        inArray(notification.kind, SCHEDULING_KINDS),
      ),
    );
  return {
    bells: bells.map(({ kind }) => kind).sort(),
    emails: server.emailSender.sent.map(({ kind }) => kind).sort(),
  };
}

describe('test 5: deleting once is enough (decision 6)', () => {
  it('every change of #1549 §7, still off, writes no row that holds a person, and nothing is blocked', async () => {
    setTestClock({ instant: at('2028-03-02T15:00:00Z') });
    const k1 = `/admin/cycles/${filled.id('K1')}`;
    const mover = await buildMover();

    // Open a Draft Cycle.
    await post(`/admin/cycles/${filled.id('K3')}/open`);
    // Add an Event to an Open Cycle and to a Draft.
    await post(
      `${k1}/events`,
      oneHour(
        'Vigília',
        at('2028-03-20T22:00:00Z'),
        at('2028-03-20T23:00:00Z'),
      ),
    );
    await post(
      `${k1}/events`,
      oneHour(
        'Culto extra',
        at('2028-03-21T22:00:00Z'),
        at('2028-03-21T23:00:00Z'),
      ),
    );
    const draft = await post('/admin/cycles', {
      name: 'Maio',
      startDate: '2028-05-01',
      endDate: '2028-05-31',
    });
    const draftId = (draft.json() as { id: string }).id;
    await post(
      `/admin/cycles/${draftId}/events`,
      oneHour('Retiro', at('2028-05-06T12:00:00Z'), at('2028-05-06T13:00:00Z')),
    );
    // Add a block to an Open Cycle's Event.
    const e4 = filled.id('E4');
    // A scheduled Event of an Open Cycle changes its blocks through an edit.
    await post(`${k1}/events/${e4}/edit`, {
      start: at('2028-03-05T12:00:00Z'),
      end: at('2028-03-05T14:00:00Z'),
      eventTimeBlocks: [
        {
          id: filled.id('B4'),
          label: 'Culto',
          startTime: at('2028-03-05T12:00:00Z'),
          endTime: at('2028-03-05T14:00:00Z'),
        },
        {
          label: 'Fim',
          startTime: at('2028-03-05T13:30:00Z'),
          endTime: at('2028-03-05T14:00:00Z'),
        },
      ],
    });
    // Move, edit, cancel and hide an Event.
    await post(`${k1}/events/${e4}/move`, {
      start: at('2028-03-12T12:00:00Z'),
    });
    const vigil = await idOfEvent('Vigília');
    const [vigilBlock] = await blocksOf(vigil);
    await post(`${k1}/events/${vigil}/edit`, {
      start: at('2028-03-20T21:00:00Z'),
      end: at('2028-03-20T23:00:00Z'),
      eventTimeBlocks: [
        {
          id: vigilBlock?.id,
          label: 'Turno',
          startTime: at('2028-03-20T21:00:00Z'),
          endTime: at('2028-03-20T23:00:00Z'),
        },
      ],
    });
    const extra = await idOfEvent('Culto extra');
    await post(`${k1}/events/${extra}/cancel`, {
      confirmation: 'cancelar',
    });
    // Only a cancelled Event can be hidden.
    await ask({
      method: 'PUT',
      path: `${k1}/events/${extra}/hidden`,
      payload: { hidden: true },
    });
    // A member joins, changes Role and level, leaves.
    const m1 = filled.id('M1');
    const joined = await post(`/ministries/${m1}/members`, {
      memberId: filled.id('CM-fin'),
      ministryAccessLevel: 'volunteer',
      roleIds: [filled.id('R1')],
    });
    const { membershipId } = joined.json() as { membershipId: string };
    const finMembership = `/people/${filled.id('CM-fin')}/ministry-memberships/${membershipId}`;
    // Level first: a volunteer must keep a Role, a leader need not.
    await ask({
      method: 'PATCH',
      path: `${finMembership}/access`,
      payload: { accessLevel: 'leader' },
    });
    await ask({
      method: 'PUT',
      path: `${finMembership}/roles`,
      payload: { roleIds: [] },
    });
    await ask({ method: 'DELETE', path: finMembership, payload: {} });
    // Undo a direct add.
    const added = await post(`/ministries/${m1}/members`, {
      memberId: filled.id('CM-ldr'),
      ministryAccessLevel: 'volunteer',
      roleIds: [filled.id('R1')],
    });
    const window = added.json() as {
      membershipId: string;
      undoWindow: { undoKey: string };
    };
    await post(`/ministries/${m1}/members/${window.membershipId}/undo`, {
      undoKey: window.undoWindow.undoKey,
    });
    // A Volunteer Transfer out.
    const [{ name: destinationName } = { name: '' }] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, DESTINATION));
    const cookie = await signIn({ app: accounts.app, email: mover.email });
    const transferred = await accounts.app.inject({
      method: 'POST',
      url: `/api/v1/redemption/transfer/${mover.invitationId}/confirm`,
      headers: { cookie, origin: env.CORS_ORIGIN },
      payload: {
        destinationChurchName: destinationName,
        password: ACCOUNT_PASSWORD,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    expect(transferred.json()).toMatchObject({ kind: 'transferred' });
    // Create a Ministry.
    await post('/ministries', { name: 'Louvor' });

    for (const table of PERSON_TABLES) {
      expect(await countOf(table), table).toBe(0);
    }
    expect(await countOf('shift_requirement')).toBe(0);
    expect(await countOf('usual_setup')).toBe(0);

    // Nothing left blocks archiving, removing a member or opening a Draft.
    await post(`/ministries/${m1}/roles/${filled.id('R1')}/archive`);
    await post(`/ministries/${m1}/sectors/${filled.id('X1')}/archive`);
    await ask({
      method: 'DELETE',
      path: `/people/${filled.id('CM-v2')}/ministry-memberships/${filled.id('MM2')}`,
      payload: {},
    });
    await post(`/admin/cycles/${draftId}/open`);
    for (const table of PERSON_TABLES) {
      expect(await countOf(table), table).toBe(0);
    }
    // Delivered while off: no Scheduling bell or email, only Core's Ministry emails.
    expect(await drained()).toEqual({
      bells: [],
      emails: [
        'ministry.leader-level-changed',
        'ministry.removed',
        'ministry.removed',
      ],
    });
    // Left out on purpose: a block added to a Draft Event, by the API's block
    // creation or an edit adding one, writes a Shift with no participation
    // check; it is item "block added to a Draft Event" of bug bucket #1655.
  });
});

/** Every row of the Church's inbox and outbox, as text. */
async function messagesOf(churchId: string) {
  const { rows } = await db.execute<{ row: string }>(sql`
    select to_jsonb(t)::text as row from notification t where church_id = ${churchId}
    union all
    select to_jsonb(t)::text from outbox_message t where church_id = ${churchId}`);
  return rows.map(({ row }) => row).join('\n');
}

/** Part B's rows the deletion removed that a volunteer's screen could show. */
const DELETED_FOR_VOLUNTEERS = [
  'A1',
  'A2',
  'A3',
  'A4',
  'A5',
  'A6',
  'SW1',
  'SW2',
  'N1',
  'N2',
  'N3',
] as const;

describe('test 6: turning on the day after', () => {
  it('turns on an empty Module that works end to end', async () => {
    setTestClock({ instant: at('2028-03-03T12:00:00Z') });
    const k1 = filled.id('K1');
    const m1 = filled.id('M1');
    const leader = filled.user('ldr');
    const volunteer = filled.user('v1');

    const turned = await moduleCalls(() => server).turn({
      as: filled.user('own'),
      church: FILLED,
      isOn: true,
    });
    expect(turned.statusCode, turned.body).toBe(200);
    // The Trial of its first turn-on, never a new one; charged from today.
    const billing = {
      trial: { startedAt: '2027-01-04T03:00:00.000Z', lastDay: '2027-02-02' },
      chargeableFrom: '2028-03-03',
    };
    expect(turned.json().modules).toEqual([
      expect.objectContaining({ module: 'scheduling', isOn: true, ...billing }),
    ]);

    // Módulos, Escalas, Prepare, the builder, Minha escala, Início and the inbox.
    const modules = await ask({
      method: 'GET',
      path: '/church-settings/modules',
    });
    expect(modules.json().modules).toEqual([
      expect.objectContaining({ module: 'scheduling', ...billing }),
    ]);
    await ask({ method: 'GET', path: '/prepare/schedules', as: leader });
    const prepare = await ask({
      method: 'GET',
      path: `/prepare/cycles/${k1}/participation?ministryId=${m1}`,
      as: leader,
    });
    await ask({
      method: 'GET',
      path: `/assign/cycles/${k1}/builder?ministryId=${m1}`,
      as: leader,
    });
    const screens = {
      schedule: await ask({
        method: 'GET',
        path: '/volunteer/schedule',
        as: volunteer,
      }),
      home: await ask({
        method: 'GET',
        path: '/volunteer/dashboard',
        as: volunteer,
      }),
      inbox: await ask({
        method: 'GET',
        path: '/notifications',
        as: volunteer,
      }),
    };

    // E4's kept Shift has no requirement: it reads "needs headcount".
    const view = prepare.json() as {
      totals: { needsAttention: number };
      events: {
        event: { id: string };
        eventTimeBlocks: { id: string; shifts: { flagged: boolean }[] }[];
      }[];
    };
    const e4 = view.events.find(({ event: { id } }) => id === filled.id('E4'));
    expect(e4?.eventTimeBlocks[0]?.shifts).toEqual([
      expect.objectContaining({ flagged: true }),
    ]);
    expect(view.totals.needsAttention).toBeGreaterThan(0);

    // No volunteer sees a deleted Assignment, swap request or Notification.
    for (const screen of Object.values(screens)) {
      for (const code of DELETED_FOR_VOLUNTEERS) {
        expect(screen.body).not.toContain(filled.id(code));
      }
    }
    const home = screens.home.json() as {
      servingHistory: { served: number; shifts: unknown[] }[];
    };
    expect(
      home.servingHistory.filter(
        ({ served, shifts }) => served > 0 || shifts.length > 0,
      ),
    ).toEqual([]);

    // A leader sets the headcount, asks, a volunteer answers, the leader assigns and publishes.
    const setHeadcount = (participation: string, block: string) =>
      ask({
        method: 'PUT',
        path: `/prepare/participations/${filled.id(participation)}/event-time-blocks/${filled.id(block)}/preparation`,
        payload: {
          serves: true,
          shiftSplit: { kind: 'equal', count: 1 },
          headcounts: [
            {
              shiftIndex: 0,
              sectorId: filled.id('X1'),
              roleId: filled.id('R1'),
              peopleNeeded: 1,
            },
          ],
        },
        as: leader,
      });
    await setHeadcount('P4', 'B4');
    // Decision 5: asking is refused while another kept Shift of M1 in K1 has
    // no headcount; here E3's, the one running at the deletion.
    const refused = await server.call({
      as: leader,
      church: FILLED,
      method: 'POST',
      path: `/prepare/cycles/${k1}/ask-availability`,
      payload: { ministryId: m1, answerBy: '2028-03-04' },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({
      error: 'ASK_BLOCKED_FLAGGED_SHIFTS',
      flaggedBlocks: [{ eventTimeBlockId: filled.id('B3') }],
    });
    await setHeadcount('P3', 'B3');
    await post(
      `/prepare/cycles/${k1}/ask-availability`,
      { ministryId: m1, answerBy: '2028-03-04' },
      leader,
    );
    const { rows: checks } = await db.execute<{ id: string }>(sql`
      select c.id from availability_check c
      join ministry_membership m on m.id = c.ministry_membership_id
      where c.church_id = ${FILLED} and m.volunteer_id = ${filled.id('V1')}`);
    expect(checks).toHaveLength(1);
    await ask({
      method: 'PUT',
      path: `/volunteer/availability-checks/${checks[0]?.id}/answer`,
      payload: { shiftIds: [] },
      as: volunteer,
    });
    const [requirement] = await db
      .select({ id: shiftRequirement.id })
      .from(shiftRequirement)
      .where(eq(shiftRequirement.shiftId, filled.id('S4')));
    await post(
      `/assign/shifts/${filled.id('S4')}/assignments`,
      { volunteerId: filled.id('V1'), shiftRequirementId: requirement?.id },
      leader,
    );
    await post(
      `/assign/cycles/${k1}/publish?ministryId=${m1}`,
      { confirmBelowFull: true },
      leader,
    );
    // With no last-told row left, the volunteer is told it was published.
    const told = await messagesOf(FILLED);
    expect(told).toContain('schedule_published');
    expect(told).not.toContain('schedule_updated');
    // On again, the ask and the publish reach the volunteers' bells and email.
    expect(await drained()).toEqual({
      bells: [
        'availability_opened',
        'availability_opened',
        'schedule_published',
      ],
      emails: [
        'availability.opened',
        'availability.opened',
        'schedule.published',
      ],
    });

    // A Draft opens with no Ministry pre-filled: Usual Setup is gone.
    const k3 = filled.id('K3');
    const summary = await ask({
      method: 'GET',
      path: `/admin/cycles/${k3}/open-summary`,
    });
    expect(summary.json()).toMatchObject({ prefilledMinistryCount: 0 });
    await post(`/admin/cycles/${k3}/open`);
  });
});
