import type { CalendarVisibleRow } from './calendar-row';
import type { GetCycle200CycleState } from '@/infrastructure/api/churchAPI.schemas';

export interface CycleReviewCardProps {
  isReadOnly: boolean;
  /** The Cycle id of the route; data for any other Cycle is never shown. */
  cycleId?: string;
  /** A just-saved Event to expand and scroll into view once loaded. */
  revealEventId?: string;
}

export interface CanPreviewEventMoveInput {
  cycleState: GetCycle200CycleState;
  eventStatus: string;
}

export interface CancelPermissionsInput {
  cycleState: GetCycle200CycleState;
  item: CalendarVisibleRow;
}

export interface CancelPermissions {
  canCancelBlocks: boolean;
  canCancel: boolean;
}

export type DialogState =
  | { kind: 'none' }
  | { kind: 'confirm-delete-event-time-block'; eventTimeBlockId: string };

export type DialogAction =
  | { type: 'confirm-delete-event-time-block'; eventTimeBlockId: string }
  | { type: 'close' };

export interface IsConfirmingDeleteEventTimeBlockInput {
  dialogState: DialogState;
  eventTimeBlockId: string;
}
