import type { ScheduleFilters } from '@/features/scheduling/hooks/use-schedule.types';
import type { ListSchedules200Options } from '@/infrastructure/api/churchAPI.schemas';

export interface FilterBarProps {
  filters: ScheduleFilters;
  options?: ListSchedules200Options;
  onChange: (filters: ScheduleFilters) => void;
}

export interface SchedulesListPageProps {
  filters: ScheduleFilters;
  onFiltersChange: (filters: ScheduleFilters) => void;
}
