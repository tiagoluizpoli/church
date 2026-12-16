import type { ReactNode } from 'react';
import type { ListMinistryMembers200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';
import type { MinistryMembersFilters } from '@/shared/queries/ministry-members-queries.types';

export interface MinistryMemberProps {
  member: ListMinistryMembers200ItemsItem;
}

export interface MinistryMemberActionsInput extends MinistryMemberProps {
  /** The eye link; a phone card leaves it out, as the whole card opens the person. */
  view?: boolean;
}

/** A row's actions, placed by the route: People's dialogs act on the membership. */
export type RenderMinistryMemberActions = (
  input: MinistryMemberActionsInput,
) => ReactNode;

export interface MinistryMemberRowProps extends MinistryMemberProps {
  renderActions: RenderMinistryMemberActions;
}

export interface MinistryMemberRolesProps extends MinistryMemberProps {
  /** Desktop row: the first Roles, then "+N" for the rest, on one line. */
  oneLine?: boolean;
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
  /** "Convidar pessoa" for this Ministry, placed by the route. */
  invite: ReactNode;
  renderMemberActions: RenderMinistryMemberActions;
}
