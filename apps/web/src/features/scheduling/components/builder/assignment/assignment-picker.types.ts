import type { ReactElement } from 'react';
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
}
export interface AssignmentPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactElement;
  volunteers: PickerVolunteer[];
  suggestions?: SuggestionGroups;
  hasAssignment?: boolean;
  onSelect: (volunteerId: string) => void;
  onSelectSuggestion?: (suggestion: SuggestedVolunteer) => void;
  onRemove?: () => void;
  moveTargets?: MoveTarget[];
  onMove?: (shiftRequirementId: string) => void;
}
