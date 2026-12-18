import { describe, expect, it } from 'vitest';
import {
  cachedAssignmentDetailSchema,
  cachedMyScheduleSchema,
} from '@/features/scheduling/volunteers/lib/my-schedule-schemas';

/** A list line as Minha escala stored it before the arrival time existed. */
const storedLine = {
  assignmentId: 'a1',
  eventId: 'e1',
  eventTitle: 'Culto de domingo',
  shiftId: 's1',
  startTime: '2026-09-13T12:00:00.000Z',
  endTime: '2026-09-13T14:00:00.000Z',
  ministryId: 'm1',
  ministryName: 'Recepção',
  sectorName: 'Porta',
  roleId: 'r1',
  roleName: 'Recepcionista',
  status: 'pending',
  cancelled: false,
  swapRequested: false,
  replacing: false,
};

describe('Minha escala cached copies stored before the arrival time', () => {
  it('still load the list, with no arrival on its lines and next', () => {
    const parsed = cachedMyScheduleSchema.parse({
      assignments: [storedLine],
      schedules: [],
      next: storedLine,
      fetchedAt: '2026-09-01T12:00:00.000Z',
    });

    expect(parsed.assignments[0]?.arrivalTime).toBeNull();
    expect(parsed.next?.arrivalTime).toBeNull();
  });

  it('keep an arrival a newer copy stored', () => {
    const parsed = cachedMyScheduleSchema.parse({
      assignments: [{ ...storedLine, arrivalTime: '2026-09-13T11:30:00.000Z' }],
      schedules: [],
      fetchedAt: '2026-09-01T12:00:00.000Z',
    });

    expect(parsed.assignments[0]?.arrivalTime).toBe('2026-09-13T11:30:00.000Z');
  });

  it('still load the assignment detail, with no arrival', () => {
    const parsed = cachedAssignmentDetailSchema.parse({
      assignmentId: 'a1',
      eventId: 'e1',
      eventTitle: 'Culto de domingo',
      startTime: '2026-09-13T12:00:00.000Z',
      endTime: '2026-09-13T14:00:00.000Z',
      cycleId: 'c1',
      ministryId: 'm1',
      ministryName: 'Recepção',
      sectorName: 'Porta',
      roleName: 'Recepcionista',
      leaderName: null,
      roster: [],
      leftSchedule: false,
      swapRequest: null,
      replacing: null,
      fetchedAt: '2026-09-01T12:00:00.000Z',
    });

    expect(parsed.arrivalTime).toBeNull();
  });
});
