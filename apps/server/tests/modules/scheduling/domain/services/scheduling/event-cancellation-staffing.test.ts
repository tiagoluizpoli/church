import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { summarizeCancellationImpact } from '@/modules/scheduling/domain/services/scheduling/event-cancellation-staffing';
import type { CancellationScopeAssignment } from '@/modules/scheduling/domain/services/scheduling/event-cancellation-staffing.types';

const at = (hour: number) =>
  parseInstant({
    value: `2026-10-18T${String(hour).padStart(2, '0')}:00:00.000Z`,
  });
const welcomeId = '33333333-3333-4333-8333-333333333331' as EventTimeBlockId;

const music = '55555555-5555-4555-8555-555555555551' as MinistryId;
const ushers = '55555555-5555-4555-8555-555555555552' as MinistryId;
const media = '55555555-5555-4555-8555-555555555553' as MinistryId;

interface RowInput {
  volunteer: string;
  ministryId: MinistryId;
  published: boolean;
  openSwapRequest?: boolean;
}

let rowNumber = 0;
const row = ({
  volunteer,
  ministryId,
  published,
  openSwapRequest = false,
}: RowInput): CancellationScopeAssignment => {
  rowNumber += 1;
  return {
    assignmentId: `assignment-${rowNumber}` as AssignmentId,
    eventTimeBlockId: welcomeId,
    shiftId: `shift-${rowNumber}` as ShiftId,
    volunteerId: volunteer as VolunteerId,
    userId: `user-${volunteer}` as UserId,
    ministryId,
    ministryName: ministryId,
    roleName: 'Usher',
    sectorName: 'Geral',
    shiftStart: at(12),
    shiftEnd: at(13),
    published,
    openSwapRequest,
  };
};

describe('summarizeCancellationImpact', () => {
  it('counts distinct published Volunteers per participating Ministry and every open request', () => {
    const impact = summarizeCancellationImpact({
      assignments: [
        row({ volunteer: 'ana', ministryId: music, published: true }),
        row({
          volunteer: 'ana',
          ministryId: music,
          published: true,
          openSwapRequest: true,
        }),
        row({ volunteer: 'ana', ministryId: ushers, published: true }),
        row({ volunteer: 'bia', ministryId: music, published: false }),
        row({ volunteer: 'caio', ministryId: ushers, published: true }),
      ],
      ministries: [
        { id: music, name: 'Music' },
        { id: ushers, name: 'Ushers' },
        { id: media, name: 'Media' },
      ],
    });

    expect(impact).toEqual({
      volunteerCount: 2,
      ministryCount: 2,
      ministries: [
        { ministryId: music, ministryName: 'Music', volunteerCount: 1 },
        { ministryId: ushers, ministryName: 'Ushers', volunteerCount: 2 },
        { ministryId: media, ministryName: 'Media', volunteerCount: 0 },
      ],
      openSwapRequestCount: 1,
    });
  });
});
