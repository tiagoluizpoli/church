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

export interface NewTabLinkProps {
  href: string;
  label: string;
}

export interface ToggleRoleInput {
  roleId: string;
  checked: boolean;
}

export interface RolePickerRole {
  id: string;
  name: string;
}

export interface RolePickerProps {
  ministryId: string;
  selected: string[];
  onChange: (roleIds: string[]) => void;
  errorId?: string;
  /** Archived Roles the member already holds: labelled and removable, never offered anew. */
  heldArchived?: RolePickerRole[];
  /** Keeps checkbox ids unique per surface. */
  idPrefix?: string;
  /** Select all adds the active Roles to the current choice (keeping held archived ones) instead of replacing it. */
  selectAllKeepsSelection?: boolean;
}

export interface FieldErrors {
  email?: string;
  ministry?: string;
  roles?: string;
}

export interface InviteDialogProps {
  /** Prefills the email on every opening. */
  initialEmail?: string;
  /**
   * Chooses this Ministry on every opening (a Ministry's Membros tab). It
   * implies Ministry offers only: an Admin invitation would drop it.
   */
  initialMinistryId?: string;
  /** Ministry offers only: no Admin invitation option (People entry point). */
  ministryOnly?: boolean;
  onSuccess?: () => void;
}
