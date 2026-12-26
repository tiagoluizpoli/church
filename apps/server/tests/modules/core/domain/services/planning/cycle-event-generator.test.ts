import {
  fromTimeColumn,
  parseCalendarDay,
  parseInstant,
  parseTimeOfDay,
} from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTemplateId } from '@/modules/core/domain/branded-ids/event-template-id';
import type { TemplateTimeBlockId } from '@/modules/core/domain/branded-ids/template-time-block-id';
import { Cycle } from '@/modules/core/domain/entities/cycle';
import { EventTemplate } from '@/modules/core/domain/entities/event-template';
import { TemplateTimeBlock } from '@/modules/core/domain/entities/template-time-block';
import type { Recurrence } from '@/modules/core/domain/recurrence';
import { CycleEventGenerator } from '@/modules/core/domain/services/planning/cycle-event-generator';
import type {
  ExistingGeneratedEvent,
  ExistingGeneratedEventTimeBlockFingerprint,
  GeneratedCycleAppendEventTimeBlockPlan,
  GeneratedCycleCreateEventPlan,
} from '@/modules/core/domain/services/planning/cycle-event-generator.types';

const churchId = '11111111-1111-1111-1111-111111111111';
const templateId = '22222222-2222-2222-2222-222222222222' as EventTemplateId;
const blockAId = '33333333-3333-3333-3333-333333333331' as TemplateTimeBlockId;
const blockBId = '33333333-3333-3333-3333-333333333332' as TemplateTimeBlockId;

interface CreateCycleInput {
  startDate?: string;
  endDate?: string;
}

// Two-week cycle: 2026-07-01 (Wed) through 2026-07-14 (Tue) inclusive,
// so weekday=3 (Wednesday) matches 2026-07-01 and 2026-07-08.
function createCycle({
  startDate = '2026-07-01',
  endDate = '2026-07-14',
}: CreateCycleInput = {}): Cycle {
  return new Cycle({
    props: {
      churchId,
      name: 'July cycle',
      startDate: parseCalendarDay({ value: startDate }),
      endDate: parseCalendarDay({ value: endDate }),
    },
  });
}

function createTemplate(): EventTemplate {
  return new EventTemplate({
    props: {
      churchId,
      name: 'Wednesday Service',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [
        new TemplateTimeBlock({
          props: {
            churchId,
            templateId,
            label: 'Gathering',
            startTime: parseTimeOfDay({ value: '09:00' }),
            endTime: parseTimeOfDay({ value: '10:00' }),
            order: 1,
          },
          id: blockAId,
        }),
        new TemplateTimeBlock({
          props: {
            churchId,
            templateId,
            label: 'Service',
            // Seconds-qualified time exercises the Postgres `time` column shape.
            startTime: fromTimeColumn({ value: '10:00:00' }),
            endTime: fromTimeColumn({ value: '11:00:00' }),
            order: 2,
          },
          id: blockBId,
        }),
      ],
    },
    id: templateId,
  });
}

const generator = new CycleEventGenerator();
const timeZone = 'UTC';

describe('CycleEventGenerator', () => {
  it('generates a monthly template on the Church Timezone calendar days its entries name', () => {
    const monthly = new EventTemplate({
      props: {
        churchId,
        name: 'Vigília',
        recurrence: {
          kind: 'monthly',
          entries: [
            { kind: 'lastDayOfMonth' },
            { kind: 'nthWeekday', ordinal: 1, weekday: 3 },
          ],
        },
        blocks: [
          new TemplateTimeBlock({
            props: {
              churchId,
              templateId,
              label: 'Vigília',
              startTime: parseTimeOfDay({ value: '22:00' }),
              endTime: parseTimeOfDay({ value: '23:30' }),
              order: 0,
            },
            id: blockAId,
          }),
        ],
      },
      id: templateId,
    });

    // A Cycle across a month boundary: June's last day and July's 1st Wednesday.
    const plans = generator.generate({
      cycle: createCycle({ startDate: '2026-06-20', endDate: '2026-07-14' }),
      templates: [monthly],
      existingEvents: [],
      existingFingerprints: [],
      timeZone: 'America/Sao_Paulo',
    }) as GeneratedCycleCreateEventPlan[];

    // 22:00 in São Paulo is 01:00 UTC the next day; the CalendarDay stays local.
    expect(plans.map((plan) => [plan.start, plan.end])).toEqual([
      ['2026-07-01T01:00:00.000Z', '2026-07-01T02:30:00.000Z'],
      ['2026-07-02T01:00:00.000Z', '2026-07-02T02:30:00.000Z'],
    ]);
  });

  it('creates a new event plan for every matching weekday with event time blocks for each template block', () => {
    const plans = generator.generate({
      cycle: createCycle(),
      templates: [createTemplate()],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    expect(plans).toHaveLength(2);
    const [first, second] = plans as GeneratedCycleCreateEventPlan[];

    expect(first?.kind).toBe('create_event');
    expect(first?.sourceTemplateId).toBe(templateId);
    expect(first?.title).toBe('Wednesday Service');
    expect(first?.start).toEqual(
      parseInstant({ value: '2026-07-01T09:00:00.000Z' }),
    );
    expect(first?.end).toEqual(
      parseInstant({ value: '2026-07-01T11:00:00.000Z' }),
    );
    expect(first?.eventTimeBlocks).toHaveLength(2);
    expect(first?.eventTimeBlocks[0]).toMatchObject({
      sourceTemplateTimeBlockId: blockAId,
      label: 'Gathering',
      startTime: parseInstant({ value: '2026-07-01T09:00:00.000Z' }),
      endTime: parseInstant({ value: '2026-07-01T10:00:00.000Z' }),
    });
    expect(first?.eventTimeBlocks[1]).toMatchObject({
      sourceTemplateTimeBlockId: blockBId,
      label: 'Service',
      startTime: parseInstant({ value: '2026-07-01T10:00:00.000Z' }),
      endTime: parseInstant({ value: '2026-07-01T11:00:00.000Z' }),
    });

    expect(second?.kind).toBe('create_event');
    expect(second?.start).toEqual(
      parseInstant({ value: '2026-07-08T09:00:00.000Z' }),
    );
    expect(second?.end).toEqual(
      parseInstant({ value: '2026-07-08T11:00:00.000Z' }),
    );
  });

  it('appends event time blocks to an existing event for the same date and template instead of creating a new one', () => {
    const existingEvents: ExistingGeneratedEvent[] = [
      {
        eventId: 'existing-event-1' as EventId,
        eventDate: parseCalendarDay({ value: '2026-07-01' }),
        sourceTemplateId: templateId,
      },
    ];

    const plans = generator.generate({
      cycle: createCycle(),
      templates: [createTemplate()],
      existingEvents,
      existingFingerprints: [],
      timeZone,
    });

    expect(plans).toHaveLength(2);
    const appended = plans[0] as GeneratedCycleAppendEventTimeBlockPlan;
    expect(appended.kind).toBe('append_event_time_blocks');
    expect(appended.eventId).toBe('existing-event-1');
    expect(appended.eventTimeBlocks).toHaveLength(2);

    const created = plans[1] as GeneratedCycleCreateEventPlan;
    expect(created.kind).toBe('create_event');
  });

  it('ignores existing events without a sourceTemplateId when matching for append', () => {
    const existingEvents: ExistingGeneratedEvent[] = [
      {
        eventId: 'no-template-event' as EventId,
        eventDate: parseCalendarDay({ value: '2026-07-01' }),
      },
    ];

    const plans = generator.generate({
      cycle: createCycle(),
      templates: [createTemplate()],
      existingEvents,
      existingFingerprints: [],
      timeZone,
    });

    expect(plans).toHaveLength(2);
    expect(plans[0]?.kind).toBe('create_event');
  });

  it('skips blocks whose fingerprint already exists and skips the date entirely once all blocks are generated', () => {
    const existingFingerprints: ExistingGeneratedEventTimeBlockFingerprint[] = [
      {
        eventDate: parseCalendarDay({ value: '2026-07-01' }),
        sourceTemplateTimeBlockId: blockAId,
      },
      {
        eventDate: parseCalendarDay({ value: '2026-07-08' }),
        sourceTemplateTimeBlockId: blockAId,
      },
      {
        eventDate: parseCalendarDay({ value: '2026-07-08' }),
        sourceTemplateTimeBlockId: blockBId,
      },
    ];

    const plans = generator.generate({
      cycle: createCycle(),
      templates: [createTemplate()],
      existingEvents: [],
      existingFingerprints,
      timeZone,
    });

    // 2026-07-08 has both blocks already fingerprinted, so it is skipped
    // entirely (the eventTimeBlocks.length === 0 continue branch).
    expect(plans).toHaveLength(1);
    const plan = plans[0] as GeneratedCycleCreateEventPlan;
    expect(plan.eventTimeBlocks).toHaveLength(1);
    expect(plan.eventTimeBlocks[0]?.sourceTemplateTimeBlockId).toBe(blockBId);
  });

  it('resolves an overnight block onto the following CalendarDay', () => {
    const overnightBlockId =
      '33333333-3333-3333-3333-333333333333' as TemplateTimeBlockId;
    const overnightTemplateId =
      '22222222-2222-2222-2222-222222222223' as EventTemplateId;
    const overnightTemplate = new EventTemplate({
      props: {
        churchId,
        name: 'Overnight Watch',
        recurrence: { kind: 'weekly', weekdays: [3] },
        blocks: [
          new TemplateTimeBlock({
            props: {
              churchId,
              templateId: overnightTemplateId,
              label: 'Vigil',
              startTime: parseTimeOfDay({ value: '22:00' }),
              endTime: parseTimeOfDay({ value: '02:00' }),
              order: 1,
            },
            id: overnightBlockId,
          }),
        ],
      },
      id: overnightTemplateId,
    });

    const plans = generator.generate({
      cycle: createCycle(),
      templates: [overnightTemplate],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    const [first] = plans as GeneratedCycleCreateEventPlan[];
    expect(first?.eventTimeBlocks[0]).toMatchObject({
      startTime: parseInstant({ value: '2026-07-01T22:00:00.000Z' }),
      endTime: parseInstant({ value: '2026-07-02T02:00:00.000Z' }),
    });
  });

  it('returns no plans when there are no matching weekdays in the cycle', () => {
    const mondayTemplate = new EventTemplate({
      props: {
        churchId,
        name: 'Monday Group',
        recurrence: { kind: 'weekly', weekdays: [1] },
        blocks: [
          new TemplateTimeBlock({
            props: {
              churchId,
              templateId: 'no-monday-template',
              label: 'Only Block',
              startTime: parseTimeOfDay({ value: '09:00' }),
              endTime: parseTimeOfDay({ value: '10:00' }),
              order: 1,
            },
          }),
        ],
      },
    });

    // Cycle spans a single day (Wednesday 2026-07-01), no Monday inside it.
    const singleDayCycle = new Cycle({
      props: {
        churchId,
        name: 'Single day',
        startDate: parseCalendarDay({ value: '2026-07-01' }),
        endDate: parseCalendarDay({ value: '2026-07-01' }),
      },
    });

    const plans = generator.generate({
      cycle: singleDayCycle,
      templates: [mondayTemplate],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    expect(plans).toHaveLength(0);
  });

  it('includes a matching last day of the cycle', () => {
    const plans = generator.generate({
      cycle: createCycle({ endDate: '2026-07-08' }),
      templates: [createTemplate()],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    expect(
      (plans as GeneratedCycleCreateEventPlan[]).map((plan) => plan.start),
    ).toEqual([
      parseInstant({ value: '2026-07-01T09:00:00.000Z' }),
      parseInstant({ value: '2026-07-08T09:00:00.000Z' }),
    ]);
  });

  it('generates the one matching day of a one-day cycle', () => {
    const plans = generator.generate({
      cycle: createCycle({ endDate: '2026-07-01' }),
      templates: [createTemplate()],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    expect(plans).toHaveLength(1);
    expect((plans[0] as GeneratedCycleCreateEventPlan).start).toEqual(
      parseInstant({ value: '2026-07-01T09:00:00.000Z' }),
    );
  });

  it('lets an overnight block on the last day finish on the following day', () => {
    const overnightTemplate = new EventTemplate({
      props: {
        churchId,
        name: 'Vigil',
        recurrence: { kind: 'weekly', weekdays: [3] },
        blocks: [
          new TemplateTimeBlock({
            props: {
              churchId,
              templateId,
              label: 'Night watch',
              startTime: parseTimeOfDay({ value: '22:00' }),
              endTime: parseTimeOfDay({ value: '02:00' }),
              order: 1,
            },
            id: blockAId,
          }),
        ],
      },
      id: templateId,
    });

    const plans = generator.generate({
      cycle: createCycle({ endDate: '2026-07-08' }),
      templates: [overnightTemplate],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
    });

    expect((plans.at(-1) as GeneratedCycleCreateEventPlan).end).toEqual(
      parseInstant({ value: '2026-07-09T02:00:00.000Z' }),
    );
  });
});

describe('CycleEventGenerator with Template Precedence', () => {
  const winnerId = '44444444-4444-4444-4444-444444444444' as EventTemplateId;
  const winnerBlockId =
    '55555555-5555-5555-5555-555555555555' as TemplateTimeBlockId;
  const winner = {
    id: winnerId as string,
    name: 'Wednesday Prayer',
    recurrence: { kind: 'weekly', weekdays: [3] } as Recurrence,
    blocks: [
      { id: winnerBlockId as string, startTime: '10:30', endTime: '11:30' },
    ],
  };

  function plansFor(
    precedencePairs: Parameters<
      typeof generator.generate
    >[0]['precedencePairs'],
  ) {
    return generator.generate({
      cycle: createCycle({ endDate: '2026-07-01' }),
      templates: [createTemplate()],
      existingEvents: [],
      existingFingerprints: [],
      timeZone,
      precedencePairs,
    });
  }

  it('skips only the loser block overlapping the winner; its other block still happens', () => {
    const [plan] = plansFor([
      { winner, loser: createTemplate() },
    ]) as GeneratedCycleCreateEventPlan[];
    expect(plan?.eventTimeBlocks.map((block) => block.label)).toEqual([
      'Gathering',
    ]);
  });

  it('creates no Event when the loser has no block left', () => {
    const swallowing = {
      ...winner,
      blocks: [
        { id: winnerBlockId as string, startTime: '09:00', endTime: '11:00' },
      ],
    };
    expect(plansFor([{ winner: swallowing, loser: createTemplate() }])).toEqual(
      [],
    );
  });
});
