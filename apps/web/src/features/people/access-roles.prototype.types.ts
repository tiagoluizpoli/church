// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
export type RoleKey = 'owner' | 'admin' | 'finance' | 'leader' | 'checkin';
export type AutoRoleKey = 'member' | 'volunteer';
export type Scope = 'church' | 'ministry';

export interface AccessRoleDef {
  key: RoleKey;
  name: string;
  module: string;
  scope: Scope;
  allows: string;
  /** Ministries this role can be granted in; undefined = every Ministry. */
  onlyIn?: string[];
}

export interface Ministry {
  id: string;
  name: string;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  /** Ministry ids the person is a member of (a Volunteer there, automatically). */
  ministries: string[];
}

export interface Grant {
  id: string;
  personId: string;
  role: RoleKey;
  /** Ministry id for Ministry-scope roles. */
  ministryId?: string;
}

export interface Viewer {
  personId: string;
  isOwner: boolean;
}

export interface PendingTransfer {
  toPersonId: string;
  sentAt: string;
}

export interface AccessStore {
  grants: Grant[];
  ownerId: string;
  pendingTransfer: PendingTransfer | null;
  grant: (input: Omit<Grant, 'id'>) => void;
  revoke: (grantId: string) => void;
  transfer: (toPersonId: string, mode: string) => void;
  cancelTransfer: () => void;
  acceptTransfer: () => void;
}

export interface VariantProps {
  store: AccessStore;
  viewer: Viewer;
  onGrant: (input: GrantDialogTarget) => void;
  onRevoke: (grant: Grant) => void;
}

export interface GrantDialogTarget {
  personId?: string;
  role?: RoleKey;
  ministryId?: string;
}

export interface GrantDialogProps {
  target: GrantDialogTarget | null;
  store: AccessStore;
  viewer: Viewer;
  onClose: () => void;
}

export interface RevokeDialogProps {
  grant: Grant | null;
  store: AccessStore;
  viewer: Viewer;
  onClose: () => void;
}

export interface OwnershipPanelProps {
  store: AccessStore;
  viewer: Viewer;
  mode: string;
}

export interface TransferDialogProps {
  open: boolean;
  store: AccessStore;
  mode: string;
  onClose: () => void;
}

export interface PersonIdProps {
  personId: string;
}

export interface GrantChipProps {
  grant: Grant;
  removable: boolean;
  onRevoke: (grant: Grant) => void;
  showScope?: boolean;
}

export interface PersonGrantsProps extends VariantProps {
  personId: string;
}
