import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { findMoveClashes } from '@/modules/scheduling/domain/services/scheduling/event-move-staffing';

const at = (day: string, hour: number) =>
  parseInstant({
    value: `2026-10-${day}T${String(hour).padStart(2, '0')}:00:00.000Z`,
  });
const welcomeId = '33333333-3333-4333-8333-333333333331' as EventTimeBlockId;

describe('findMoveClashes', () => {
  const volunteerId = 'v1' as VolunteerId;
  const scopeAssignments = [
    {
      assignmentId: 'a1' as AssignmentId,
      eventTimeBlockId: welcomeId,
      shiftId: 's1' as ShiftId,
      volunteerId,
      volunteerName: 'Ana',
      ministryId: 'm1' as MinistryId,
      ministryName: 'Music',
      shiftStart: at('18', 12),
      shiftEnd: at('18', 13),
    },
  ];
  const deltaMs = 2 * 24 * 3_600_000;

  it('clashes on strict overlap and allows touching ends', () => {
    const overlapping = findMoveClashes({
      deltaMs,
      scopeAssignments,
      candidates: [
        { volunteerId, shiftStart: at('20', 12), shiftEnd: at('20', 14) },
      ],
    });
    const touching = findMoveClashes({
      deltaMs,
      scopeAssignments,
      candidates: [
        { volunteerId, shiftStart: at('20', 11), shiftEnd: at('20', 12) },
        { volunteerId, shiftStart: at('20', 13), shiftEnd: at('20', 14) },
      ],
    });

    expect(overlapping).toHaveLength(1);
    expect(overlapping[0]).toMatchObject({
      proposedStart: at('20', 12),
      proposedEnd: at('20', 13),
    });
    expect(touching).toEqual([]);
  });

  it('ignores another Volunteer', () => {
    expect(
      findMoveClashes({
        deltaMs,
        scopeAssignments,
        candidates: [
          {
            volunteerId: 'v2' as VolunteerId,
            shiftStart: at('20', 12),
            shiftEnd: at('20', 14),
          },
        ],
      }),
    ).toEqual([]);
  });
});
