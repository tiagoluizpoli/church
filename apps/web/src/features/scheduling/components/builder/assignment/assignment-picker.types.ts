import type { ReactElement, RefObject } from 'react';
import type { CycleBuilderShiftSummary } from '../../../hooks/use-cycle-builder';
import type {
  PickerVolunteer,
  SuggestedVolunteer,
} from '../../../utils/builder/cycle-builder-candidate.types';

export interface SuggestionGroups {
  safe: SuggestedVolunteer[];
  needsResponse: SuggestedVolunteer[];
}
export interface DeduplicateSuggestionGroupsInput {
  suggestions: SuggestionGroups;
}
export interface MoveTarget {
  id: string;
  sectorName: string;
  /** No place left: listed, marked and not pickable (#1637). */
  full: boolean;
}
/** A board shift×role whose people the picker ranks only once it opens. */
export interface ShiftRolePickerSource {
  shift: CycleBuilderShiftSummary;
  roleId: string;
  /** The Add picker leads with recommendations; a chip's picker only lists. */
  withSuggestions: boolean;
}
/** The rows, given outright. */
export interface GivenPickerRows {
  volunteers: PickerVolunteer[];
  suggestions?: SuggestionGroups;
  rankFor?: never;
}
/** The rows, ranked from the board's index while the picker is open. */
export interface RankedPickerRows {
  rankFor: ShiftRolePickerSource;
  volunteers?: never;
  suggestions?: never;
}
export interface PickerRows {
  volunteers: PickerVolunteer[];
  suggestions?: SuggestionGroups;
}
export type AssignmentPickerProps = AssignmentPickerBaseProps &
  (GivenPickerRows | RankedPickerRows);
export interface AssignmentPickerBodyProps
  extends Omit<AssignmentPickerBaseProps, 'open' | 'trigger'> {
  rows: GivenPickerRows | RankedPickerRows;
  search: string;
  onSearchChange: (search: string) => void;
  moving: boolean;
  onMovingChange: (moving: boolean) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
}
export interface AssignmentPickerBaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  /** Heads the drawer a phone opens. */
  title?: string;
  hasAssignment?: boolean;
  onSelect: (volunteerId: string) => void;
  onSelectSuggestion?: (suggestion: SuggestedVolunteer) => void;
  onRemove?: () => void;
  moveTargets?: MoveTarget[];
  onMove?: (shiftRequirementId: string) => void;
}
/** What the trigger of a phone's picker carries while its drawer is mounted. */
export interface OpenPickerTriggerProps
  extends Omit<ClosedPickerTriggerProps, 'aria-expanded'> {
  'aria-expanded': boolean;
}
/** What a closed picker's trigger carries, so it reads as the trigger it becomes. */
export interface ClosedPickerTriggerProps {
  id: string;
  'aria-haspopup': 'dialog';
  'aria-expanded': false;
  onClick: () => void;
}
