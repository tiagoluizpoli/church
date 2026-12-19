import {
  assignment,
  assignmentAudit,
  event,
  eventTimeBlock,
  eventTimeBlockMove,
  outboxMessage,
  scheduleLastTold,
  sector,
  shift,
  swapRequest,
  unavailableShift,
} from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { DbPlanningEventManager } from '@/modules/core/application/db-planning-event-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type {
  EventCancellationAnswer,
  EventCancellationImpact,
  EventCancellationInput,
  EventCancelledInput,
  EventEditAnswer,
  EventEditedInput,
  EventEditInput,
  EventMoveAnswer,
  EventMovedInput,
  EventMoveInput,
  ICalendarChange,
} from '@/modules/core/domain/contracts/application/calendar-change';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/modules/core/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/modules/core/infrastructure/repositories/drizzle-template-precedence.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { StaffedEventTimeBlockDropError } from '@/modules/scheduling/domain/errors/staffed-event-time-block-drop';
import type { MoveClash } from '@/modules/scheduling/domain/services/scheduling/event-move-staffing.types';
import { buildUser } from '@/seeds/builders/identity';
import { buildRole } from '@/seeds/builders/ministry';
import { buildEventTemplate } from '@/seeds/builders/planning';
import {
  buildAssignedShift,
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildAvailabilityCheck,
  buildUnavailableShift,
} from '@/seeds/builders/unavailable-shift';
import { buildVolunteer } from '@/seeds/builders/volunteer';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';

const db = schedulingTestDb;

function fakeAnswer({ module = 'scheduling' } = {}) {
  return {
    module,
    guardOpen: vi
      .fn<ICalendarChange['guardOpen']>()
      .mockResolvedValue(undefined),
    previewOpen: vi.fn<ICalendarChange['previewOpen']>().mockResolvedValue([]),
    applyOpen: vi
      .fn<ICalendarChange['applyOpen']>()
      .mockResolvedValue(undefined),
    applyEventAdded: vi
      .fn<ICalendarChange['applyEventAdded']>()
      .mockResolvedValue(undefined),
    applyEventTimeBlockAdded: vi
      .fn<ICalendarChange['applyEventTimeBlockAdded']>()
      .mockResolvedValue(undefined),
    lockEventChange: vi
      .fn<ICalendarChange['lockEventChange']>()
      .mockResolvedValue(undefined),
    answerEventMove: vi
      .fn<ICalendarChange['answerEventMove']>()
      .mockImplementation(async () => moveAnswer()),
    answerEventEdit: vi
      .fn<ICalendarChange['answerEventEdit']>()
      .mockImplementation(async () => editAnswer()),
    answerEventCancellation: vi
      .fn<ICalendarChange['answerEventCancellation']>()
      .mockImplementation(async () => cancellationAnswer()),
  } satisfies ICalendarChange;
}

const NO_IMPACT: EventCancellationImpact = {
  volunteerCount: 0,
  ministryCount: 0,
  ministries: [],
  openSwapRequestCount: 0,
};

function cancellationAnswer(impact = NO_IMPACT, hasPeopleAssigned = false) {
  return {
    impact,
    hasPeopleAssigned,
    cancel: vi
      .fn<EventCancellationAnswer['cancel']>()
      .mockResolvedValue({ openSwapRequestCount: 0 }),
  } satisfies EventCancellationAnswer;
}

function moveAnswer(clashes: MoveClash[] = []) {
  return {
    clashes,
    withdraw: vi.fn<EventMoveAnswer['withdraw']>().mockResolvedValue(undefined),
    applyMove: vi
      .fn<EventMoveAnswer['applyMove']>()
      .mockResolvedValue(undefined),
  } satisfies EventMoveAnswer;
}

function editAnswer(clashes: MoveClash[] = []) {
  return {
    clashes,
    withdraw: vi.fn<EventEditAnswer['withdraw']>().mockResolvedValue(undefined),
    applyEdit: vi
      .fn<EventEditAnswer['applyEdit']>()
      .mockResolvedValue(undefined),
  } satisfies EventEditAnswer;
}

function managerAsking(calendarChanges: ICalendarChange[]) {
  const churchRepository = new DrizzleChurchRepository({ db });
  return new DbPlanningEventManager({
    cycleEventGenerator: new CycleEventGenerator(),
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    precedenceRepository: new DrizzleTemplatePrecedenceRepository({ db }),
    templateRepository: new DrizzleEventTemplateRepository({ db }),
    churchRepository,
    unitOfWork: new DrizzleUnitOfWork({ db }),
    eventTimeBlockRepository: new DrizzleEventTimeBlockRepository({ db }),
    calendarChanges,
  });
}

const at = (time: string) =>
  toDate({ instant: parseInstant({ value: `2027-01-03T${time}:00.000Z` }) });

/** A Draft Cycle of January 2027 and a Sunday template. */
async function seed() {
  const base = await seedSchedulingPhase3Base();
  const churchId = ChurchId.from(base.churchAId);
  const template = await buildEventTemplate({
    db,
    churchId,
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
  const draft = await buildCycle({
    db,
    churchId,
    name: 'January',
    startDate: parseCalendarDay({ value: '2027-01-02' }),
    endDate: parseCalendarDay({ value: '2027-01-08' }),
    state: 'draft',
  });
  return {
    churchId,
    actingUserId: UserId.from(base.adminUserId),
    templateId: EventTemplateId.from(template.template.id),
    draftId: CycleId.from(draft.id),
  };
}

type Seed = Awaited<ReturnType<typeof seed>>;

const sunday = ({ churchId, actingUserId, draftId }: Seed) => ({
  churchId,
  actingUserId,
  cycleId: draftId,
  title: 'Sunday',
  start: at('13:00'),
  end: at('15:00'),
  eventTimeBlocks: [
    { label: 'Service', startTime: at('13:00'), endTime: at('15:00') },
  ],
});

async function calendar() {
  return {
    events: await db.select({ id: event.id }).from(event),
    eventTimeBlocks: await db
      .select({ id: eventTimeBlock.id })
      .from(eventTimeBlock),
  };
}

beforeEach(async () => {
  await resetSchedulingPhase3Db();
});

describe('DbPlanningEventManager asks every calendar change answer when Events and blocks are added', () => {
  it('answers a created Event once its blocks are written, in the same transaction', async () => {
    const fixture = await seed();
    const first = fakeAnswer();
    const second = fakeAnswer();
    first.applyEventAdded.mockImplementation(async ({ event: added, tx }) => {
      const blocks = await new DrizzleEventTimeBlockRepository({
        db,
      }).listByEvent({ churchId: fixture.churchId, eventId: added.id, tx });
      expect(blocks.map(({ label }) => label)).toEqual(['Service']);
    });

    const created = await managerAsking([first, second]).createEvent(
      sunday(fixture),
    );

    for (const answer of [first, second]) {
      expect(answer.applyEventAdded).toHaveBeenCalledOnce();
      expect(answer.applyEventAdded).toHaveBeenCalledWith(
        expect.objectContaining({
          churchId: fixture.churchId,
          actingUserId: fixture.actingUserId,
          cycle: expect.objectContaining({ id: fixture.draftId }),
          event: expect.objectContaining({ id: created.event.id }),
        }),
      );
      expect(answer.applyEventTimeBlockAdded).not.toHaveBeenCalled();
    }
  });

  it('leaves no Event or block when an answer fails on a created Event', async () => {
    const fixture = await seed();
    const failing = fakeAnswer();
    failing.applyEventAdded.mockRejectedValue(new Error('scheduling down'));

    await expect(
      managerAsking([failing]).createEvent(sunday(fixture)),
    ).rejects.toThrow('scheduling down');

    expect(await calendar()).toEqual({ events: [], eventTimeBlocks: [] });
  });

  it('answers each Event that applying templates creates', async () => {
    const fixture = await seed();
    const answer = fakeAnswer();

    const counts = await managerAsking([answer]).generateFromTemplates({
      churchId: fixture.churchId,
      cycleId: fixture.draftId,
      templateIds: [fixture.templateId],
    });

    expect(counts.generatedEventCount).toBe(1);
    const [stored] = (await calendar()).events;
    expect(answer.applyEventAdded).toHaveBeenCalledOnce();
    expect(answer.applyEventAdded).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: fixture.churchId,
        cycle: expect.objectContaining({ id: fixture.draftId }),
        event: expect.objectContaining({ id: stored?.id }),
      }),
    );
  });

  it('leaves no Event or block when an answer fails while applying templates', async () => {
    const fixture = await seed();
    const failing = fakeAnswer();
    failing.applyEventAdded.mockRejectedValue(new Error('scheduling down'));

    await expect(
      managerAsking([failing]).generateFromTemplates({
        churchId: fixture.churchId,
        cycleId: fixture.draftId,
        templateIds: [fixture.templateId],
      }),
    ).rejects.toThrow('scheduling down');

    expect(await calendar()).toEqual({ events: [], eventTimeBlocks: [] });
  });

  it('answers a block added on its own, and leaves no block when an answer fails', async () => {
    const fixture = await seed();
    const answer = fakeAnswer();
    const manager = managerAsking([answer]);
    const created = await manager.createEvent(sunday(fixture));
    const closing = {
      churchId: fixture.churchId,
      cycleId: fixture.draftId,
      eventId: created.event.id,
      label: 'Closing',
      startTime: at('14:00'),
      endTime: at('15:00'),
    };

    const added = await manager.createEventTimeBlock(closing);

    expect(answer.applyEventTimeBlockAdded).toHaveBeenCalledOnce();
    expect(answer.applyEventTimeBlockAdded).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: fixture.churchId,
        eventTimeBlock: expect.objectContaining({ id: added.id }),
      }),
    );

    answer.applyEventTimeBlockAdded.mockRejectedValue(
      new Error('scheduling down'),
    );
    await expect(
      manager.createEventTimeBlock({ ...closing, label: 'Prayer' }),
    ).rejects.toThrow('scheduling down');
    expect((await calendar()).eventTimeBlocks).toHaveLength(2);
  });
});

describe("Scheduling's answer to a block added to a Draft Event (#1655, kept as today)", () => {
  it('creates one Shift per participation, so Open then refuses the Draft', async () => {
    const fixture = await seed();
    const calendarChanges = buildDrizzleCalendarChanges({ db });
    const manager = managerAsking(calendarChanges);
    const created = await manager.createEvent(sunday(fixture));

    const added = await manager.createEventTimeBlock({
      churchId: fixture.churchId,
      cycleId: fixture.draftId,
      eventId: created.event.id,
      label: 'Closing',
      startTime: at('14:00'),
      endTime: at('15:00'),
    });

    const shifts = await db
      .select({ startTime: shift.startTime, endTime: shift.endTime })
      .from(shift)
      .where(eq(shift.eventTimeBlockId, added.id));
    // Church A's one active Ministry got a participation with the Event.
    expect(shifts).toEqual([{ startTime: at('14:00'), endTime: at('15:00') }]);
    const cycleManager = new DbCycleManager({
      cycleRepository: new DrizzleCycleRepository({ db }),
      eventRepository: new DrizzlePlanningEventRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
      actuallyServesRepository: new DrizzleActuallyServesRepository({ db }),
      calendarChanges,
      servedModules: buildDrizzleServedModules({ db }),
    });
    await expect(
      cycleManager.openCycle({
        churchId: fixture.churchId,
        cycleId: fixture.draftId,
      }),
    ).rejects.toMatchObject({ code: 'DRAFT_STAFFING_RECONCILIATION_REQUIRED' });
  });
});

const NOW = '2026-12-20T12:00:00.000Z';
const iso = (time: string) => `2027-01-03T${time}:00.000Z`;
const inst = (time: string) => parseInstant({ value: iso(time) });

/** An open January Cycle whose Sunday runs 13–15 with Welcome 13–14 and Service 14–15. */
async function seedOpenSunday() {
  setTestClock({ instant: parseInstant({ value: NOW }) });
  const base = await seedSchedulingPhase3Base();
  const churchId = ChurchId.from(base.churchAId);
  const opened = await buildCycle({
    db,
    churchId,
    name: 'January',
    startDate: parseCalendarDay({ value: '2027-01-02' }),
    endDate: parseCalendarDay({ value: '2027-01-08' }),
    state: 'open',
  });
  const stored = await buildEvent({
    db,
    churchId,
    cycleId: opened.id,
    title: 'Sunday',
    start: inst('13:00'),
    end: inst('15:00'),
    status: 'scheduled',
  });
  const welcome = await buildEventTimeBlock({
    db,
    churchId,
    eventId: stored.id,
    start: inst('13:00'),
    end: inst('14:00'),
    label: 'Welcome',
  });
  const service = await buildEventTimeBlock({
    db,
    churchId,
    eventId: stored.id,
    start: inst('14:00'),
    end: inst('15:00'),
    label: 'Service',
  });
  return {
    base,
    churchId,
    actingUserId: UserId.from(base.adminUserId),
    cycleId: CycleId.from(opened.id),
    eventId: EventId.from(stored.id),
    welcomeId: EventTimeBlockId.from(welcome.id),
    serviceId: EventTimeBlockId.from(service.id),
  };
}

type OpenSunday = Awaited<ReturnType<typeof seedOpenSunday>>;

function aClash({ eventId: _eventId, serviceId, base }: OpenSunday): MoveClash {
  return {
    assignmentId: AssignmentId.from(crypto.randomUUID()),
    eventTimeBlockId: serviceId,
    shiftId: ShiftId.from(crypto.randomUUID()),
    volunteerId: VolunteerId.from(base.adminVolunteerId),
    volunteerName: 'Scheduling Admin',
    ministryId: MinistryId.from(base.ministryAId),
    ministryName: 'Scheduling Ministry A',
    proposedStart: inst('14:30'),
    proposedEnd: inst('15:30'),
  };
}

/** The stored Event and block bounds, read in the answer's transaction. */
async function storedBounds(tx: TransactionContext, eventId: string) {
  const client = getClient({ db, tx });
  const [row] = await client
    .select({ start: event.start, end: event.end })
    .from(event)
    .where(eq(event.id, eventId));
  const blocks = await client
    .select({
      label: eventTimeBlock.label,
      start: eventTimeBlock.startTime,
      status: eventTimeBlock.status,
    })
    .from(eventTimeBlock)
    .where(eq(eventTimeBlock.eventId, eventId))
    .orderBy(asc(eventTimeBlock.startTime), asc(eventTimeBlock.label));
  return {
    start: row?.start.toISOString(),
    end: row?.end.toISOString(),
    blocks: blocks.map(
      ({ label, start, status }) => `${label} ${start.toISOString()} ${status}`,
    ),
  };
}

/** Every row a move or edit can write. */
async function writeSnapshot() {
  return {
    events: await db.select().from(event).orderBy(asc(event.id)),
    blocks: await db
      .select()
      .from(eventTimeBlock)
      .orderBy(asc(eventTimeBlock.id)),
    moves: await db.select().from(eventTimeBlockMove),
    shifts: await db.select().from(shift).orderBy(asc(shift.id)),
    assignments: await db.select().from(assignment).orderBy(asc(assignment.id)),
    audits: await db.select().from(assignmentAudit),
    swaps: await db.select().from(swapRequest),
    outbox: await db.select().from(outboxMessage),
  };
}

describe('DbPlanningEventManager asks every calendar change answer when an Event or block moves', () => {
  it('previews with every answer’s clashes, taking no lock and writing nothing', async () => {
    const fixture = await seedOpenSunday();
    const clash = aClash(fixture);
    const first = fakeAnswer();
    const second = fakeAnswer();
    const firstMove = moveAnswer([clash]);
    first.answerEventMove.mockResolvedValue(firstMove);
    const before = await writeSnapshot();

    const preview = await managerAsking([first, second]).previewMove({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' },
      start: toDate({ instant: inst('13:30') }),
    });

    expect(preview.clashes).toEqual([clash]);
    for (const answer of [first, second]) {
      expect(answer.lockEventChange).not.toHaveBeenCalled();
      expect(answer.answerEventMove).toHaveBeenCalledWith(
        expect.objectContaining({
          churchId: fixture.churchId,
          cycle: expect.objectContaining({ id: fixture.cycleId }),
          event: expect.objectContaining({ id: fixture.eventId }),
          proposal: expect.objectContaining({ deltaMs: 1_800_000 }),
        }),
      );
    }
    expect(firstMove.withdraw).not.toHaveBeenCalled();
    expect(firstMove.applyMove).not.toHaveBeenCalled();
    expect(await writeSnapshot()).toEqual(before);
  });

  it('confirms under the locks: asks again, withdraws before Core writes and applies after', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const steps: string[] = [];
    const fresh = moveAnswer([aClash(fixture)]);
    answer.lockEventChange.mockImplementation(async () => {
      steps.push('lock');
    });
    answer.answerEventMove.mockImplementation(async ({ tx }) => {
      steps.push('answer');
      fresh.withdraw.mockImplementation(async () => {
        const { start } = await storedBounds(tx, fixture.eventId);
        steps.push(`withdraw ${start}`);
      });
      fresh.applyMove.mockImplementation(async () => {
        const { start, blocks } = await storedBounds(tx, fixture.eventId);
        steps.push(`apply ${start} ${blocks.join(', ')}`);
      });
      return fresh;
    });

    const result = await managerAsking([answer]).confirmMove({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' },
      start: toDate({ instant: inst('13:30') }),
      actingUserId: fixture.actingUserId,
    });

    expect(steps).toEqual([
      'lock',
      'answer',
      `withdraw ${iso('13:00')}`,
      `apply ${iso('13:30')} Welcome ${iso('13:30')} active, Service ${iso('14:30')} active`,
    ]);
    expect(answer.lockEventChange).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: fixture.churchId,
        eventId: fixture.eventId,
      }),
    );
    expect(fresh.withdraw).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
    });
    expect(fresh.applyMove).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
      eventTimeBlockIds: [fixture.welcomeId, fixture.serviceId],
      previous: { start: inst('13:00'), end: inst('15:00') },
      proposed: { start: inst('13:30'), end: inst('15:30') },
    });
    expect(result.withdrawn).toEqual(fresh.clashes);
  });

  it('withdraws the clashes of a Module that is off, and shows only the others’', async () => {
    const fixture = await seedOpenSunday();
    const shown = aClash(fixture);
    const on = fakeAnswer();
    const off = fakeAnswer({ module: 'kids' });
    const onMove = moveAnswer([shown]);
    const offMove = moveAnswer([{ ...shown, volunteerName: 'Kids row' }]);
    const onEdit = editAnswer([shown]);
    const offEdit = editAnswer([{ ...shown, volunteerName: 'Kids row' }]);
    on.answerEventMove.mockResolvedValue(onMove);
    off.answerEventMove.mockResolvedValue(offMove);
    on.answerEventEdit.mockResolvedValue(onEdit);
    off.answerEventEdit.mockResolvedValue(offEdit);
    const manager = managerAsking([on, off]);
    const inCycle = {
      churchId: fixture.churchId,
      modulesOn: ['scheduling'],
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
    };
    const move = {
      ...inCycle,
      scope: { kind: 'event' as const },
      start: toDate({ instant: inst('13:30') }),
    };
    const edit = {
      ...inCycle,
      start: toDate({ instant: inst('14:00') }),
      end: toDate({ instant: inst('16:00') }),
      eventTimeBlocks: [
        {
          id: fixture.serviceId,
          label: 'Service',
          startTime: toDate({ instant: inst('14:00') }),
          endTime: toDate({ instant: inst('15:30') }),
        },
      ],
    };
    const { actingUserId } = fixture;

    expect((await manager.previewMove(move)).clashes).toEqual([shown]);
    const moved = await manager.confirmMove({ ...move, actingUserId });
    expect(moved.withdrawn).toEqual([shown]);
    for (const { withdraw, applyMove } of [onMove, offMove]) {
      expect(withdraw).toHaveBeenCalledTimes(1);
      expect(applyMove).toHaveBeenCalledTimes(1);
    }

    expect((await manager.previewEdit(edit)).clashes).toEqual([shown]);
    const edited = await manager.confirmEdit({ ...edit, actingUserId });
    expect(edited.withdrawn).toEqual([shown]);
    for (const { withdraw, applyEdit } of [onEdit, offEdit]) {
      expect(withdraw).toHaveBeenCalledTimes(1);
      expect(applyEdit).toHaveBeenCalledTimes(1);
    }
  });

  it('tells a block move with the moved block’s bounds', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const fresh = moveAnswer();
    answer.answerEventMove.mockResolvedValue(fresh);

    await managerAsking([answer]).confirmMove({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'eventTimeBlock', eventTimeBlockId: fixture.serviceId },
      start: toDate({ instant: inst('14:30') }),
      actingUserId: fixture.actingUserId,
    });

    expect(fresh.applyMove).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
      eventTimeBlockIds: [fixture.serviceId],
      previous: { start: inst('14:00'), end: inst('15:00') },
      proposed: { start: inst('14:30'), end: inst('15:30') },
    });
  });

  it('leaves the Event and its blocks as they were when an answer fails', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const failing = moveAnswer();
    failing.applyMove.mockRejectedValue(new Error('scheduling down'));
    answer.answerEventMove.mockResolvedValue(failing);
    const before = await writeSnapshot();

    await expect(
      managerAsking([answer]).confirmMove({
        modulesOn: ['scheduling'],
        churchId: fixture.churchId,
        cycleId: fixture.cycleId,
        eventId: fixture.eventId,
        scope: { kind: 'event' },
        start: toDate({ instant: inst('13:30') }),
        actingUserId: fixture.actingUserId,
      }),
    ).rejects.toThrow('scheduling down');

    expect(await writeSnapshot()).toEqual(before);
  });
});

describe('DbPlanningEventManager asks every calendar change answer when an Event is edited', () => {
  /** Welcome dropped, Service 14–15:30, Closing added 15:30–16. */
  const editOf = (fixture: OpenSunday) => ({
    churchId: fixture.churchId,
    cycleId: fixture.cycleId,
    eventId: fixture.eventId,
    start: toDate({ instant: inst('14:00') }),
    end: toDate({ instant: inst('16:00') }),
    eventTimeBlocks: [
      {
        id: fixture.serviceId,
        label: 'Service',
        startTime: toDate({ instant: inst('14:00') }),
        endTime: toDate({ instant: inst('15:30') }),
      },
      {
        label: 'Closing',
        startTime: toDate({ instant: inst('15:30') }),
        endTime: toDate({ instant: inst('16:00') }),
      },
    ],
  });

  it('previews with every answer’s clashes, taking no lock and writing nothing', async () => {
    const fixture = await seedOpenSunday();
    const clash = aClash(fixture);
    const answer = fakeAnswer();
    const previewed = editAnswer([clash]);
    answer.answerEventEdit.mockResolvedValue(previewed);
    const before = await writeSnapshot();

    const preview = await managerAsking([answer]).previewEdit({
      ...editOf(fixture),
      modulesOn: ['scheduling'],
    });

    expect(preview.clashes).toEqual([clash]);
    expect(answer.lockEventChange).not.toHaveBeenCalled();
    expect(answer.answerEventEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: fixture.churchId,
        event: expect.objectContaining({ id: fixture.eventId }),
        now: parseInstant({ value: NOW }),
        proposal: expect.objectContaining({
          proposedEvent: { start: inst('14:00'), end: inst('16:00') },
        }),
      }),
    );
    expect(previewed.withdraw).not.toHaveBeenCalled();
    expect(previewed.applyEdit).not.toHaveBeenCalled();
    expect(await writeSnapshot()).toEqual(before);
  });

  it('refuses with the answer’s refusal and writes nothing', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    answer.answerEventEdit.mockRejectedValue(
      new StaffedEventTimeBlockDropError({
        eventTimeBlockId: fixture.welcomeId,
      }),
    );
    const before = await writeSnapshot();

    await expect(
      managerAsking([answer]).confirmEdit({
        modulesOn: ['scheduling'],
        ...editOf(fixture),
        actingUserId: fixture.actingUserId,
      }),
    ).rejects.toBeInstanceOf(StaffedEventTimeBlockDropError);

    expect(await writeSnapshot()).toEqual(before);
  });

  it('confirms under the locks: asks again, withdraws before Core writes and applies after', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const steps: string[] = [];
    const fresh = editAnswer([aClash(fixture)]);
    answer.lockEventChange.mockImplementation(async () => {
      steps.push('lock');
    });
    answer.answerEventEdit.mockImplementation(async ({ tx }) => {
      steps.push('answer');
      fresh.withdraw.mockImplementation(async () => {
        const { start, end } = await storedBounds(tx, fixture.eventId);
        steps.push(`withdraw ${start} ${end}`);
      });
      fresh.applyEdit.mockImplementation(async () => {
        const { end, blocks } = await storedBounds(tx, fixture.eventId);
        steps.push(`apply ${end} ${blocks.join(', ')}`);
      });
      return fresh;
    });

    const result = await managerAsking([answer]).confirmEdit({
      modulesOn: ['scheduling'],
      ...editOf(fixture),
      actingUserId: fixture.actingUserId,
    });

    expect(steps).toEqual([
      'lock',
      'answer',
      `withdraw ${iso('13:00')} ${iso('15:00')}`,
      `apply ${iso('16:00')} Welcome ${iso('13:00')} cancelled, Service ${iso('14:00')} active, Closing ${iso('15:30')} active`,
    ]);
    const closing = result.graph.eventTimeBlocks.find(
      ({ label }) => label === 'Closing',
    );
    expect(fresh.withdraw).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
    });
    expect(fresh.applyEdit).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
      retimedEventTimeBlocks: [
        {
          eventTimeBlockId: fixture.serviceId,
          previous: { start: inst('14:00'), end: inst('15:00') },
          proposed: { start: inst('14:00'), end: inst('15:30') },
        },
      ],
      droppedEventTimeBlockIds: [fixture.welcomeId],
      // New Event bounds: every active block, then the changed ones.
      notifiedEventTimeBlockIds: [
        fixture.welcomeId,
        fixture.serviceId,
        fixture.serviceId,
        closing?.id,
        fixture.welcomeId,
      ],
      previous: { start: inst('13:00'), end: inst('15:00') },
      proposed: { start: inst('14:00'), end: inst('16:00') },
    });
    expect(result.withdrawn).toEqual(fresh.clashes);
  });

  it('takes the Church lock before asking the answers for their locks', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const held: number[] = [];
    answer.lockEventChange.mockImplementation(async ({ tx }) => {
      const { rows } = await getClient({ db, tx }).execute<{ held: number }>(
        sql`select count(*)::int as held from pg_locks
          where locktype = 'advisory' and pid = pg_backend_pid() and granted`,
      );
      held.push(rows[0]?.held ?? 0);
    });

    await managerAsking([answer]).confirmEdit({
      modulesOn: ['scheduling'],
      ...editOf(fixture),
      actingUserId: fixture.actingUserId,
    });

    expect(held).toEqual([1]);
  });

  it('tells only the changed blocks when the Event keeps its bounds', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const fresh = editAnswer();
    answer.answerEventEdit.mockResolvedValue(fresh);

    await managerAsking([answer]).confirmEdit({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      start: toDate({ instant: inst('13:00') }),
      end: toDate({ instant: inst('15:00') }),
      eventTimeBlocks: [
        {
          id: fixture.welcomeId,
          label: 'Welcome',
          startTime: toDate({ instant: inst('13:00') }),
          endTime: toDate({ instant: inst('14:00') }),
        },
        {
          id: fixture.serviceId,
          label: 'Worship',
          startTime: toDate({ instant: inst('14:00') }),
          endTime: toDate({ instant: inst('15:00') }),
        },
      ],
      actingUserId: fixture.actingUserId,
    });

    expect(fresh.applyEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        notifiedEventTimeBlockIds: [fixture.serviceId],
      }),
    );
  });

  it('leaves the Event and its blocks as they were when an answer fails', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const failing = editAnswer();
    failing.applyEdit.mockRejectedValue(new Error('scheduling down'));
    answer.answerEventEdit.mockResolvedValue(failing);
    const before = await writeSnapshot();

    await expect(
      managerAsking([answer]).confirmEdit({
        modulesOn: ['scheduling'],
        ...editOf(fixture),
        actingUserId: fixture.actingUserId,
      }),
    ).rejects.toThrow('scheduling down');

    expect(await writeSnapshot()).toEqual(before);
  });
});

/** Every row a cancellation can write. */
async function cancelSnapshot() {
  return {
    ...(await writeSnapshot()),
    unavailable: await db.select().from(unavailableShift),
    lastTold: await db.select().from(scheduleLastTold),
  };
}

describe('DbPlanningEventManager asks every calendar change answer when an Event or block is cancelled', () => {
  const partOf = ({ base }: OpenSunday): EventCancellationImpact => ({
    volunteerCount: 2,
    ministryCount: 1,
    ministries: [
      {
        ministryId: MinistryId.from(base.ministryAId),
        ministryName: 'Scheduling Ministry A',
        volunteerCount: 2,
      },
    ],
    openSwapRequestCount: 1,
  });

  it('previews the scope with every answer’s impact, taking no lock and writing nothing', async () => {
    const fixture = await seedOpenSunday();
    const first = fakeAnswer();
    const second = fakeAnswer();
    const previewed = cancellationAnswer(partOf(fixture), true);
    first.answerEventCancellation.mockResolvedValue(previewed);
    const before = await cancelSnapshot();

    const impact = await managerAsking([first, second]).previewCancellation({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' },
    });

    expect(impact).toEqual({
      scope: { kind: 'event' },
      eventId: fixture.eventId,
      eventTitle: 'Sunday',
      start: inst('13:00'),
      end: inst('15:00'),
      ...partOf(fixture),
      peopleAssignedNotTold: false,
    });
    for (const answer of [first, second]) {
      expect(answer.lockEventChange).not.toHaveBeenCalled();
      expect(answer.answerEventCancellation).toHaveBeenCalledWith(
        expect.objectContaining({
          churchId: fixture.churchId,
          cycle: expect.objectContaining({ id: fixture.cycleId }),
          event: expect.objectContaining({ id: fixture.eventId }),
          scope: { kind: 'event' },
          resolved: {
            start: inst('13:00'),
            end: inst('15:00'),
            eventTimeBlockIds: [fixture.welcomeId, fixture.serviceId],
          },
        }),
      );
    }
    expect(previewed.cancel).not.toHaveBeenCalled();
    expect(await cancelSnapshot()).toEqual(before);
  });

  it.each([
    ['with people assigned', true],
    ['with nobody assigned', false],
  ])('a Module that is off, %s: it still cancels, adds nobody, and says nobody is told', async (_, hasPeople) => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const fresh = cancellationAnswer(partOf(fixture), hasPeople);
    fresh.cancel.mockResolvedValue({ openSwapRequestCount: 3 });
    answer.answerEventCancellation.mockResolvedValue(fresh);
    const manager = managerAsking([answer]);
    const cancellation = {
      churchId: fixture.churchId,
      modulesOn: [],
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' as const },
    };
    const hidden = { ...NO_IMPACT, peopleAssignedNotTold: hasPeople };

    const preview = await manager.previewCancellation(cancellation);
    const { actingUserId } = fixture;
    const confirmed = await manager.confirmCancellation({
      ...cancellation,
      actingUserId,
    });

    expect(preview).toMatchObject(hidden);
    expect(confirmed).toEqual(preview);
    expect(fresh.cancel).toHaveBeenCalledTimes(1);
  });

  it('confirms under the locks: asks again, the answer cancels before Core marks the block cancelled', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const steps: string[] = [];
    // The preview's impact differs: confirm must use what it reads under the locks.
    const fresh = cancellationAnswer(partOf(fixture));
    answer.lockEventChange.mockImplementation(async () => {
      steps.push('lock');
    });
    answer.answerEventCancellation.mockImplementation(
      async ({ tx, resolved }: EventCancellationInput) => {
        steps.push(`answer ${resolved.eventTimeBlockIds.join(', ')}`);
        fresh.cancel.mockImplementation(async () => {
          const { blocks } = await storedBounds(tx, fixture.eventId);
          steps.push(`cancel ${blocks.join(', ')}`);
          return { openSwapRequestCount: 3 };
        });
        return fresh;
      },
    );
    const scope = {
      kind: 'eventTimeBlock' as const,
      eventTimeBlockId: fixture.serviceId,
    };

    const impact = await managerAsking([answer]).confirmCancellation({
      modulesOn: ['scheduling'],
      churchId: fixture.churchId,
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope,
      actingUserId: fixture.actingUserId,
      hidden: true,
    });

    expect(steps).toEqual([
      'lock',
      `answer ${fixture.serviceId}`,
      `cancel Welcome ${iso('13:00')} active, Service ${iso('14:00')} active`,
    ]);
    expect(answer.lockEventChange).toHaveBeenCalledWith(
      expect.objectContaining({
        churchId: fixture.churchId,
        eventId: fixture.eventId,
      }),
    );
    expect(fresh.cancel).toHaveBeenCalledWith({
      actingUserId: fixture.actingUserId,
      hidden: true,
    });
    expect(impact).toEqual({
      scope,
      eventId: fixture.eventId,
      eventTitle: 'Sunday',
      start: inst('14:00'),
      end: inst('15:00'),
      ...partOf(fixture),
      openSwapRequestCount: 3,
      peopleAssignedNotTold: false,
    });
    const blocks = await db
      .select({
        label: eventTimeBlock.label,
        status: eventTimeBlock.status,
        isHidden: eventTimeBlock.isHidden,
      })
      .from(eventTimeBlock)
      .orderBy(asc(eventTimeBlock.startTime));
    expect(blocks).toEqual([
      { label: 'Welcome', status: 'active', isHidden: false },
      { label: 'Service', status: 'cancelled', isHidden: true },
    ]);
  });

  it('cancels nothing when an answer fails', async () => {
    const fixture = await seedOpenSunday();
    const answer = fakeAnswer();
    const failing = cancellationAnswer();
    failing.cancel.mockRejectedValue(new Error('scheduling down'));
    answer.answerEventCancellation.mockResolvedValue(failing);
    const before = await cancelSnapshot();

    await expect(
      managerAsking([answer]).confirmCancellation({
        modulesOn: ['scheduling'],
        churchId: fixture.churchId,
        cycleId: fixture.cycleId,
        eventId: fixture.eventId,
        scope: { kind: 'event' },
        actingUserId: fixture.actingUserId,
      }),
    ).rejects.toThrow('scheduling down');

    expect(await cancelSnapshot()).toEqual(before);
  });
});

/**
 * The Sunday's Service Shift, where Ana serves, and her Shift at the Other
 * Event 15:00–16:00 on the same day, both through Ministry A.
 */
async function seedStaffedSunday() {
  const fixture = await seedOpenSunday();
  const { churchId, base } = fixture;
  const role = await buildRole({
    db,
    churchId,
    ministryId: base.ministryAId,
    name: 'Usher',
  });
  const other = await buildEvent({
    db,
    churchId,
    cycleId: fixture.cycleId,
    title: 'Other',
    start: inst('15:00'),
    end: inst('16:00'),
    status: 'scheduled',
  });
  const participationOf = (eventId: string) =>
    buildMinistryParticipation({
      db,
      churchId,
      ministryId: base.ministryAId,
      eventId,
      state: 'preparing',
      eventTimeBlockIds: [],
    });
  const sundayParticipation = await participationOf(fixture.eventId);
  const otherParticipation = await participationOf(other.id);
  await buildUser({ db, id: 'user-ana', name: 'Ana', email: 'ana@test.com' });
  const ana = await buildVolunteer({ db, churchId, userId: 'user-ana' });
  const serviceShift = await buildShift({
    db,
    churchId,
    participationId: sundayParticipation.id,
    eventTimeBlockId: fixture.serviceId,
    start: inst('14:00'),
    end: inst('15:00'),
  });
  await buildAssignedShift({
    db,
    churchId,
    eventId: other.id,
    participationId: otherParticipation.id,
    volunteerId: ana.id,
    roleId: role.id,
    start: inst('15:00'),
    end: inst('16:00'),
    status: 'pending',
  });
  // The Other booking made the Ministry's first Sector.
  const requirement = await buildShiftRequirement({
    db,
    churchId,
    participationId: sundayParticipation.id,
    shiftId: serviceShift.id,
    roleId: role.id,
    sectorId: (await db.select({ id: sector.id }).from(sector))[0]?.id ?? '',
    peopleNeeded: 1,
  });
  const serviceAssignment = await buildAssignment({
    db,
    churchId,
    participationId: sundayParticipation.id,
    shiftId: serviceShift.id,
    volunteerId: ana.id,
    roleId: role.id,
    shiftRequirementId: requirement.id,
    status: 'pending',
  });
  await db.insert(swapRequest).values({
    churchId,
    assignmentId: serviceAssignment.id,
    status: 'open',
    raisedBy: 'user-ana',
  });
  return {
    ...fixture,
    anaId: ana.id,
    serviceShiftId: serviceShift.id,
    serviceAssignmentId: serviceAssignment.id,
  };
}

/** Scheduling's own answer, failing once its whole confirm has run. */
function schedulingFailingAfterItsWork() {
  const [scheduling] = buildDrizzleCalendarChanges({ db });
  if (!scheduling) throw new Error('Scheduling answer');
  const withdrawnInTx: string[][] = [];
  // The real answer for every other moment, through its prototype.
  const failing: ICalendarChange = Object.assign(Object.create(scheduling), {
    answerEventMove: async (input: EventMoveInput) => {
      const answer = await scheduling.answerEventMove(input);
      return {
        ...answer,
        applyMove: async (applied: EventMovedInput) => {
          await answer.applyMove(applied);
          withdrawnInTx.push(await activeAssignmentIds(input.tx));
          throw new Error('scheduling down');
        },
      };
    },
    answerEventEdit: async (input: EventEditInput) => {
      const answer = await scheduling.answerEventEdit(input);
      return {
        ...answer,
        applyEdit: async (applied: EventEditedInput) => {
          await answer.applyEdit(applied);
          withdrawnInTx.push(await activeAssignmentIds(input.tx));
          throw new Error('scheduling down');
        },
      };
    },
    answerEventCancellation: async (input: EventCancellationInput) => {
      const answer = await scheduling.answerEventCancellation(input);
      return {
        ...answer,
        cancel: async (cancelled: EventCancelledInput) => {
          await answer.cancel(cancelled);
          withdrawnInTx.push(await activeAssignmentIds(input.tx));
          throw new Error('scheduling down');
        },
      };
    },
  } satisfies Partial<ICalendarChange>);
  return { failing, withdrawnInTx };
}

async function activeAssignmentIds(tx: TransactionContext) {
  const rows = await getClient({ db, tx })
    .select({ id: assignment.id })
    .from(assignment)
    .where(inArray(assignment.status, ['draft', 'pending']))
    .orderBy(asc(assignment.id));
  return rows.map(({ id }) => id);
}

describe("Scheduling's answer failing after it withdrew an Assignment", () => {
  it('rolls the whole move back: Event, blocks, Shifts, Assignments, audits, swaps and notices', async () => {
    const fixture = await seedStaffedSunday();
    const { failing, withdrawnInTx } = schedulingFailingAfterItsWork();
    const move = {
      churchId: fixture.churchId,
      modulesOn: ['scheduling'],
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' as const },
      start: toDate({ instant: inst('13:30') }),
    };
    const manager = managerAsking([failing]);
    const preview = await manager.previewMove(move);
    expect(preview.clashes.map(({ assignmentId }) => assignmentId)).toEqual([
      fixture.serviceAssignmentId,
    ]);
    const before = await writeSnapshot();

    await expect(
      manager.confirmMove({ ...move, actingUserId: fixture.actingUserId }),
    ).rejects.toThrow('scheduling down');

    // The answer had withdrawn Ana's Service Assignment before failing.
    expect(withdrawnInTx).toHaveLength(1);
    expect(withdrawnInTx[0]).not.toContain(fixture.serviceAssignmentId);
    expect(await writeSnapshot()).toEqual(before);
  });

  it('rolls the whole edit back: Event, blocks, Shifts, Assignments, audits, swaps and notices', async () => {
    const fixture = await seedStaffedSunday();
    const { failing, withdrawnInTx } = schedulingFailingAfterItsWork();
    const manager = managerAsking([failing]);
    // Service 14–15:30 meets Ana's Other Shift; Welcome dropped; Closing added.
    const edit = {
      churchId: fixture.churchId,
      modulesOn: ['scheduling'],
      cycleId: fixture.cycleId,
      eventId: fixture.eventId,
      start: toDate({ instant: inst('14:00') }),
      end: toDate({ instant: inst('16:00') }),
      eventTimeBlocks: [
        {
          id: fixture.serviceId,
          label: 'Service',
          startTime: toDate({ instant: inst('14:00') }),
          endTime: toDate({ instant: inst('15:30') }),
        },
        {
          label: 'Closing',
          startTime: toDate({ instant: inst('15:30') }),
          endTime: toDate({ instant: inst('16:00') }),
        },
      ],
    };
    const preview = await manager.previewEdit(edit);
    expect(preview.clashes.map(({ assignmentId }) => assignmentId)).toEqual([
      fixture.serviceAssignmentId,
    ]);
    const before = await writeSnapshot();

    await expect(
      manager.confirmEdit({ ...edit, actingUserId: fixture.actingUserId }),
    ).rejects.toThrow('scheduling down');

    expect(withdrawnInTx).toHaveLength(1);
    expect(withdrawnInTx[0]).not.toContain(fixture.serviceAssignmentId);
    expect(await writeSnapshot()).toEqual(before);
  });

  it('rolls the whole cancellation back: Event, Assignments, audits, swaps, availability, last told and notices', async () => {
    const fixture = await seedStaffedSunday();
    const { churchId, cycleId, base } = fixture;
    // An availability answer on the Service Shift, and the Schedule Ana was last told.
    const ministryMembershipId = '44444444-4444-4444-8444-4444444444a1';
    const check = await buildAvailabilityCheck({
      db,
      churchId,
      cycleId,
      ministryMembershipId,
      state: 'confirmed',
    });
    await buildUnavailableShift({
      db,
      churchId,
      availabilityCheckId: check.id,
      shiftId: fixture.serviceShiftId,
    });
    await db.insert(scheduleLastTold).values({
      churchId,
      ministryId: base.ministryAId,
      cycleId,
      volunteerId: fixture.anaId,
      assignments: [{ assignmentId: fixture.serviceAssignmentId }],
    });
    const { failing, withdrawnInTx } = schedulingFailingAfterItsWork();
    const manager = managerAsking([failing]);
    const cancellation = {
      churchId,
      modulesOn: ['scheduling'],
      cycleId,
      eventId: fixture.eventId,
      scope: { kind: 'event' as const },
    };
    const preview = await manager.previewCancellation(cancellation);
    expect(preview.openSwapRequestCount).toBe(1);
    const before = await cancelSnapshot();

    await expect(
      manager.confirmCancellation({
        ...cancellation,
        actingUserId: fixture.actingUserId,
      }),
    ).rejects.toThrow('scheduling down');

    // The answer had cancelled Ana's Service Assignment before failing.
    expect(withdrawnInTx).toHaveLength(1);
    expect(withdrawnInTx[0]).not.toContain(fixture.serviceAssignmentId);
    expect(await cancelSnapshot()).toEqual(before);
  });
});
