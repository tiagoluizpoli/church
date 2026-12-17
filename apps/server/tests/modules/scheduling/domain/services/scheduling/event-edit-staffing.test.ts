import { describe, expect, it } from 'vitest';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { EditProposal } from '@/modules/core/domain/services/planning/event-edit.types';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { StaffedEventTimeBlockDropError } from '@/modules/scheduling/domain/errors/staffed-event-time-block-drop';
import {
  assertNoStaffedDrop,
  findEditClashes,
  proposeShiftBounds,
} from '@/modules/scheduling/domain/services/scheduling/event-edit-staffing';
import type { MoveScopeAssignment } from '@/modules/scheduling/domain/services/scheduling/event-move-staffing.types';
import {
  at,
  BEFORE,
  propose,
  serviceId,
  welcomeId,
} from '@/tests/modules/core/domain/services/planning/event-edit.fixture';

/** Service kept and retimed, Welcome left out. */
const dropsWelcome: EditProposal = {
  previousEvent: { start: at(12), end: at(15) },
  proposedEvent: { start: at(13), end: at(17) },
  eventTimeBlocks: [
    {
      eventTimeBlockId: serviceId,
      label: 'Service',
      change: 'kept',
      previous: { start: at(13), end: at(15) },
      proposed: { start: at(13), end: at(17) },
    },
    {
      eventTimeBlockId: welcomeId,
      label: 'Welcome',
      change: 'dropped',
      previous: { start: at(12), end: at(13) },
      proposed: undefined,
    },
  ],
};

const assignmentOn = (
  eventTimeBlockId: EventTimeBlockId,
): MoveScopeAssignment => ({
  assignmentId: '55555555-5555-4555-8555-555555555551' as AssignmentId,
  eventTimeBlockId,
  shiftId: '66666666-6666-4666-8666-666666666661' as ShiftId,
  volunteerId: '77777777-7777-4777-8777-777777777771' as VolunteerId,
  volunteerName: 'Ana',
  ministryId: '88888888-8888-4888-8888-888888888881' as MinistryId,
  ministryName: 'Media',
  shiftStart: at(12),
  shiftEnd: at(13),
});

describe('assertNoStaffedDrop', () => {
  it('refuses dropping a staffed block', () => {
    expect(() =>
      assertNoStaffedDrop({
        proposal: dropsWelcome,
        scopeAssignments: [assignmentOn(welcomeId)],
      }),
    ).toThrow(StaffedEventTimeBlockDropError);
  });

  it('allows dropping a block whose only Assignments are on kept blocks', () => {
    expect(() =>
      assertNoStaffedDrop({
        proposal: dropsWelcome,
        scopeAssignments: [assignmentOn(serviceId)],
      }),
    ).not.toThrow();
  });
});

describe('proposeShiftBounds', () => {
  it('scales the Shift with its block, so a whole-block Shift stays whole', () => {
    expect(
      proposeShiftBounds({
        previousBlock: { start: at(13), end: at(15) },
        proposedBlock: { start: at(13), end: at(17) },
        shift: { start: at(14), end: at(15) },
        now: BEFORE,
      }),
    ).toEqual({ start: at(15), end: at(17) });
    expect(
      proposeShiftBounds({
        previousBlock: { start: at(13), end: at(15) },
        proposedBlock: { start: at(12, 30), end: at(14, 30) },
        shift: { start: at(13), end: at(15) },
        now: BEFORE,
      }),
    ).toEqual({ start: at(12, 30), end: at(14, 30) });
  });

  it('never moves a past instant: an ended Shift stays, a running one keeps its start and its end follows the rest of the block', () => {
    // Block 18–20 extended to 22 at 19:30.
    const extend = (shift: { start: number; end: number }) =>
      proposeShiftBounds({
        previousBlock: { start: at(18), end: at(20) },
        proposedBlock: { start: at(18), end: at(22) },
        shift: { start: at(shift.start), end: at(shift.end) },
        now: at(19, 30),
      });

    expect(extend({ start: 18, end: 19 })).toEqual({
      start: at(18),
      end: at(19),
    });
    expect(extend({ start: 19, end: 20 })).toEqual({
      start: at(19),
      end: at(22),
    });
    expect(extend({ start: 18, end: 20 })).toEqual({
      start: at(18),
      end: at(22),
    });
  });

  it('spreads Shifts still to come over the rest of a running block', () => {
    // At 18:30, 18:30–20 becomes 18:30–21:30: 19–20 keeps its share of it.
    expect(
      proposeShiftBounds({
        previousBlock: { start: at(18), end: at(20) },
        proposedBlock: { start: at(18), end: at(21, 30) },
        shift: { start: at(19), end: at(20) },
        now: at(18, 30),
      }),
    ).toEqual({ start: at(19, 30), end: at(21, 30) });
  });
});

const assignment = (
  id: string,
  volunteer: string,
  eventTimeBlockId: EventTimeBlockId,
  start: number,
  end: number,
): MoveScopeAssignment => ({
  assignmentId: id as AssignmentId,
  eventTimeBlockId,
  shiftId: `shift-${id}` as ShiftId,
  volunteerId: volunteer as VolunteerId,
  volunteerName: volunteer,
  ministryId: 'ministry' as MinistryId,
  ministryName: 'Media',
  shiftStart: at(start),
  shiftEnd: at(end),
});

describe('findEditClashes', () => {
  it('withdraws an Assignment whose new Shift overlaps the Volunteer’s other active Assignment', () => {
    const proposal = propose();
    const clashes = findEditClashes({
      proposal,
      scopeAssignments: [
        assignment('a1', 'ana', serviceId, 13, 15),
        assignment('a2', 'bia', serviceId, 13, 15),
      ],
      now: BEFORE,
      candidates: [
        {
          volunteerId: 'ana' as VolunteerId,
          shiftStart: at(16),
          shiftEnd: at(18),
        },
        // Touching ends are compatible.
        {
          volunteerId: 'bia' as VolunteerId,
          shiftStart: at(17),
          shiftEnd: at(18),
        },
      ],
    });

    expect(clashes).toEqual([
      {
        assignmentId: 'a1',
        eventTimeBlockId: serviceId,
        shiftId: 'shift-a1',
        volunteerId: 'ana',
        volunteerName: 'ana',
        ministryId: 'ministry',
        ministryName: 'Media',
        proposedStart: at(13),
        proposedEnd: at(17),
      },
    ]);
  });

  it('keeps the earlier of two of the Event’s own Assignments that come to overlap', () => {
    const proposal = propose({
      blocks: [
        { id: welcomeId, label: 'Welcome', start: 12, end: 14 },
        { id: serviceId, label: 'Service', start: 13, end: 17 },
      ],
    });
    const clashes = findEditClashes({
      proposal,
      scopeAssignments: [
        assignment('a1', 'ana', welcomeId, 12, 13),
        assignment('a2', 'ana', serviceId, 13, 15),
      ],
      candidates: [],
      now: BEFORE,
    });

    expect(clashes.map(({ assignmentId }) => assignmentId)).toEqual(['a2']);
  });

  it('withdraws a running Shift’s Assignment whose end follows the block into a clash, its start kept', () => {
    // At 13:30 Service 13–15 → 13–17: the rest of the block, 13:30–15, becomes
    // 13:30–17, so Ana's running 13–14 becomes 13–14:40 and Bia's 14–15 14:40–17.
    const clashes = findEditClashes({
      proposal: propose({ now: at(13, 30) }),
      scopeAssignments: [
        assignment('a1', 'ana', serviceId, 13, 14),
        assignment('a2', 'bia', serviceId, 14, 15),
      ],
      candidates: [
        {
          volunteerId: 'ana' as VolunteerId,
          shiftStart: at(14, 30),
          shiftEnd: at(16),
        },
        // Touching the new end is compatible.
        {
          volunteerId: 'bia' as VolunteerId,
          shiftStart: at(17),
          shiftEnd: at(18),
        },
      ],
      now: at(13, 30),
    });

    expect(
      clashes.map(({ assignmentId, proposedStart, proposedEnd }) => ({
        assignmentId,
        proposedStart,
        proposedEnd,
      })),
    ).toEqual([
      { assignmentId: 'a1', proposedStart: at(13), proposedEnd: at(14, 40) },
    ]);
  });
});
