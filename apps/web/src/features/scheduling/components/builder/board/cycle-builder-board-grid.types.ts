import type { now } from '@lunalabs/time';
import type { useBoardDragScroll } from '../../../hooks/use-cycle-board-drag-scroll';
import type {
  CycleBuilderData,
  CycleBuilderEventSummary,
  CycleBuilderRequirementSummary,
  CycleBuilderShiftSummary,
} from '../../../hooks/use-cycle-builder';
import type { FocusedShift } from '../../../utils/builder/cycle-builder-shift-lookup.utils';
import type {
  CycleBuilderCellSelectInput,
  MoveAssignmentInput,
} from './cycle-builder-cell';
import type { FailedAssignmentWrite } from './cycle-builder-cell-parts';
import type { BlockAvailability } from '@/features/scheduling/hooks/use-block-availability.types';

export interface BoardEmptyStateProps {
  isFiltered: boolean;
  onClearFilters: () => void;
}

export interface CycleBuilderBoardGridProps {
  readOnly?: boolean;
  currentInstant: ReturnType<typeof now>;
  data: CycleBuilderData;
  /** Church Timezone from the active-church status — never the browser's. */
  timeZone: string;
  columns: string[];
  eventsForDate: Map<string, CycleBuilderEventSummary[]>;
  failedWritesByCell: Map<string, FailedAssignmentWrite[]>;
  selectedVolunteerId?: string;
  selectedVolunteerName?: string;
  focusedKey?: string;
  onFocusRequirement: (focused: FocusedShift) => void;
  onClearFocus: () => void;
  onSelectAssignment: (input: CycleBuilderCellSelectInput) => void;
  onRemoveAssignment: (id: string) => void;
  onMoveAssignment?: (input: MoveAssignmentInput) => void;
  onRetryFailedWrite?: (failedWriteId: string) => void;
  onDismissFailedWrite?: (failedWriteId: string) => void;
  filtersAreDefault: boolean;
  onClearFilters: () => void;
  dragScroll: ReturnType<typeof useBoardDragScroll>;
  /** Who answered available per block; absent before asking, so only placed shows. */
  blockAvailability?: BlockAvailability;
}

/** The board's actions, stable for its whole life, as the cells receive them. */
export interface BoardCellHandlers {
  onFocusRequirement: (focused: FocusedShift) => void;
  onClearFocus: () => void;
  onSelectAssignment: (input: CycleBuilderCellSelectInput) => void;
  onRemoveAssignment: (id: string) => void;
  onMoveAssignment?: (input: MoveAssignmentInput) => void;
  onRetryFailedWrite?: (failedWriteId: string) => void;
  onDismissFailedWrite?: (failedWriteId: string) => void;
}

export interface BoardCellProps {
  readOnly?: boolean;
  currentInstant: ReturnType<typeof now>;
  shift: CycleBuilderShiftSummary;
  requirement: CycleBuilderRequirementSummary;
  roleName: string;
  eventTitle: string;
  /** The column's church day. */
  date: string;
  timeZone: string;
  failedWrites?: FailedAssignmentWrite[];
  selectedVolunteerId?: string;
  selectedVolunteerName?: string;
  isFocused: boolean;
  railIsBeside: boolean;
  handlers: BoardCellHandlers;
}
