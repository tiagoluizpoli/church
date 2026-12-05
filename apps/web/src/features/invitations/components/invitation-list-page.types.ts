import type { ReactNode } from 'react';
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

export interface RefusalBody {
  error?: string;
}

export interface RevokeDialogProps extends RowActionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export type StatusFilter = Exclude<
  NonNullable<InvitationFilters['status']>,
  'any'
>;

export interface Fact {
  key: string;
  label: string;
  value: ReactNode;
  /** Long values take the whole row of the details list on a phone. */
  wide?: boolean;
}

/** The expanded facts as one tinted block of label/value pairs that wraps only when needed. */
export interface DetailsProps extends InvitationRowProps {
  id?: string;
}

export type VisibleRow =
  | { kind: 'invitation'; item: ListInvitations200ItemsItem }
  | { kind: 'details'; item: ListInvitations200ItemsItem };

export interface VisibleRowsInput {
  items: ListInvitations200ItemsItem[];
  expanded: ReadonlySet<string>;
}

export interface ToggleProps {
  item: ListInvitations200ItemsItem;
  expanded: boolean;
  onToggle: (item: ListInvitations200ItemsItem) => void;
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
