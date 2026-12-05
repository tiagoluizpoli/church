import type { InvitationFilters } from '@/features/invitations/invitation-queries';
import type {
  ListInvitations200ItemsItem,
  ListInvitations200Options,
} from '@/infrastructure/api/churchAPI.schemas';

export interface InvitationRowProps {
  item: ListInvitations200ItemsItem;
  timeZone: string;
}

export interface RowActionProps {
  item: ListInvitations200ItemsItem;
}

export interface InvitationLinkProps extends RowActionProps {
  stretched?: boolean;
}

export type StatusFilter = Exclude<
  NonNullable<InvitationFilters['status']>,
  'any'
>;

export interface FilterBarProps {
  filters: InvitationFilters;
  options?: ListInvitations200Options;
  onChange: (filters: InvitationFilters) => void;
}

export interface InvitationListPageProps {
  filters: InvitationFilters;
  onFiltersChange: (filters: InvitationFilters) => void;
}
