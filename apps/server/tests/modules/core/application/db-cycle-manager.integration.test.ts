import { actuallyServes, cycle, event } from '@church/db';
import { DomainError } from '@lunalabs/building-blocks';
import {
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
  setTestClock,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DbCycleManager } from '@/modules/core/application/db-cycle-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type {
  CycleOpenInput,
  ICalendarChange,
} from '@/modules/core/domain/contracts/application/calendar-change';
import { DrizzleActuallyServesRepository } from '@/modules/core/infrastructure/repositories/drizzle-actually-serves.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleCycleRepository } from '@/modules/core/infrastructure/repositories/drizzle-cycle.repository';
import { DrizzlePlanningEventRepository } from '@/modules/core/infrastructure/repositories/drizzle-planning-event.repository';
import { getClient } from '@/modules/core/infrastructure/repositories/helpers';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildCycle,
  buildEvent,
  buildEventTimeBlock,
} from '@/seeds/builders/scheduling';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  resetSchedulingPhase3Db,
  schedulingTestDb,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { buildDrizzleServedModules } from '@/tests/test-support/served-modules';

const db = schedulingTestDb;

class SchedulingRefusal extends DomainError {
  readonly code = 'SCHEDULING_REFUSAL';
}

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
    lockEventChange: vi.fn<ICalendarChange['lockEventChange']>(),
    answerEventMove: vi.fn<ICalendarChange['answerEventMove']>(),
    answerEventEdit: vi.fn<ICalendarChange['answerEventEdit']>(),
    answerEventCancellation:
      vi.fn<ICalendarChange['answerEventCancellation']>(),
  } satisfies ICalendarChange;
}

function managerAsking(calendarChanges: ICalendarChange[]) {
  return new DbCycleManager({
    cycleRepository: new DrizzleCycleRepository({ db }),
    eventRepository: new DrizzlePlanningEventRepository({ db }),
    churchRepository: new DrizzleChurchRepository({ db }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    actuallyServesRepository: new DrizzleActuallyServesRepository({ db }),
    calendarChanges,
    servedModules: buildDrizzleServedModules({ db }),
  });
}

/**
 * A Draft Cycle with one Draft Event whose Service block came from a template
 * block Ministry A usually serves.
 */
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
  const [templateBlock] = template.blocks;
  if (!templateBlock) throw new Error('template block');
  await buildUsualSetup({
    db,
    churchId,
    ministryId: base.ministryAId,
    sourceTemplateTimeBlockId: templateBlock.id,
    id: crypto.randomUUID(),
    serves: true,
    shiftSplit: { kind: 'equal', count: 1 },
    headcounts: [],
  });
  const draft = await buildCycle({
    db,
    churchId,
    name: 'January',
    startDate: parseCalendarDay({ value: '2027-01-02' }),
    endDate: parseCalendarDay({ value: '2027-01-08' }),
    state: 'draft',
  });
  const start = parseInstant({ value: '2027-01-03T13:00:00.000Z' });
  const end = parseInstant({ value: '2027-01-03T15:00:00.000Z' });
  const sunday = await buildEvent({
    db,
    churchId,
    cycleId: draft.id,
    sourceTemplateId: template.template.id,
    title: 'Sunday',
    start,
    end,
    status: 'draft',
  });
  const service = await buildEventTimeBlock({
    db,
    churchId,
    eventId: sunday.id,
    sourceTemplateTimeBlockId: templateBlock.id,
    start,
    end,
    label: 'Service',
  });
  return {
    churchId,
    cycleId: CycleId.from(draft.id),
    ministryAId: MinistryId.from(base.ministryAId),
    ministryBId: MinistryId.from(base.ministryBId),
    eventId: sunday.id,
    serviceId: service.id,
  };
}

type Seed = Awaited<ReturnType<typeof seed>>;

/** The Cycle's state, its Events' statuses and every serves row. */
async function written({ cycleId }: Seed) {
  const [stored] = await db
    .select({ state: cycle.state })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  const events = await db
    .select({ status: event.status })
    .from(event)
    .where(eq(event.cycleId, cycleId));
  return {
    state: stored?.state,
    events: events.map(({ status }) => status),
    serves: await db
      .select({
        ministryId: actuallyServes.ministryId,
        eventTimeBlockId: actuallyServes.eventTimeBlockId,
      })
      .from(actuallyServes),
  };
}

// The fixtures are dated: pin now() before them, whatever day the suite runs.
beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-20T12:00:00.000Z' }),
  });
});

beforeEach(async () => {
  await resetSchedulingPhase3Db();
});

describe('DbCycleManager asks every calendar change answer at Open', () => {
  it('counts the distinct Ministries the answers would pre-fill in the Open summary', async () => {
    const fixture = await seed();
    const first = fakeAnswer();
    const second = fakeAnswer();
    first.previewOpen.mockResolvedValue([fixture.ministryAId]);
    second.previewOpen.mockResolvedValue([
      fixture.ministryAId,
      fixture.ministryBId,
    ]);

    const summary = await managerAsking([first, second]).getOpenSummary({
      ...fixture,
      modulesOn: ['scheduling'],
    });

    expect(summary).toEqual({ eventCount: 1, prefilledMinistryCount: 2 });
    for (const answer of [first, second]) {
      expect(answer.previewOpen).toHaveBeenCalledWith(
        expect.objectContaining({
          churchId: fixture.churchId,
          cycleId: fixture.cycleId,
          draftEvents: [
            expect.objectContaining({
              event: expect.objectContaining({ id: fixture.eventId }),
            }),
          ],
          timeZone: 'America/Sao_Paulo',
        }),
      );
      expect(answer.guardOpen).not.toHaveBeenCalled();
      expect(answer.applyOpen).not.toHaveBeenCalled();
    }
    expect(await written(fixture)).toEqual({
      state: 'draft',
      events: ['draft'],
      serves: [],
    });
  });

  it('never asks a Module that is off for the Open summary', async () => {
    const fixture = await seed();
    const on = fakeAnswer();
    const off = fakeAnswer({ module: 'kids' });
    on.previewOpen.mockResolvedValue([fixture.ministryAId]);
    off.previewOpen.mockResolvedValue([fixture.ministryBId]);

    const summary = await managerAsking([on, off]).getOpenSummary({
      ...fixture,
      modulesOn: ['scheduling'],
    });

    expect(summary).toEqual({ eventCount: 1, prefilledMinistryCount: 1 });
    expect(off.previewOpen).not.toHaveBeenCalled();
  });

  it('guards before writing, then answers once the Cycle is opened and the usual serves are copied', async () => {
    const fixture = await seed();
    const calls: string[] = [];
    const seen: unknown[] = [];
    const answers = [fakeAnswer(), fakeAnswer()];
    for (const [index, answer] of answers.entries()) {
      answer.guardOpen.mockImplementation(async ({ tx }: CycleOpenInput) => {
        calls.push(`guard ${index}`);
        const [stored] = await getClient({ db, tx })
          .select({ state: cycle.state })
          .from(cycle)
          .where(eq(cycle.id, fixture.cycleId));
        seen.push(`guard ${index}: ${stored?.state}`);
        return undefined;
      });
      answer.applyOpen.mockImplementation(async ({ tx }: CycleOpenInput) => {
        calls.push(`apply ${index}`);
        const client = getClient({ db, tx });
        const [stored] = await client
          .select({ state: cycle.state })
          .from(cycle)
          .where(eq(cycle.id, fixture.cycleId));
        const serves = await client
          .select({ ministryId: actuallyServes.ministryId })
          .from(actuallyServes);
        seen.push({ state: stored?.state, serves });
      });
    }

    await managerAsking(answers).openCycle(fixture);

    expect(calls).toEqual(['guard 0', 'guard 1', 'apply 0', 'apply 1']);
    // Guards see the Draft; answers see it opened with Ministry A's usual block.
    expect(seen).toEqual([
      'guard 0: draft',
      'guard 1: draft',
      { state: 'open', serves: [{ ministryId: fixture.ministryAId }] },
      { state: 'open', serves: [{ ministryId: fixture.ministryAId }] },
    ]);
    expect(await written(fixture)).toEqual({
      state: 'open',
      events: ['scheduled'],
      serves: [
        {
          ministryId: fixture.ministryAId,
          eventTimeBlockId: fixture.serviceId,
        },
      ],
    });
  });

  it('throws a refusal before Open as given, leaving the Cycle a Draft with nothing written', async () => {
    const fixture = await seed();
    const refusing = fakeAnswer();
    const refusal = new SchedulingRefusal('refused');
    refusing.guardOpen.mockResolvedValue(refusal);
    const other = fakeAnswer();

    await expect(
      managerAsking([refusing, other]).openCycle(fixture),
    ).rejects.toBe(refusal);

    expect(other.applyOpen).not.toHaveBeenCalled();
    expect(refusing.applyOpen).not.toHaveBeenCalled();
    expect(await written(fixture)).toEqual({
      state: 'draft',
      events: ['draft'],
      serves: [],
    });
  });

  it('rolls the whole Open back when an answer fails at Open', async () => {
    const fixture = await seed();
    const failing = fakeAnswer();
    failing.applyOpen.mockRejectedValue(new Error('scheduling unavailable'));

    await expect(managerAsking([failing]).openCycle(fixture)).rejects.toThrow(
      'scheduling unavailable',
    );

    expect(await written(fixture)).toEqual({
      state: 'draft',
      events: ['draft'],
      serves: [],
    });
  });
});
