import type { useDraggable } from '@dnd-kit/core';
import type { VolunteerPoolItem } from '../../../hooks/use-volunteer-pool';
import type { AssignableFitTier } from '../../../utils/builder/cycle-builder-fit.utils';

export interface SquareGripIconProps {
  className?: string;
}
export interface StatusPresentation {
  label: string;
  tone: string;
}
export interface UseIsTruncatedResult {
  /** Attach to the element whose text may clip. */
  measureRef: (element: HTMLElement | null) => void;
  truncated: boolean;
}
export interface TruncatedLineProps {
  text: string;
  /** What the tooltip shows when `text` is not the whole story. */
  tooltip?: string;
  className: string;
  testId?: string;
}
export interface WorkloadLineProps {
  workloadCount: number;
}
/**
 * What a non-`ready` pick will be asked to justify. Spoken on the button's
 * accessible name, since the icon alone says only "something is off".
 */
export interface VolunteerCardProps {
  volunteer: VolunteerPoolItem;
  /** The name to show when the full one would read like a neighbour's once clipped. */
  displayName?: string;
  dragId?: string;
  isSelected?: boolean;
  isIdeal?: boolean;
  isOverlay?: boolean;
  onSelect?: (volunteerId: string) => void;
  /**
   * Set while a shift×role is focused and this volunteer may be committed to
   * it, to the tier that pick would land in. The card's action swaps from
   * "Select shift" to "Pick me": focus-then-pick is the builder's primary assign
   * path (B-2), so it is the filled primary button here while "Select shift"
   * stays quiet. Unavailable candidates show a warning before confirmation.
   */
  assignFit?: AssignableFitTier;
  onAssignToFocused?: (volunteerId: string) => void;
}
export interface VolunteerCardPresentationProps extends VolunteerCardProps {
  listeners: ReturnType<typeof useDraggable>['listeners'];
  setNodeRef: ReturnType<typeof useDraggable>['setNodeRef'];
  setActivatorNodeRef: ReturnType<typeof useDraggable>['setActivatorNodeRef'];
  isDragging: boolean;
}
