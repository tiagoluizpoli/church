import { overwriteGetLocale } from '@church/i18n/runtime';
import {
  fromTimeColumn,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  CycleFormState,
  SelectedCycle,
  TemplateFormState,
  TemplateRecurrence,
  TemplateTimeBlockDraft,
} from '@/features/core/calendar/components/planning-admin/planning-admin.types';
import {
  canCreateCycle,
  canEditEvent,
  canOpenEvent,
  canSaveTemplate,
  conflictingCyclesOf,
  cycleIsReadOnly,
  describeTemplateTimeBlockSpan,
  eventSpanLabel,
  eventStatusBadgeVariant,
  formatReviewWindow,
  groupRowsByWeek,
  isNotFoundError,
  stateBadgeProps,
  suggestCycleName,
  templateBlockErrors,
  toTemplateRequestBlocks,
  toTemplateRequestBody,
} from '@/features/core/calendar/components/planning-admin/planning-admin.utils';

function makeCycle(overrides: Partial<SelectedCycle> = {}): SelectedCycle {
  return {
    id: 'cycle-1',
    churchId: 'church-1',
    name: 'Sunday cycle',
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    state: 'draft',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCycleForm(
  overrides: Partial<CycleFormState> = {},
): CycleFormState {
  return {
    name: 'Sunday cycle',
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    ...overrides,
  };
}

function makeTemplateTimeBlock(
  overrides: Partial<TemplateTimeBlockDraft> = {},
): TemplateTimeBlockDraft {
  return {
    key: 'template-time-block-1',
    label: 'Welcome',
    startTime: fromTimeColumn({ value: '09:00:00' }),
    endTime: fromTimeColumn({ value: '09:30:00' }),
    isPublic: false,
    place: '',
    placeAddressId: null,
    ...overrides,
  };
}

function makeTemplateForm(
  overrides: Partial<TemplateFormState> = {},
): TemplateFormState {
  return {
    name: 'Sunday',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [makeTemplateTimeBlock()],
    ...overrides,
  };
}

describe('canCreateCycle', () => {
  it('allows a complete form whose start precedes its end', () => {
    expect(canCreateCycle({ cycleForm: makeCycleForm() })).toBe(true);
  });

  it('rejects a blank name', () => {
    expect(canCreateCycle({ cycleForm: makeCycleForm({ name: '  ' }) })).toBe(
      false,
    );
  });

  it('rejects a missing start or end date', () => {
    expect(
      canCreateCycle({ cycleForm: makeCycleForm({ startDate: '' }) }),
    ).toBe(false);
    expect(canCreateCycle({ cycleForm: makeCycleForm({ endDate: '' }) })).toBe(
      false,
    );
  });

  it('rejects an end date before the start date', () => {
    expect(
      canCreateCycle({
        cycleForm: makeCycleForm({
          startDate: '2027-01-31',
          endDate: '2027-01-30',
        }),
      }),
    ).toBe(false);
  });

  it('allows a one-day Cycle whose start and end are the same day', () => {
    expect(
      canCreateCycle({
        cycleForm: makeCycleForm({
          startDate: '2027-01-01',
          endDate: '2027-01-01',
        }),
      }),
    ).toBe(true);
  });
});

describe('canCreateCycle name rules', () => {
  it('accepts 255 characters after trimming and refuses 256', () => {
    expect(
      canCreateCycle({
        cycleForm: makeCycleForm({ name: `  ${'a'.repeat(255)}  ` }),
      }),
    ).toBe(true);
    expect(
      canCreateCycle({ cycleForm: makeCycleForm({ name: 'a'.repeat(256) }) }),
    ).toBe(false);
  });
});

describe('suggestCycleName', () => {
  it('names the start month and year in the locale', () => {
    expect(suggestCycleName({ startDate: '2026-10-12', locale: 'en' })).toBe(
      'October 2026',
    );
    expect(suggestCycleName({ startDate: '2026-10-12', locale: 'pt-BR' })).toBe(
      'Outubro 2026',
    );
  });

  it('suggests nothing until a start date is chosen', () => {
    expect(suggestCycleName({ startDate: '', locale: 'en' })).toBe('');
  });
});

describe('conflictingCyclesOf', () => {
  const conflict = {
    id: 'cycle-2',
    name: 'October',
    startDate: '2026-10-01',
    endDate: '2026-10-31',
  };

  it('reads the Cycles named by a 409 envelope', () => {
    const error = new AxiosError('conflict');
    error.response = {
      status: 409,
      data: { error: 'OVERLAPPING_CYCLE', conflictingCycles: [conflict] },
    } as AxiosResponse;

    expect(conflictingCyclesOf({ error })).toEqual([conflict]);
  });

  it('finds none in any other failure', () => {
    expect(conflictingCyclesOf({ error: new Error('boom') })).toEqual([]);
  });
});

describe('isNotFoundError', () => {
  function failure(status: number, data: unknown) {
    const error = new AxiosError('failed');
    error.response = { status, data } as AxiosResponse;
    return error;
  }

  it('reads a 404 and a malformed id refused with 422 as not found', () => {
    expect(isNotFoundError({ error: failure(404, {}) })).toBe(true);
    expect(
      isNotFoundError({
        error: failure(422, { error: 'VALIDATION_ERROR', issues: [] }),
      }),
    ).toBe(true);
  });

  it('reads any other failure as a retryable error', () => {
    expect(isNotFoundError({ error: failure(500, {}) })).toBe(false);
    expect(isNotFoundError({ error: new Error('offline') })).toBe(false);
  });
});

describe('canSaveTemplate', () => {
  it('allows a named template whose blocks are all fully filled', () => {
    expect(canSaveTemplate({ templateForm: makeTemplateForm() })).toBe(true);
  });

  it('rejects a blank name', () => {
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({ name: '  ' }),
      }),
    ).toBe(false);
  });

  it('rejects a template with no blocks', () => {
    expect(
      canSaveTemplate({ templateForm: makeTemplateForm({ blocks: [] }) }),
    ).toBe(false);
  });

  it('rejects a block missing its label or either time', () => {
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [makeTemplateTimeBlock({ label: '' })],
        }),
      }),
    ).toBe(false);
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [makeTemplateTimeBlock({ startTime: null })],
        }),
      }),
    ).toBe(false);
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [makeTemplateTimeBlock({ endTime: null })],
        }),
      }),
    ).toBe(false);
  });

  it('allows an overnight block whose end time is earlier than its start time', () => {
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [
            makeTemplateTimeBlock({
              startTime: fromTimeColumn({ value: '22:00:00' }),
              endTime: fromTimeColumn({ value: '06:00:00' }),
            }),
          ],
        }),
      }),
    ).toBe(true);
  });

  it('rejects a zero-length block whose start equals its end (ADR-0003)', () => {
    const time = fromTimeColumn({ value: '09:00:00' });
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [makeTemplateTimeBlock({ startTime: time, endTime: time })],
        }),
      }),
    ).toBe(false);
  });
});

describe('eventSpanLabel', () => {
  const timeZone = 'America/Sao_Paulo';

  it('labels a Sao Paulo single day hourly', () => {
    expect(
      eventSpanLabel({
        start: '2026-06-28T03:00:00.000Z',
        end: '2026-06-29T02:59:59.999Z',
        timeZone,
      }),
    ).toBe('hourly');
  });

  it('labels a Sao Paulo evening event hourly', () => {
    expect(
      eventSpanLabel({
        start: '2026-06-28T23:00:00.000Z',
        end: '2026-06-29T02:00:00.000Z',
        timeZone,
      }),
    ).toBe('hourly');
  });

  it('labels a two-day span day_based', () => {
    expect(
      eventSpanLabel({
        start: '2026-06-28T03:00:00.000Z',
        end: '2026-06-30T02:59:59.999Z',
        timeZone,
      }),
    ).toBe('day_based');
  });
});

describe('describeTemplateTimeBlockSpan', () => {
  it('describes a same-day block by its duration', () => {
    expect(
      describeTemplateTimeBlockSpan({
        startTime: fromTimeColumn({ value: '09:00:00' }),
        endTime: fromTimeColumn({ value: '09:30:00' }),
      }),
    ).toBe('Dura 30 min');
  });

  it('marks an overnight block as ending the next day (ADR-0003)', () => {
    expect(
      describeTemplateTimeBlockSpan({
        startTime: fromTimeColumn({ value: '22:00:00' }),
        endTime: fromTimeColumn({ value: '02:00:00' }),
      }),
    ).toBe('Dura 4 h · termina no dia seguinte');
  });
});

describe('cycleIsReadOnly', () => {
  it('is true for an open or past cycle and false for a draft or none', () => {
    expect(cycleIsReadOnly({ cycle: makeCycle({ state: 'open' }) })).toBe(true);
    expect(cycleIsReadOnly({ cycle: makeCycle({ state: 'past' }) })).toBe(true);
    expect(cycleIsReadOnly({ cycle: makeCycle({ state: 'draft' }) })).toBe(
      false,
    );
    expect(cycleIsReadOnly({ cycle: null })).toBe(false);
    expect(cycleIsReadOnly({ cycle: undefined })).toBe(false);
  });
});

describe('groupRowsByWeek', () => {
  const row = (
    eventId: string,
    start: string,
    end: string,
    title = eventId,
  ) => ({
    eventId,
    title,
    start,
    end,
    status: 'scheduled' as const,
    isHidden: false,
    eventTimeBlocks: [],
  });

  it("groups by the Sunday-first Church week of the start day, keeping the rows' order", () => {
    const weeks = groupRowsByWeek({
      timeZone: 'America/Sao_Paulo',
      rows: [
        row('sunday', '2026-10-11T13:00:00Z', '2026-10-11T15:00:00Z'),
        row('saturday', '2026-10-17T13:00:00Z', '2026-10-17T15:00:00Z'),
        row('next-sunday', '2026-10-18T13:00:00Z', '2026-10-18T15:00:00Z'),
      ],
    });

    expect(
      weeks.map(({ weekStart, weekEnd, rows }) => [
        weekStart,
        weekEnd,
        rows.map((r) => r.eventId),
      ]),
    ).toEqual([
      ['2026-10-11', '2026-10-17', ['sunday', 'saturday']],
      ['2026-10-18', '2026-10-24', ['next-sunday']],
    ]);
  });

  it('uses the Church day, not the UTC day, and shows a multi-day Event once in its start week', () => {
    // 22:00 Saturday in Sao Paulo is already Sunday in UTC; it ends the next week.
    const weeks = groupRowsByWeek({
      timeZone: 'America/Sao_Paulo',
      rows: [row('retreat', '2026-10-18T01:00:00Z', '2026-10-21T20:00:00Z')],
    });

    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({
      weekStart: '2026-10-11',
      rows: [expect.objectContaining({ eventId: 'retreat' })],
    });
  });
});

describe('stateBadgeProps', () => {
  it('marks a Draft with the needs-attention amber and keeps settled states neutral', () => {
    expect(stateBadgeProps({ state: 'draft' })).toEqual({
      variant: 'outline',
      className:
        'border-amber-600/40 bg-amber-500/8 text-amber-700 dark:text-amber-300',
    });
    expect(stateBadgeProps({ state: 'open' })).toEqual({
      variant: 'secondary',
    });
    expect(stateBadgeProps({ state: 'past' })).toEqual({ variant: 'outline' });
  });
});

describe('eventStatusBadgeVariant', () => {
  it('maps each event status to its badge variant', () => {
    expect(eventStatusBadgeVariant({ status: 'scheduled' })).toBe('secondary');
    expect(eventStatusBadgeVariant({ status: 'cancelled' })).toBe(
      'destructive',
    );
    expect(eventStatusBadgeVariant({ status: 'draft' })).toBe('secondary');
  });
});

describe('templateBlockErrors', () => {
  it('flags case-insensitive duplicate labels and equal endpoints by row key', () => {
    const errors = templateBlockErrors({
      blocks: [
        makeTemplateTimeBlock({ key: 'a', label: 'Welcome' }),
        makeTemplateTimeBlock({ key: 'b', label: ' welcome ' }),
        makeTemplateTimeBlock({
          key: 'c',
          label: 'Same',
          endTime: fromTimeColumn({ value: '09:00:00' }),
        }),
        makeTemplateTimeBlock({ key: 'd', label: '' }),
        makeTemplateTimeBlock({ key: 'e', label: '' }),
      ],
    });

    expect([...errors.duplicateLabelKeys].sort()).toEqual(['a', 'b']);
    expect([...errors.equalTimeKeys]).toEqual(['c']);
  });

  it('keeps a template with duplicate labels from being saved', () => {
    expect(
      canSaveTemplate({
        templateForm: makeTemplateForm({
          blocks: [
            makeTemplateTimeBlock({ key: 'a', label: 'Same' }),
            makeTemplateTimeBlock({ key: 'b', label: 'same' }),
          ],
        }),
      }),
    ).toBe(false);
  });
});

describe('toTemplateRequestBlocks', () => {
  it('trims labels, sends no order, and sends an id only for persisted blocks', () => {
    expect(
      toTemplateRequestBlocks({
        blocks: [
          makeTemplateTimeBlock({
            key: 'row-1',
            label: ' New ',
            isPublic: true,
            place: ' Hall ',
          }),
          makeTemplateTimeBlock({
            key: 'row-2',
            persistedId: 'stored-id',
            label: 'Kept',
          }),
        ],
      }),
    ).toEqual([
      {
        label: 'New',
        startTime: '09:00',
        endTime: '09:30',
        isPublic: true,
        place: 'Hall',
        placeAddressId: null,
      },
      {
        id: 'stored-id',
        label: 'Kept',
        startTime: '09:00',
        endTime: '09:30',
        isPublic: false,
        place: '',
        placeAddressId: null,
      },
    ]);
  });
});

describe('Recurrence in the template request', () => {
  const monthly: TemplateRecurrence = {
    kind: 'monthly',
    entries: [{ kind: 'dayOfMonth', day: 15 }],
  };

  it('sends a loaded monthly Recurrence back unchanged', () => {
    expect(
      toTemplateRequestBody({ form: makeTemplateForm({ recurrence: monthly }) })
        .recurrence,
    ).toEqual(monthly);
  });
});

describe('canEditEvent', () => {
  const sunday = {
    cycleState: 'open',
    eventStatus: 'scheduled',
    end: '2026-08-02T11:00:00Z',
  };
  afterEach(() => resetClock());

  it.each([
    ['before it starts', '2026-08-01T09:00:00Z', true],
    ['while it runs', '2026-08-02T10:00:00Z', true],
    ['once it has ended', '2026-08-02T11:00:00Z', false],
  ])('%s', (_when, instant, expected) => {
    setTestClock({ instant: parseInstant({ value: instant }) });

    expect(canEditEvent(sunday)).toBe(expected);
  });

  it.each([
    [{ cycleState: 'draft' }],
    [{ cycleState: 'past' }],
    [{ eventStatus: 'cancelled' }],
  ])('is closed outside a scheduled Event of an Open Cycle: %o', (override) => {
    setTestClock({ instant: parseInstant({ value: '2026-08-01T09:00:00Z' }) });

    expect(canEditEvent({ ...sunday, ...override })).toBe(false);
  });
});

describe('formatReviewWindow', () => {
  const timeZone = 'America/Sao_Paulo';
  const cycleStart = '2027-01-01';
  // Sunday 3 Jan 2027, 08:00–20:30 in São Paulo (UTC-3).
  const eventStart = '2027-01-03T11:00:00Z';
  const window = (input: { start: string; end: string; eventStart?: string }) =>
    formatReviewWindow({ ...input, cycleStart, timeZone });

  afterEach(() => overwriteGetLocale(() => 'pt-BR'));

  it('names the weekday on an Event, without the year of its Cycle', () => {
    expect(window({ start: eventStart, end: '2027-01-03T23:30:00Z' })).toBe(
      'dom., 03/01 · 08:00 – 20:30',
    );
  });

  it('follows the English order', () => {
    overwriteGetLocale(() => 'en');
    expect(window({ start: eventStart, end: '2027-01-03T23:30:00Z' })).toBe(
      'Sun, 01/03 · 08:00 – 20:30',
    );
  });

  it.each([
    [
      'on the Event day: hours only',
      '2027-01-03T11:00:00Z',
      '2027-01-03T12:00:00Z',
      '08:00 – 09:00',
    ],
    [
      'on another day than the Event starts',
      '2027-01-04T12:00:00Z',
      '2027-01-04T13:00:00Z',
      'seg., 04/01 · 09:00 – 10:00',
    ],
    [
      'past midnight',
      '2027-01-04T01:00:00Z',
      '2027-01-04T05:00:00Z',
      'dom., 03/01 · 22:00 – seg., 04/01 · 02:00',
    ],
    [
      'over several days',
      '2027-01-03T11:00:00Z',
      '2027-01-05T15:00:00Z',
      'dom., 03/01 · 08:00 – ter., 05/01 · 12:00',
    ],
  ])('writes a Horário %s', (_case, start, end, expected) => {
    expect(window({ start, end, eventStart })).toBe(expected);
  });

  it('shows the year of a day outside the Cycle’s year', () => {
    expect(
      window({
        start: '2026-12-31T22:00:00Z',
        end: '2027-01-01T13:00:00Z',
      }),
    ).toBe('qui., 31/12/2026 · 19:00 – sex., 01/01 · 10:00');
  });
});

describe('canOpenEvent', () => {
  it.each([
    ['draft', 'draft', true],
    ['open', 'scheduled', true],
    ['open', 'cancelled', false],
    ['past', 'scheduled', false],
  ] as const)('%s Cycle, %s Event: %s', (cycleState, eventStatus, expected) => {
    expect(canOpenEvent({ cycleState, eventStatus })).toBe(expected);
  });
});
