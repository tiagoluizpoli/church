import type { ListMinistryAddCandidates200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export type MinistryCandidate = ListMinistryAddCandidates200ItemsItem;

export type AddMemberLevel = 'volunteer' | 'leader';

export interface AddMinistryMemberDialogProps {
  ministryId: string;
  ministryName: string;
}

export interface InitialsProps {
  name: string;
}

export interface LevelOptionsProps {
  value: AddMemberLevel;
  onChange: (level: AddMemberLevel) => void;
  /** Only a ChurchAdmin chooses; a Ministry leader adds volunteers. */
  isChurchAdmin: boolean;
}

export interface RoleChipsProps {
  ministryId: string;
  value: string[];
  onChange: (roleIds: string[]) => void;
  /** Roles are optional for a Ministry leader. */
  optional: boolean;
  hintId: string;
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
