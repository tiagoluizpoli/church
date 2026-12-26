import { describe, expect, it } from 'vitest';
import type {
  CycleBuilderData,
  CycleBuilderEligibleVolunteerSummary,
  CycleBuilderShiftSummary,
} from '@/features/scheduling/hooks/use-cycle-builder';
import { pool } from '@/features/scheduling/utils/builder/cycle-builder-pool.utils';

type AnswerState = CycleBuilderEligibleVolunteerSummary['answerState'];

function makeShift(
  shiftId: string,
  answerState: AnswerState,
): CycleBuilderShiftSummary {
  return {
    shiftId,
    eventTimeBlockId: 'event-time-block-1',
    startTime: '2027-01-04T12:00:00.000Z',
    endTime: '2027-01-04T13:00:00.000Z',
    cancelled: false,
    peopleNeeded: 1,
    assignedCount: 0,
    requirements: [],
    assignments: [],
    eligibleVolunteerCount: 1,
    eligibleVolunteers: [
      {
        volunteerId: 'ana',
        volunteerName: 'Ana',
        answerState,
        conflict: null,
        qualifiedRoleIds: [],
        ministryAccessLevel: 'volunteer',
      },
    ],
  };
}

function makeData(shifts: CycleBuilderShiftSummary[]): CycleBuilderData {
  return {
    roles: [],
    assignments: [],
    events: [
      {
        participationId: 'participation-1',
        state: 'assigning',
        eventId: 'event-1',
        title: 'Culto',
        start: '2027-01-04T03:00:00.000Z',
        end: '2027-01-05T02:59:59.999Z',
        status: 'draft',
        fillRatio: 0,
        peopleNeeded: shifts.length,
        assignedCount: 0,
        eventTimeBlockCount: 1,
        eventTimeBlocks: [
          {
            eventTimeBlockId: 'event-time-block-1',
            startTime: '2027-01-04T12:00:00.000Z',
            endTime: '2027-01-04T15:00:00.000Z',
            cancelled: false,
            included: true,
            peopleNeeded: shifts.length,
            assignedCount: 0,
            shiftCount: shifts.length,
            shifts,
          },
        ],
      },
    ],
  };
}

function statusOf(
  answers: AnswerState[],
  selected?: number,
): string | undefined {
  const shifts = answers.map((answer, index) =>
    makeShift(`shift-${index}`, answer),
  );
  const shift = selected == null ? undefined : shifts[selected];
  const [ana] = pool({ data: makeData(shifts), shift, timeZone: 'UTC' });
  return ana?.status;
}

describe('pool availability with no Shift selected', () => {
  it('shows partial for a volunteer available on one Shift and unavailable on another', () => {
    expect(statusOf(['available', 'unavailable'])).toBe('partial');
    expect(statusOf(['unavailable', 'available'])).toBe('partial');
  });

  it('shows available when the volunteer is available on every Shift', () => {
    expect(statusOf(['available', 'available'])).toBe('available');
  });

  it('shows unavailable when the volunteer is unavailable on every Shift', () => {
    expect(statusOf(['unavailable', 'unavailable'])).toBe('unavailable');
  });

  it('shows unanswered while any Shift is unanswered, as the server says pending', () => {
    expect(statusOf(['unanswered', 'available'])).toBe('unanswered');
    expect(statusOf(['unanswered', 'unavailable'])).toBe('unanswered');
    expect(statusOf(['unavailable', 'unanswered'])).toBe('unanswered');
  });

  it('shows not asked without a check, and leaves Shifts not asked out of the count', () => {
    expect(statusOf(['not_asked', 'not_asked'])).toBe('not_asked');
    expect(statusOf(['not_asked', 'available'])).toBe('available');
    expect(statusOf(['not_asked', 'unavailable'])).toBe('unavailable');
  });
});

describe('pool availability with a Shift selected', () => {
  it("shows that Shift's own answer", () => {
    expect(statusOf(['available', 'unavailable'], 0)).toBe('available');
    expect(statusOf(['available', 'unavailable'], 1)).toBe('unavailable');
  });
});

describe('pool Role names', () => {
  it("lists a volunteer's Roles in the Cycle's Role order and drops unknown ids", () => {
    const shift = makeShift('shift-0', 'available');
    const [ana] = shift.eligibleVolunteers;
    if (!ana) throw new Error('fixture has no volunteer');
    ana.qualifiedRoleIds = ['role-audio', 'role-gone', 'role-vocal'];
    const data = {
      ...makeData([shift]),
      // Deliberately not by name: the pool must keep the Roles list's order
      // (the server's) over the qualifications' order or a sort of its own.
      roles: [
        { id: 'role-vocal', name: 'Vocal' },
        { id: 'role-baixo', name: 'baixo' },
        { id: 'role-audio', name: 'Áudio' },
      ],
    };
    const [volunteer] = pool({ data, timeZone: 'UTC' });
    expect(volunteer?.qualifiedRoleNames).toEqual(['Vocal', 'Áudio']);
  });
});

describe('pool photos', () => {
  it('carries each Volunteer’s photo address onto the rail row', () => {
    const shift = makeShift('shift-1', 'available');
    const [ana] = shift.eligibleVolunteers;
    if (!ana) throw new Error('fixture has no volunteer');
    ana.photoUrl = 'https://storage.test/ana.webp';

    const [row] = pool({ data: makeData([shift]), timeZone: 'UTC' });

    expect(row?.photoUrl).toBe('https://storage.test/ana.webp');
  });
});
