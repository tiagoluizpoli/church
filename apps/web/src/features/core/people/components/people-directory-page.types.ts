import type { ReactNode } from 'react';
import type {
  ListPeople200ItemsItem,
  ListPeople200Options,
} from '@/infrastructure/api/churchAPI.schemas';
import type { PeopleFilters } from '@/shared/people/people-query-keys.types';

export interface PersonProps {
  person: ListPeople200ItemsItem;
}

export type PersonMinistry = ListPeople200ItemsItem['ministries'][number];

export interface FilterBarProps {
  filters: PeopleFilters;
  options?: ListPeople200Options;
  onChange: (filters: PeopleFilters) => void;
}

export interface PeopleDirectoryPageProps {
  /** The route's search params; the page never keeps its own copy. */
  filters: PeopleFilters;
  onFiltersChange: (filters: PeopleFilters) => void;
  /** The server's scope-wide pending invitation count, read by the route; no badge until it is known. */
  pendingInvitations?: number;
  /** The invite button, placed by the route in the toolbar. */
  invite: ReactNode;
}

export interface BroadMinistryOptionsInput {
  /** The caller may see people in no Ministry. */
  seesNoMinistry: boolean;
}
