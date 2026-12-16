import { event, eventTimeBlock, shift } from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  toDate,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChurchNotifications } from '@/application/church-notifications';
import { ChurchRecipients } from '@/application/church-recipients';
import { DbCycleManager } from '@/application/db-cycle-manager';
import { DbPlanningEventManager } from '@/application/db-planning-event-manager';
import {
  ChurchId,
  CycleId,
  EventTemplateId,
  UserId,
} from '@/domain/branded-ids';
import type { ICalendarChange } from '@/domain/contracts/application/calendar-change';
import { CycleEventGenerator } from '@/domain/services/planning/cycle-event-generator';
import { DrizzleActuallyServesRepository } from '@/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzleEventTemplateRepository } from '@/infrastructure/repositories/drizzle-event-template.repository';
import { DrizzleEventTimeBlockRepository } from '@/infrastructure/repositories/drizzle-event-time-block.repository';
import { DrizzleOutboxRepository } from '@/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzlePlanningEventRepository } from '@/infrastructure/repositories/drizzle-planning-event.repository';
import { DrizzleTemplatePrecedenceRepository } from '@/infrastructure/repositories/drizzle-template-precedence.repository';
import { DrizzleUnitOfWork } from '@/infrastructure/repositories/drizzle-unit-of-work';
import { DrizzleVolunteerRepository } from '@/infrastructure/repositories/drizzle-volunteer.repository';
import { buildEventTemplate } from '@/seeds/builders/planning';
import { buildCycle } from '@/seeds/builders/scheduling';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleAssignmentLifecycle } from '@/tests/test-support/assignment-lifecycle';
import { buildDrizzleCalendarChanges } from '@/tests/test-support/calendar-changes';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';

const db = schedulingTestDb;

function fakeAnswer() {
  return {
    guardSend: vi
      .fn<ICalendarChange['guardSend']>()
      .mockResolvedValue(undefined),
    previewSend: vi.fn<ICalendarChange['previewSend']>().mockResolvedValue([]),
    applySend: vi
      .fn<ICalendarChange['applySend']>()
      .mockResolvedValue(undefined),
    applyEventAdded: vi
      .fn<ICalendarChange['applyEventAdded']>()
      .mockResolvedValue(undefined),
    applyEventTimeBlockAdded: vi
      .fn<ICalendarChange['applyEventTimeBlockAdded']>()
      .mockResolvedValue(undefined),
  } satisfies ICalendarChange;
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
    assignmentLifecycle: buildDrizzleAssignmentLifecycle({ db })
      .assignmentLifecycle,
    recipients: new ChurchRecipients({
      churchRepository,
      volunteerRepository: new DrizzleVolunteerRepository({ db }),
    }),
    notifications: new ChurchNotifications({
      churchIdentity: nullChurchIdentity,
      outboxRepository: new DrizzleOutboxRepository({ db }),
    }),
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
  it('creates one Shift per participation, so Send then refuses the Draft', async () => {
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
    });
    await expect(
      cycleManager.sendCycle({
        churchId: fixture.churchId,
        cycleId: fixture.draftId,
      }),
    ).rejects.toMatchObject({ code: 'DRAFT_STAFFING_RECONCILIATION_REQUIRED' });
  });
});
