import type { CalendarDay } from '@lunalabs/time';
import type { ListAvailabilityChecks200ChecksItem } from '@/infrastructure/api/churchAPI.schemas';

export interface CheckDeadlineProps {
  check: ListAvailabilityChecks200ChecksItem;
  churchDay: CalendarDay;
}

export interface DeadlineCopyInput {
  date: string;
  days: number;
}
