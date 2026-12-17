import type { PeopleFilters } from '@/shared/people/people-query-keys.types';

export interface UsePeopleListInput {
  filters: PeopleFilters;
}

export interface UsePersonInput {
  memberId: string;
  /** Off until the detail is needed, such as a row menu that opens. */
  enabled?: boolean;
  /** False for a person-page tab: the page has just read the person and keeps it fresh. */
  refetchOnMount?: boolean;
}
