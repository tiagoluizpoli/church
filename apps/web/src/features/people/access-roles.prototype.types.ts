// PROTOTYPE (#1497 Granting Access Roles): throwaway, lives only on prototype/1497-access-roles.
export type RoleKey = 'owner' | 'admin' | 'finance' | 'leader' | 'checkin';

export interface AccessRoleDef {
  key: RoleKey;
  name: string;
  module: string;
  scope: 'church' | 'ministry';
  allows: string;
}

/** A granted Access Role, keyed by the person's email so the directory row and the person page agree. */
export interface Grant {
  email: string;
  role: RoleKey;
  ministryId?: string;
  ministryName?: string;
}

export interface PendingTransfer {
  toEmail: string;
  toName: string;
}

export interface AccessOverlay {
  ownerEmail: string;
  added: Grant[];
  removed: string[];
  pending: PendingTransfer | null;
}

/** What the real API already says about a person, the facts the prototype layers grants on. */
export interface RealAccess {
  email: string;
  isAdmin: boolean;
  ministries: { id: string; name: string; leader: boolean }[];
}

export interface Viewer {
  isOwner: boolean;
}
