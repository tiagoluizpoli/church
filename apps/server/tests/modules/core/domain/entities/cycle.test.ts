import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { Cycle } from '@/modules/core/domain/entities/cycle';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import { InvalidDateRangeError } from '@/modules/core/domain/errors/invalid-date-range';

function createCycle() {
  return new Cycle({
    props: {
      churchId: '11111111-1111-1111-1111-111111111111',
      name: 'July 2026',
      startDate: parseCalendarDay({ value: '2026-07-01' }),
      endDate: parseCalendarDay({ value: '2026-07-31' }),
    },
    id: '22222222-2222-2222-2222-222222222222',
  });
}

describe('Cycle', () => {
  it('defaults new cycles to draft', () => {
    const cycle = createCycle();

    expect(cycle.state).toBe('draft');
    expect(cycle.churchId).toBe('11111111-1111-1111-1111-111111111111');
    expect(cycle.name).toBe('July 2026');
  });

  it('accepts an explicit initial state', () => {
    const cycle = new Cycle({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111',
        name: 'Pre-open',
        startDate: parseCalendarDay({ value: '2026-07-01' }),
        endDate: parseCalendarDay({ value: '2026-07-31' }),
        state: 'open',
      },
    });

    expect(cycle.state).toBe('open');
  });

  it('accepts a one-day cycle whose start and end are the same day', () => {
    const cycle = new Cycle({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111',
        name: 'Retreat day',
        startDate: parseCalendarDay({ value: '2026-07-01' }),
        endDate: parseCalendarDay({ value: '2026-07-01' }),
      },
    });

    expect(cycle.endDate).toBe('2026-07-01');
  });

  it('rejects an end date before the start date', () => {
    expect(
      () =>
        new Cycle({
          props: {
            churchId: '11111111-1111-1111-1111-111111111111',
            name: 'Broken',
            startDate: parseCalendarDay({ value: '2026-07-02' }),
            endDate: parseCalendarDay({ value: '2026-07-01' }),
          },
        }),
    ).toThrow(InvalidDateRangeError);
  });

  it('opens from draft to open', () => {
    const cycle = createCycle();

    expect(cycle.hasBeenOpened).toBe(false);

    cycle.open();

    expect(cycle.state).toBe('open');
    expect(cycle.hasBeenOpened).toBe(true);
  });

  it('rejects opening once no longer draft', () => {
    const opened = createCycle();
    opened.open();

    expect(() => opened.open()).toThrow(IllegalStateTransitionError);

    const past = createCycle();
    past.markPast();

    expect(() => past.open()).toThrow(IllegalStateTransitionError);
  });

  it('marks draft and open cycles past', () => {
    const draft = createCycle();
    draft.markPast();
    expect(draft.state).toBe('past');
    expect(draft.hasBeenOpened).toBe(false);

    const opened = createCycle();
    opened.open();
    opened.markPast();
    expect(opened.state).toBe('past');
    expect(opened.hasBeenOpened).toBe(true);
  });

  it('rejects marking an already past cycle past', () => {
    const past = createCycle();
    past.markPast();

    expect(() => past.markPast()).toThrow(IllegalStateTransitionError);
  });

  it('contains both boundary days by church-local date', () => {
    const cycle = createCycle();

    // 2026-07-01T00:30:00-03:00 is church-local July 1, the first day.
    expect(
      cycle.containsDate({
        instant: parseInstant({ value: '2026-07-01T03:30:00.000Z' }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(true);

    // 2026-07-31T23:30:00-03:00 is church-local July 31, the last day, while
    // UTC already reads August 1.
    expect(
      cycle.containsDate({
        instant: parseInstant({ value: '2026-08-01T02:30:00.000Z' }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(true);

    // 2026-08-01T00:30:00-03:00 is church-local August 1, the day after.
    expect(
      cycle.containsDate({
        instant: parseInstant({ value: '2026-08-01T03:30:00.000Z' }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(false);

    // 2026-06-30T23:30:00-03:00 is church-local June 30, the day before.
    expect(
      cycle.containsDate({
        instant: parseInstant({ value: '2026-07-01T02:30:00.000Z' }),
        timeZone: 'America/Sao_Paulo',
      }),
    ).toBe(false);
  });
});
