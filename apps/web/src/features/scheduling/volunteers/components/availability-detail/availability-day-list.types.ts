import type { ReactNode } from 'react';
import type { AvailabilityAnswer } from '@/features/scheduling/volunteers/hooks/use-availability-answer';
import type { GetAvailabilityCheck200DaysItem } from '@/infrastructure/api/churchAPI.schemas';

export type CheckDay = GetAvailabilityCheck200DaysItem;

export interface AvailabilityDayListProps {
  answer: AvailabilityAnswer;
  idPrefix: string;
}

export interface DayGridProps {
  entries: CheckDay[];
  answer: AvailabilityAnswer;
  idPrefix: string;
}

export interface DayFoldProps {
  summary: string;
  children: ReactNode;
}
