import type { CheckShift } from '../lib/unavailable-shifts.types';
import type { useAvailabilityAnswer } from './use-availability-answer';
import type {
  GetAvailabilityCheck200,
  GetAvailabilityCheck200DaysItem,
} from '@/infrastructure/api/churchAPI.schemas';

export interface UseAvailabilityAnswerInput {
  check: GetAvailabilityCheck200;
  hasFreshDetail: boolean;
  userId: string;
  onAnswered: () => void | Promise<void>;
}

export interface SetDayUnavailableInput {
  day: GetAvailabilityCheck200DaysItem;
  unavailable: boolean;
}

/** One day with only the Shifts the draft marks unavailable. */
export interface MarkedDay {
  date: GetAvailabilityCheck200DaysItem['date'];
  shifts: CheckShift[];
}

export type AvailabilityAnswer = ReturnType<typeof useAvailabilityAnswer>;
