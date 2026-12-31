import type { InvitationFilters } from '@/features/core/invitations/invitation-queries';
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

export interface FilterBarProps {
  filters: InvitationFilters;
  options?: ListInvitations200Options;
  onChange: (filters: InvitationFilters) => void;
}

export interface InvitationListPageProps {
  filters: InvitationFilters;
  onFiltersChange: (filters: InvitationFilters) => void;
}

export interface OutcomeDateInput {
  date: string;
}

export interface InvitationOutcome {
  label: () => string;
  on: (input: OutcomeDateInput) => string;
}
