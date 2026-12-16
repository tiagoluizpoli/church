import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type {
  AssignmentId,
  EventTimeBlockId,
  MinistryId,
  ShiftId,
  VolunteerId,
} from '@/domain/branded-ids';
import { StaffedEventTimeBlockDropError } from '@/domain/errors/staffed-event-time-block-drop';
import type { EditProposal } from '@/domain/services/planning/event-edit.types';
import { assertNoStaffedDrop } from '@/domain/services/scheduling/event-edit-staffing';
import type { MoveScopeAssignment } from '@/domain/services/scheduling/event-move-staffing.types';

const at = (hour: number) =>
  parseInstant({
    value: `2026-10-18T${String(hour).padStart(2, '0')}:00:00.000Z`,
  });
const welcomeId = '33333333-3333-4333-8333-333333333331' as EventTimeBlockId;
const serviceId = '33333333-3333-4333-8333-333333333332' as EventTimeBlockId;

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
