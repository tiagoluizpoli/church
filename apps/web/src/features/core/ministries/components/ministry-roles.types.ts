import type { ListMinistryRoles200RolesItem } from '@/infrastructure/api/churchAPI.schemas';

export type MinistryRole = ListMinistryRoles200RolesItem;

export interface MinistryRolesProps {
  ministryId: string;
}

export interface RoleActionsProps {
  role: MinistryRole;
  onRename: () => void;
  onArchive: () => void;
}

export interface SaveInput {
  name: string;
}

/** Which name dialog is open: a new Role, or renaming an existing one. */
export type NameDialog =
  | { mode: 'add' }
  | { mode: 'rename'; role: MinistryRole };

export interface ArchiveRoleDialogProps {
  ministryId: string;
  role: MinistryRole;
  onArchived: () => Promise<void>;
  onClose: () => void;
}
