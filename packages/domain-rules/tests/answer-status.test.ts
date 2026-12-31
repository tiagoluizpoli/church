import { describe, expect, it } from 'vitest';
import { answerStatus } from '@/answer-status';

describe('answerStatus', () => {
  it('is pending while the check is not confirmed, whatever its Shifts say', () => {
    expect(
      answerStatus({
        confirmed: false,
        unavailableShiftCount: 1,
        shiftCount: 3,
      }),
    ).toBe('pending');
  });

  it('sorts a confirmed check by how many of its Shifts are unavailable', () => {
    const confirmed = (unavailableShiftCount: number) =>
      answerStatus({ confirmed: true, unavailableShiftCount, shiftCount: 3 });
    expect(confirmed(0)).toBe('available');
    expect(confirmed(1)).toBe('partial');
    expect(confirmed(3)).toBe('unavailable');
  });
});
