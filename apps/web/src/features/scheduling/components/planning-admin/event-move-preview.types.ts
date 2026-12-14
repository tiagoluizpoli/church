import type { Instant } from '@lunalabs/time';

export interface BoundsRange {
  start: string;
  end: string;
}

export interface EventMovePreviewProps {
  cycleId: string;
  eventId: string;
  title: string;
  /** Moves only this EventTimeBlock (the Event stretches) instead of the Event. */
  eventTimeBlockId?: string;
  /** The scope's current start, the field's initial value. */
  start: Instant;
  size?: 'touch' | 'icon-xs';
  /** Controlled from a row's ⋯ menu: the dialog opens with this and renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export interface MoveClashRow {
  assignmentId: string;
  volunteer: { name: string };
  ministry: { name: string };
  proposedStart: string;
  proposedEnd: string;
}

export interface ClashListProps {
  clashes: MoveClashRow[];
  range: (value: BoundsRange) => string;
}
