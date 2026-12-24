import type { ListMinistryAddCandidates200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export type MinistryCandidate = ListMinistryAddCandidates200ItemsItem;

export interface AddMinistryMemberDialogProps {
  ministryId: string;
  ministryName: string;
}

export interface InitialsProps {
  name: string;
  photoUrl: string | null;
}

export interface CandidateListProps {
  ministryId: string;
  ministryName: string;
  search: string;
  onSearch: (search: string) => void;
  picked?: MinistryCandidate;
  onPick: (candidate: MinistryCandidate) => void;
}

export interface CandidateRowProps {
  candidate: MinistryCandidate;
  picked: boolean;
}

export interface PickedCardProps {
  candidate: MinistryCandidate;
  onChange: () => void;
}
