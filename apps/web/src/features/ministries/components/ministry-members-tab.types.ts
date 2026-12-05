import type { MinistryMembersFilters } from '@/features/ministries/ministry-members-queries.types';
import type { ListMinistryMembers200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export interface MinistryMemberProps {
  member: ListMinistryMembers200ItemsItem;
}

export interface MinistryMembersRole {
  id: string;
  name: string;
}

export interface MinistryMembersFilterBarProps {
  filters: MinistryMembersFilters;
  /** The Ministry's active Roles, from the Roles read. */
  roles: MinistryMembersRole[];
  onChange: (filters: MinistryMembersFilters) => void;
}

export interface MinistryMembersTabProps {
  ministryId: string;
  /** The route's search params; the tab never keeps its own copy. */
  filters: MinistryMembersFilters;
  onFiltersChange: (filters: MinistryMembersFilters) => void;
}
