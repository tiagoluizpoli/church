import type { PeopleFilters } from '@/features/people/people-queries.types';
import type {
  ListPeople200ItemsItem,
  ListPeople200Options,
} from '@/infrastructure/api/churchAPI.schemas';

export interface PersonProps {
  person: ListPeople200ItemsItem;
}

export interface FilterBarProps {
  filters: PeopleFilters;
  options?: ListPeople200Options;
  onChange: (filters: PeopleFilters) => void;
}

export interface PeopleDirectoryPageProps {
  /** The route's search params; the page never keeps its own copy. */
  filters: PeopleFilters;
  onFiltersChange: (filters: PeopleFilters) => void;
}

export interface BroadMinistryOptionsInput {
  isChurchAdmin: boolean;
}
