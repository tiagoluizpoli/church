import type {
  GroupLevel,
  MyScheduleFilters,
} from '../lib/my-schedule-filters.types';
import type { CachedMySchedule } from '../lib/my-schedule-schemas';
import type {
  GroupedGroupRow,
  GroupedRow,
} from '@/components/ui/data-table-groups.types';
import type {
  GetPublishedVolunteerSchedule200,
  GetPublishedVolunteerSchedule200SchedulesItem as MinistrySchedule,
  GetPublishedVolunteerSchedule200AssignmentsItem as ScheduleAssignment,
} from '@/infrastructure/api/churchAPI.schemas';

export interface DayRow {
  assignment: ScheduleAssignment;
  /** `Today` / `Tomorrow`, or null for any other day. */
  relative: string | null;
  date: string;
  /** Group keys of the Church day: `yyyy-MM`, its week's Sunday, the day. */
  month: string;
  week: string;
  day: string;
}

export type ListRow = GroupedRow<DayRow>;

export type GroupRow = GroupedGroupRow<DayRow>;

export interface ToRowsInput {
  assignments: ScheduleAssignment[];
  timeZone: string;
}

export interface ToListRowsInput {
  rows: DayRow[];
  levels: GroupLevel[];
}

export interface RowContext {
  timeZone: string;
  showMinistry: boolean;
}

export interface NextAssignmentProps extends RowContext {
  row: DayRow;
}

export interface DayNameProps {
  row: DayRow;
  /** In the table below xl the date beside `Today` is read, not shown, so the row fits. */
  compact?: boolean;
}

export interface OpenAssignmentProps extends RowContext {
  row: DayRow;
}

export interface UpcomingTableProps extends RowContext {
  rows: ListRow[];
  levels: GroupLevel[];
}

export interface GroupLabelProps {
  item: GroupRow;
  level: GroupLevel;
}

export interface FilterBarProps {
  filters: MyScheduleFilters;
  options: NonNullable<CachedMySchedule['options']>;
  disabled: boolean;
  onChange: (filters: MyScheduleFilters) => void;
}

export interface MinistrySchedulesProps {
  schedules: MinistrySchedule[];
}

export interface MyScheduleIntroProps {
  counts?: GetPublishedVolunteerSchedule200['counts'];
}

export interface FilteredEmptyProps {
  onClear: () => void;
}

export interface MyScheduleProps {
  data: CachedMySchedule;
  filters: MyScheduleFilters;
  onFiltersChange: (filters: MyScheduleFilters) => void;
  /** The list on screen is the previous filters', kept while the new one loads. */
  isStale: boolean;
  lastUpdatedAt: string;
  isCached: boolean;
  isRefreshError: boolean;
  onRefresh: () => Promise<void>;
}

export interface MySchedulePageProps {
  /** The route's search params; the page never keeps its own copy. */
  filters: MyScheduleFilters;
  onFiltersChange: (filters: MyScheduleFilters) => void;
}
