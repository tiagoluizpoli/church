import type { TimeOfDay } from '@lunalabs/time';
import type {
  GetCycle200Counts,
  GetCycle200Cycle,
  GetCycle200EventsItem,
  ListCycles200CyclesItem,
  ListEventTemplates200TemplatesItem,
  UpdateEventTemplateBodyRecurrence,
} from '@/infrastructure/api/churchAPI.schemas';

export interface CycleFormState {
  name: string;
  startDate: string;
  endDate: string;
}

/** One editable block row. `key` is a temporary React/row key; `persistedId`
 * is the stored TemplateTimeBlock id and exists only for blocks loaded for edit. */
export interface TemplateTimeBlockDraft {
  key: string;
  persistedId?: string;
  label: string;
  startTime: TimeOfDay | null;
  endTime: TimeOfDay | null;
  isPublic: boolean;
  place: string;
  placeAddressId: string | null;
}

export type TemplateRecurrence = UpdateEventTemplateBodyRecurrence;

export interface TemplateFormState {
  name: string;
  recurrence: TemplateRecurrence;
  blocks: TemplateTimeBlockDraft[];
}

export type CycleSummary = ListCycles200CyclesItem;
export type PlanningTemplateSummary = ListEventTemplates200TemplatesItem;
export type SelectedCycle = GetCycle200Cycle;
export type CycleEventGroup = GetCycle200EventsItem;
export type CyclePlannedCounts = GetCycle200Counts;

export interface CyclesTableRow {
  id: string;
  name: string;
  window: string;
  state: CycleSummary['state'];
  eventCount: number;
  isRunning: boolean;
}

export interface TemplateLibraryTableRow {
  id: string;
  name: string;
  weekday: string;
  blockCount: number;
  publicBlockCount: number;
  description: string;
}

export interface CycleCalendarEventTimeBlockRow {
  eventTimeBlockId: string;
  label: string;
  startTime: string;
  endTime: string;
  status: 'active' | 'cancelled';
  /** Hidden itself or through its Event. */
  isHidden: boolean;
  isOnlyEventTimeBlockInEvent: boolean;
}

export interface CycleCalendarTableRow {
  eventId: string;
  title: string;
  location?: string;
  start: string;
  end: string;
  status: CycleEventGroup['event']['status'];
  isHidden: boolean;
  eventTimeBlocks: CycleCalendarEventTimeBlockRow[];
}

/** One Church-local calendar week (Sunday–Saturday) of the review, holding
 * the Events that start in it. Bounds are CalendarDay strings. */
export interface CycleCalendarWeek {
  weekStart: string;
  weekEnd: string;
  rows: CycleCalendarTableRow[];
}

export interface ExpandedCalendarRowsState {
  expandedEventIds: ReadonlySet<string>;
}
