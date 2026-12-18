import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { arrivalTime } from '@/modules/scheduling/domain/services/scheduling/arrival-time';
import { testShift } from '@/tests/test-support/scheduling-entities';

const shift = testShift({
  id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a' as ShiftId,
  startTime: parseInstant({ value: '2026-10-04T00:20:00.000Z' }),
  endTime: parseInstant({ value: '2026-10-04T02:00:00.000Z' }),
});

describe('arrivalTime', () => {
  it("is Prep time before the first Shift's start, across midnight", () => {
    expect(arrivalTime({ shift, prepMinutes: 30, firstInBlock: true })).toBe(
      '2026-10-03T23:50:00.000Z',
    );
  });

  it('is null on a later Shift', () => {
    expect(
      arrivalTime({ shift, prepMinutes: 30, firstInBlock: false }),
    ).toBeNull();
  });

  it('is null at Prep 0', () => {
    expect(
      arrivalTime({ shift, prepMinutes: 0, firstInBlock: true }),
    ).toBeNull();
  });
});
