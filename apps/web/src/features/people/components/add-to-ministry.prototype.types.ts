import type { ReactNode } from 'react';
import type {
  GetPerson200,
  ListPeople200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';

export type Level = 'volunteer' | 'leader';

export interface Draft {
  level: Level;
  roleIds: string[];
}

export interface AnnounceInput {
  name: string;
  ministry: string;
  self?: boolean;
}

export interface DraftFieldsProps {
  ministryId: string;
  draft: Draft;
  onChange: (draft: Draft) => void;
  isAdmin: boolean;
  compact?: boolean;
}

export interface Candidate extends ListPeople200ItemsItem {
  elsewhere: boolean;
}

/** Church Members with no membership in this Ministry. shortcut: the "volunteers in another Church" flag is faked on the 2nd candidate; the real read adds it. */
export interface CandidatesInput {
  ministryId: string;
  added: string[];
}

export interface CandidateRowProps {
  candidate: Candidate;
  control: ReactNode;
  htmlFor: string;
}

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
}

export interface MatchInput {
  candidate: Candidate;
  search: string;
}

export interface AddedRow {
  person: Candidate;
  level: Level;
}

export interface AddFromMinistryProps {
  ministryId: string;
  ministryName: string;
  isAdmin: boolean;
  candidates: Candidate[];
  onAdded: (rows: AddedRow[]) => void;
}

export interface MinistryMembersPrototypeProps {
  ministryId: string;
  ministryName: string;
}

export interface PersonAddProps {
  person: GetPerson200;
}

export interface AvailableMinistriesInput {
  person: GetPerson200;
  isAdmin: boolean;
  added: string[];
}

export interface ElsewhereNoticeProps {
  name: string;
}

export interface AddedMinistry extends Draft {
  ministryId: string;
  ministryName: string;
}

export interface PersonVariantProps {
  person: GetPerson200;
  ministries: { id: string; name: string }[];
  isAdmin: boolean;
  onAdded: (added: AddedMinistry) => void;
}
