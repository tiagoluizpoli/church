import type { MinistryScheduleFilters } from '../lib/ministry-schedule-filters.types';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';

export interface MinistryScheduleFilterBarProps {
  filters: MinistryScheduleFilters;
  options: GetMinistrySchedule200['options'];
  timeZone: string;
  /** Offline only the whole stored schedule exists, so the filters wait. */
  disabled: boolean;
  onChange: (filters: MinistryScheduleFilters) => void;
}
