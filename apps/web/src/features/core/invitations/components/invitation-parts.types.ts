import type { ListInvitations200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** What resend and revoke need to address an invitation, from a list row or the invitation read. */
export type InvitationTarget = Pick<
  ListInvitations200ItemsItem,
  'kind' | 'id' | 'ministryId' | 'email'
>;

export type AddresseeProps = Pick<InvitationTarget, 'email'>;

export interface RefusalBody {
  error?: string;
}

export interface RevokeDialogProps {
  item: InvitationTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export interface GrantsProps {
  item: Pick<
    ListInvitations200ItemsItem,
    'churchAccessLevel' | 'ministryName' | 'ministryAccessLevel'
  >;
  /** A desktop table cell: the Ministry badge may be cut (`CutTooltip`). */
  cut?: boolean;
}
