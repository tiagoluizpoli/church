import type { ReactNode } from 'react';
import type {
  GetPerson200,
  ListPeople200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export type Level = 'volunteer' | 'leader';

export interface RoleOption {
  id: string;
  name: string;
}

export interface Draft {
  level: Level;
  roleIds: string[];
}

export interface Candidate extends ListPeople200ItemsItem {
  elsewhere: boolean;
  isSelf: boolean;
}

export interface CandidatesInput {
  ministryId: string;
  search: string;
  exclude: string[];
}

export interface LevelOptionsProps {
  value: Level;
  onChange: (level: Level) => void;
  isAdmin: boolean;
}

export interface RolePickerProps {
  roles: RoleOption[];
  value: string[];
  onChange: (roleIds: string[]) => void;
  optional: boolean;
  hintId: string;
  waitingFor?: string;
}

export interface AnnounceInput {
  name: string;
  ministry: string;
  self: boolean;
  onUndo: () => void;
}

export interface CandidateListProps {
  candidates: Candidate[];
  search: string;
  onSearch: (search: string) => void;
  picked?: Candidate;
  onPick: (candidate: Candidate) => void;
  ministryName: string;
  isLoading: boolean;
}

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  level: Level;
  roles: RoleOption[];
  isSelf: boolean;
}

export interface AddPersonDialogProps {
  ministryId: string;
  ministryName: string;
  isAdmin: boolean;
  exclude: string[];
  onAdded: (row: MemberRow) => void;
  onUndo: (memberId: string) => void;
}

export interface MinistryMembersPrototypeProps {
  ministryId: string;
  ministryName: string;
}

export interface MemberFilters {
  search: string;
  level: Level | 'any';
  roleId: string;
}

export interface MemberFilterBarProps {
  filters: MemberFilters;
  onChange: (filters: MemberFilters) => void;
  roles: RoleOption[];
}

export interface MemberCellProps {
  row: MemberRow;
}

export interface PersonAddProps {
  person: GetPerson200;
}

export interface AddedMinistry {
  ministryId: string;
  ministryName: string;
  level: Level;
  roles: RoleOption[];
}

export interface PersonAddDialogProps {
  person: GetPerson200;
  ministries: RoleOption[];
  isAdmin: boolean;
  onAdded: (added: AddedMinistry) => void;
}

export interface PersonAddPrototype {
  headerAction: ReactNode;
  addedCards: ReactNode[];
  afterList: ReactNode;
  switcher: ReactNode;
}

export interface ElsewhereNoticeProps {
  name: string;
}

export interface InitialsProps {
  name: string;
}
