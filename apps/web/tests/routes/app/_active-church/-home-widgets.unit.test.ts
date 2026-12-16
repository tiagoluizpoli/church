import { describe, expect, it } from 'vitest';
import {
  churchPriorities,
  lowestRank,
} from '@/features/core/home/lib/priority';
import type { ChurchPrioritiesInput } from '@/features/core/home/lib/priority.types';
import {
  checkPriorities,
  focusPriorities,
} from '@/features/scheduling/utils/home-priority';
import type {
  CheckPrioritiesInput,
  FocusPrioritiesInput,
} from '@/features/scheduling/utils/home-priority.types';

const churchDay = '2026-11-24';

function check(id: string, answerBy?: string | null) {
  return { id, ministryName: 'Kids', cycleName: 'Janeiro', answerBy };
}

const focus = {
  cycleId: 'c-jan',
  name: 'Janeiro',
  ministries: [
    { ministryId: 'm-kids', name: 'Kids', needed: 168, filled: 0 },
    { ministryId: 'm-park', name: 'Estacionamento', needed: 72, filled: 0 },
  ],
};

/** Every rung present at once; each test removes the ones above it. */
const all = {
  churchDay,
  checks: [check('late', '2026-11-20T00:00:00Z'), check('soon', '2026-11-30')],
  setupDone: false,
  focus,
  focusAvailability: { asked: 50, answered: 38 },
  withoutMinistry: 3,
};

type PriorityInput = CheckPrioritiesInput &
  FocusPrioritiesInput &
  ChurchPrioritiesInput;

/** Home's one priority from every Module's candidates, as the route's sources hand them to Core. */
function ranked(input: PriorityInput) {
  return lowestRank({
    candidates: [
      ...checkPriorities(input),
      ...churchPriorities(input),
      ...focusPriorities(input),
    ],
  });
}

const derivePriority = (input: PriorityInput) =>
  ranked(input)?.priority ?? { kind: 'calm' };

describe('Home priority across Modules', () => {
  it('is calm when no held source needs anything', () => {
    expect(derivePriority({ churchDay })).toEqual({ kind: 'calm' });
  });

  it('puts an overdue availability answer first', () => {
    expect(derivePriority(all)).toEqual({
      kind: 'check-overdue',
      check: check('late', '2026-11-20T00:00:00Z'),
    });
  });

  it('then unfinished Church setup', () => {
    expect(
      derivePriority({ ...all, checks: [check('soon', '2026-11-30')] }),
    ).toEqual({
      kind: 'setup',
    });
  });

  it('then the Ministry with the most open spots in the focus Cycle', () => {
    expect(
      derivePriority({
        ...all,
        checks: [check('soon', '2026-11-30')],
        setupDone: true,
      }),
    ).toEqual({
      kind: 'coverage-gap',
      ministryId: 'm-kids',
      ministryName: 'Kids',
      cycleId: 'c-jan',
      cycleName: 'Janeiro',
      open: 168,
      filled: 0,
      needed: 168,
    });
  });

  it('then availability still unanswered in the focus Cycle', () => {
    const covered = {
      ...focus,
      ministries: [{ ministryId: 'm', name: 'Kids', needed: 4, filled: 4 }],
    };
    expect(
      derivePriority({
        ...all,
        checks: [check('soon', '2026-11-30')],
        setupDone: true,
        focus: covered,
      }),
    ).toEqual({
      kind: 'unanswered',
      cycleName: 'Janeiro',
      count: 12,
      asked: 50,
      answered: 38,
    });
  });

  it('then the caller’s own pending answer, earliest deadline first and undated last', () => {
    expect(
      derivePriority({
        churchDay,
        checks: [
          check('undated', null),
          check('later', '2026-12-10'),
          check('soon', '2026-11-30'),
        ],
        withoutMinistry: 3,
      }),
    ).toEqual({ kind: 'check-pending', check: check('soon', '2026-11-30') });
  });

  it('keeps server order between answers due the same day', () => {
    expect(
      derivePriority({
        churchDay,
        checks: [
          check('first', '2026-12-10'),
          check('second', '2026-12-10T18:00:00Z'),
        ],
      }),
    ).toEqual({ kind: 'check-pending', check: check('first', '2026-12-10') });
  });

  it('then people without a Ministry', () => {
    expect(
      derivePriority({ churchDay, checks: [], withoutMinistry: 3 }),
    ).toEqual({
      kind: 'people-without-ministry',
      count: 3,
    });
  });

  it('keeps an answer due today as pending, not overdue', () => {
    expect(
      derivePriority({
        churchDay,
        checks: [check('today', '2026-11-24T23:00:00Z')],
      }),
    ).toEqual({
      kind: 'check-pending',
      check: check('today', '2026-11-24T23:00:00Z'),
    });
  });

  it('keeps server order between Ministries with the same gap', () => {
    const tied = {
      ...focus,
      ministries: [
        { ministryId: 'a', name: 'A', needed: 5, filled: 0 },
        { ministryId: 'b', name: 'B', needed: 5, filled: 0 },
      ],
    };
    expect(derivePriority({ churchDay, focus: tied })).toMatchObject({
      ministryId: 'a',
    });
  });
});

describe('Home priority section', () => {
  it('files each priority under the part of Home it belongs to', () => {
    const check = { id: 'c', ministryName: 'Kids', cycleName: 'Dezembro' };
    expect(ranked({ churchDay, checks: [check] })?.role).toBe('serving');
    expect(
      ranked({
        churchDay,
        focus: { cycleId: 'c', name: 'Dezembro', ministries: [] },
        focusAvailability: { asked: 2, answered: 1 },
      })?.role,
    ).toBe('scheduling');
    expect(ranked({ churchDay, setupDone: false })?.role).toBe('church');
    expect(ranked({ churchDay })).toBeNull();
  });
});
