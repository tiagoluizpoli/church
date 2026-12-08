import type { SuggestedVolunteer } from '../../../utils/builder/cycle-builder-candidate.types';

export type SuggestedVolunteerStatus = SuggestedVolunteer['status'];
export interface SuggestionStatusPresentation {
  label: string;
  className: string;
}
export interface SuggestionListProps {
  suggestions: SuggestedVolunteer[];
  onAssign: (suggestion: SuggestedVolunteer) => void;
  title?: string;
  highlightTop?: boolean;
  collapsible?: boolean;
}
