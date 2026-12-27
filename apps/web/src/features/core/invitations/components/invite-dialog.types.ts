import type { MintMinistryInvitation409ExistingInvitation } from '@/infrastructure/api/churchAPI.schemas';

export type AccessLevel = 'leader' | 'volunteer';

/** What an admin invites as: a Ministry Access Level, or ChurchAdmin. */
export type InviteAs = AccessLevel | 'admin';

export interface RefusalBody {
  error?: string;
  reason?: string;
  existingInvitation?: MintMinistryInvitation409ExistingInvitation;
}

export interface RefusalMessageInput {
  error: unknown;
  timeZone: string;
}

/** Where the person the refusal is about can be found. */
export interface RefusalLinkProps {
  code?: string;
  email: string;
  ministryId: string;
}

export interface NewTabLinkProps {
  href: string;
  label: string;
}

export interface InviteAsChoiceProps {
  /** The ways in the caller may offer, in order. */
  options: readonly InviteAs[];
  value: InviteAs;
  onChange: (value: InviteAs) => void;
}

export interface FieldErrors {
  email?: string;
  ministry?: string;
  roles?: string;
}

export interface InviteDialogProps {
  /**
   * Chooses this Ministry on every opening (a Ministry's Membros tab). It
   * implies Ministry offers only: an Admin invitation would drop it.
   */
  initialMinistryId?: string;
  /** An outlined trigger, where another action on the page is the primary one. */
  secondary?: boolean;
  onSuccess?: () => void;
}
