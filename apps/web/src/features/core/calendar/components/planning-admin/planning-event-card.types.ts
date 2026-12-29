import type { ConfirmDeleteEventTimeBlockInput } from './calendar-row';
import type { CycleCalendarTableRow } from './planning-admin.types';

export interface PlanningEventCardProps {
  row: CycleCalendarTableRow;
  /** The reviewed Cycle, for the nested Edit Event link. */
  cycleId: string;
  isReadOnly: boolean;
  /** The Event has a page to open. */
  canView: boolean;
  /** The Cycle's first day, for the dates' year. */
  cycleStart: string;
  /** A scheduled Event of an Open Cycle can be previewed for a move. */
  canPreviewMove?: boolean;
  /** A scheduled Event of an Open Cycle can be edited until it ends. */
  canEdit?: boolean;
  /** A future scheduled Event of an Open Cycle can be cancelled. */
  canCancel?: boolean;
  /** The Event's blocks can be cancelled (Open Cycle, scheduled Event). */
  canCancelBlocks?: boolean;
  deleteEventTimeBlockPending: boolean;
  onDeleteEventTimeBlockConfirm: (
    input: ConfirmDeleteEventTimeBlockInput,
  ) => void;
}

/** Which delete-confirm dialog (if any) is open on this card — kept local
 * rather than shared with the desktop table's `dialogState`, since both
 * surfaces render unconditionally (only CSS-hidden per breakpoint) and a
 * shared boolean would pop both surfaces' confirm dialogs open at once. */
export type ConfirmState =
  | { kind: 'none' }
  | { kind: 'event-time-block'; eventTimeBlockId: string };
