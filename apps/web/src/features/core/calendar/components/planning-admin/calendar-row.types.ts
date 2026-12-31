import type {
  CycleCalendarTableRow,
  CycleCalendarWeek,
} from './planning-admin.types';
import type { DataTableColumn } from '@/components/ui/data-table';

export type CalendarVisibleRow =
  | { kind: 'week'; weekStart: string; weekEnd: string }
  | { kind: 'parent'; row: CycleCalendarTableRow }
  | {
      kind: 'event-time-block';
      parentId: string;
      parentStatus: string;
      parentStart: string;
      parentIsHidden: boolean;
      eventTimeBlockId: string;
      label: string;
      startTime: string;
      endTime: string;
      status: 'active' | 'cancelled';
      isHidden: boolean;
      isOnlyEventTimeBlockInEvent: boolean;
    };

export interface BuildVisibleCalendarRowsInput {
  weeks: CycleCalendarWeek[];
  expandedEventIds: ReadonlySet<string>;
}

export interface VisibleRowIdInput {
  visibleRow: CalendarVisibleRow;
}

export interface CalendarRowEventIdInput {
  visibleRow: CalendarVisibleRow;
}

export interface CalendarRowKeyInput {
  visibleRow: CalendarVisibleRow;
  isExpanded: boolean;
  isConfirmingDeleteEventTimeBlock: boolean;
  deleteEventTimeBlockPending: boolean;
}

export interface WeekLabelInput {
  weekStart: string;
  weekEnd: string;
}

export interface ToggleEventExpandedInput {
  eventId: string;
}

export interface ConfirmDeleteEventTimeBlockOpenChangeInput {
  eventTimeBlockId: string;
  open: boolean;
}

export interface ConfirmDeleteEventTimeBlockInput {
  eventId: string;
  eventTimeBlockId: string;
}

export interface CalendarTableColumnsInput {
  /** Below `lg` date and time move under the name and two columns leave. */
  compact: boolean;
}

export interface RenderCalendarCellInput {
  item: CalendarVisibleRow;
  column: DataTableColumn;
  /** The reviewed Cycle, for the nested Edit Event link. */
  cycleId: string;
  isExpanded: boolean;
  compact: boolean;
  isReadOnly: boolean;
  /** A parent row whose Event has a page to open. */
  canView?: boolean;
  /** The Cycle's first day, for the dates' year. */
  cycleStart: string;
  canPreviewMove?: boolean;
  /** A scheduled Event of an Open Cycle can be edited until it ends. */
  canEdit?: boolean;
  /** A future scheduled Event of an Open Cycle can be cancelled. */
  canCancel?: boolean;
  /** The Event's blocks can be cancelled (Open Cycle, scheduled Event). */
  canCancelBlocks?: boolean;
  isConfirmingDeleteEventTimeBlock: boolean;
  deleteEventTimeBlockPending: boolean;
  timeZone: string;
  onToggleExpand: (input: ToggleEventExpandedInput) => void;
  onDeleteEventTimeBlockOpenChange: (
    input: ConfirmDeleteEventTimeBlockOpenChangeInput,
  ) => void;
  onDeleteEventTimeBlockConfirm: (
    input: ConfirmDeleteEventTimeBlockInput,
  ) => void;
}

export interface ParentRowCellProps {
  column: DataTableColumn;
  row: CycleCalendarTableRow;
  cycleId: string;
  isExpanded: boolean;
  compact: boolean;
  canView: boolean;
  cycleStart: string;
  canPreviewMove: boolean;
  canEdit: boolean;
  canCancel: boolean;
  timeZone: string;
  onToggleExpand: (input: ToggleEventExpandedInput) => void;
}

export interface EventTimeBlockRowCellProps {
  column: DataTableColumn;
  visibleRow: Extract<CalendarVisibleRow, { kind: 'event-time-block' }>;
  cycleId: string;
  canPreviewMove: boolean;
  canCancelBlock: boolean;
  compact: boolean;
  isReadOnly: boolean;
  cycleStart: string;
  isConfirmingDelete: boolean;
  deletePending: boolean;
  timeZone: string;
  onDeleteOpenChange: (
    input: ConfirmDeleteEventTimeBlockOpenChangeInput,
  ) => void;
  onDeleteConfirm: (input: ConfirmDeleteEventTimeBlockInput) => void;
}
