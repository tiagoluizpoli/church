import { describe, expect, it } from 'vitest';
import { cachedHomeDashboardSchema } from '@/features/scheduling/utils/home-dashboard-cache';

/** Home's next assignment as it was stored before the arrival time existed. */
const storedNext = {
  assignmentId: 'a1',
  eventTimeBlockId: 'b1',
  shiftId: 's1',
  participationId: 'p1',
  roleId: 'r1',
  roleName: 'Recepcionista',
  sectorName: 'Porta',
  startTime: '2026-09-13T12:00:00.000Z',
  endTime: '2026-09-13T14:00:00.000Z',
  status: 'pending',
  timingState: 'upcoming',
  swapRequested: false,
  replacing: false,
  eventId: 'e1',
  eventTitle: 'Culto de domingo',
  ministryId: 'm1',
  ministryName: 'Recepção',
};

describe("Home's cached dashboard stored before the arrival time", () => {
  it('still loads, with no arrival', () => {
    const parsed = cachedHomeDashboardSchema.parse({
      nextAssignment: storedNext,
      upcomingAssignments: [storedNext],
      servingHistory: [],
      scheduledByMonth: [],
      ministryOptions: [],
    });

    expect(parsed.nextAssignment?.arrivalTime).toBeNull();
    expect(parsed.upcomingAssignments[0]?.arrivalTime).toBeNull();
  });
});
