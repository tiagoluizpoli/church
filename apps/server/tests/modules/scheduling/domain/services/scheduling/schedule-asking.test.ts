import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { Cycle, type CycleState } from '@/modules/core/domain/entities/cycle';
import type { ParticipationState } from '@/modules/scheduling/domain/entities/ministry-participation';
import {
  cycleAskRefusal,
  scheduleAskingRefusal,
} from '@/modules/scheduling/domain/services/scheduling/schedule-asking';

const day = (value: string) => parseCalendarDay({ value });

function cycleIn(state: CycleState) {
  return new Cycle({
    props: {
      churchId: '11111111-1111-4111-8111-111111111111',
      name: 'September 2026',
      startDate: day('2026-09-01'),
      endDate: day('2026-09-30'),
      state,
    },
  });
}

const asking = {
  cycle: cycleIn('open'),
  churchToday: day('2026-09-30'),
  servingStates: [
    'availability_requested',
    'assigning',
  ] as ParticipationState[],
  asked: true,
};

describe('cycleAskRefusal', () => {
  it('lets an Open Cycle be asked through its last day', () => {
    expect(
      cycleAskRefusal({
        cycle: cycleIn('open'),
        churchToday: day('2026-09-30'),
      }),
    ).toBeNull();
  });

  it('refuses a Cycle past its last day before its state', () => {
    expect(
      cycleAskRefusal({
        cycle: cycleIn('draft'),
        churchToday: day('2026-10-01'),
      }),
    ).toBe('past');
  });

  it('refuses a draft or past Cycle by its state', () => {
    for (const state of ['draft', 'past'] as const) {
      expect(
        cycleAskRefusal({
          cycle: cycleIn(state),
          churchToday: day('2026-09-02'),
        }),
      ).toBe(state);
    }
  });
});

describe('scheduleAskingRefusal', () => {
  it('counts an asked Schedule still asking until it is published', () => {
    expect(scheduleAskingRefusal(asking)).toBeNull();
  });

  it('refuses a published Schedule before a missing ask record', () => {
    expect(
      scheduleAskingRefusal({
        ...asking,
        servingStates: ['published'],
        asked: false,
      }),
    ).toBe('published');
  });

  it('refuses an unasked Schedule', () => {
    expect(
      scheduleAskingRefusal({
        ...asking,
        servingStates: ['preparing'],
        asked: false,
      }),
    ).toBe('not_asked');
  });

  it('refuses an ended Cycle first', () => {
    expect(
      scheduleAskingRefusal({
        ...asking,
        servingStates: ['published'],
        churchToday: day('2026-10-01'),
      }),
    ).toBe('past');
  });
});
