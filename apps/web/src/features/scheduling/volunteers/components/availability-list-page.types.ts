import type { CalendarDay } from '@lunalabs/time';
import type { ListAvailabilityChecks200ChecksItem as Check } from '@/infrastructure/api/churchAPI.schemas';

export interface CheckProps {
  check: Check;
}

export interface AvailabilityListPageProps {
  /** The check the volunteer just answered, acknowledged until they leave the list. */
  answeredCheckId?: string;
}

export interface CheckOnDayProps extends CheckProps {
  churchDay: CalendarDay;
}

export interface CheckTableProps {
  checks: Check[];
  churchDay: CalendarDay;
  answeredCheckId?: string;
}
