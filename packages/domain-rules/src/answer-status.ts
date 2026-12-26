/**
 * Where an asked Volunteer stands across the Shifts of their AvailabilityCheck,
 * the same on the server's answers list and on the board: a check not
 * confirmed yet is pending, since nothing is known; a confirmed one is
 * available for every Shift, for some (partial), or for none (unavailable).
 */
export const ANSWER_STATUS_OPTIONS = [
  'pending',
  'available',
  'partial',
  'unavailable',
] as const;
export type AnswerStatus = (typeof ANSWER_STATUS_OPTIONS)[number];

export interface AnswerStatusInput {
  confirmed: boolean;
  unavailableShiftCount: number;
  /** Shifts the check covers: those needing a Role the Volunteer holds. */
  shiftCount: number;
}

export function answerStatus({
  confirmed,
  unavailableShiftCount,
  shiftCount,
}: AnswerStatusInput): AnswerStatus {
  if (!confirmed) return 'pending';
  if (unavailableShiftCount === 0) return 'available';
  return unavailableShiftCount >= shiftCount ? 'unavailable' : 'partial';
}
