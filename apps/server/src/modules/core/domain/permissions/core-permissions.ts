import type { PermissionModule } from '@lunalabs/permissions';
import type {
  ChurchScoped,
  CoreAccess,
  MinistryScoped,
  OwnedByMember,
} from './core-access';

/** The Access Role of a Church's one Owner. */
export const OWNER_ROLE = 'owner';
/** The Access Role of an Admin (Administrador). */
export const ADMIN_ROLE = 'admin';

const inChurch = ({ churchId }: ChurchScoped) => [{ churchId }];

const inMinistry = ({ churchId, ministryId }: MinistryScoped) => [
  { churchId, ministryId },
];

const ownAsMember = ({ churchId, userId }: OwnedByMember) => [
  { churchId, userId },
];

/**
 * Finance isn't here: Billing owns it and says who grants it. Nobody gives
 * themselves Administrador; the Owner and an Admin may make themselves Ministry
 * Leader, which gives them nothing they don't hold (#1544).
 */
const grantCoreRoles = ({ churchId }: ChurchScoped) => [
  { churchId, accessRole: ADMIN_ROLE, isSelf: false },
  { churchId, accessRole: 'ministry-leader' },
];

/** Core's roles a holder may drop; each Module lists its own. */
const dropOwnCoreRoles = ({ churchId }: OwnedByMember) => [
  {
    churchId,
    isSelf: true,
    accessRole: { in: [ADMIN_ROLE, 'ministry-leader'] },
  },
];

/**
 * Core's Church-wide Access Roles given and taken away by `grantAccessRole` and
 * `revokeAccessRole`. The Owner's changes only by transfer.
 */
export const coreGrantedChurchRoles: readonly string[] = [ADMIN_ROLE];

/**
 * Core's permissions and Access Roles (ADR-0023). The Owner and an Admin hold
 * every management permission of every Module by derivation, so a new one needs
 * no line here; handing the Church on is withheld from an Admin. What follows
 * serving or being a Member has the source `fact`, which the library refuses to
 * both.
 */
export const corePermissions: PermissionModule<CoreAccess> = {
  permissions: {
    'core:church-settings.view': { kind: 'read', source: 'grant' },
    'core:church-settings.change': { kind: 'change', source: 'grant' },
    'core:modules.view': { kind: 'read', source: 'grant' },
    'core:modules.change': { kind: 'change', source: 'grant' },
    'core:calendar.view': { kind: 'read', source: 'grant' },
    'core:calendar.change': { kind: 'change', source: 'grant' },
    'core:event-templates.view': { kind: 'read', source: 'grant' },
    'core:event-templates.change': { kind: 'change', source: 'grant' },
    'core:ministries.view': { kind: 'read', source: 'grant' },
    'core:ministries.change': { kind: 'change', source: 'grant' },
    'core:ministry-structure.view': { kind: 'read', source: 'grant' },
    'core:ministry-structure.change': { kind: 'change', source: 'grant' },
    'core:ministry-members.view': { kind: 'read', source: 'grant' },
    'core:ministry-members.change': { kind: 'change', source: 'grant' },
    'core:people.view': { kind: 'read', source: 'grant' },
    'core:access-roles.change': { kind: 'change', source: 'grant' },
    'core:own-access-roles.change': { kind: 'change', source: 'fact' },
    'core:ownership.change': {
      kind: 'change',
      source: 'grant',
      withheldFrom: ['admin'],
    },
    'core:invitations.view': { kind: 'read', source: 'grant' },
    'core:invitations.change': { kind: 'change', source: 'grant' },
    'core:own-notifications.view': { kind: 'read', source: 'fact' },
    'core:own-notifications.change': { kind: 'change', source: 'fact' },
    'core:own-dashboard.view': { kind: 'read', source: 'fact' },
  },
  roles: {
    owner: { source: 'grant', everyPermission: inChurch },
    admin: { source: 'grant', everyPermission: inChurch },
    'ministry-leader': { source: 'grant' },
    volunteer: { source: 'fact' },
    member: { source: 'fact' },
  },
  holds: {
    owner: { 'core:access-roles.change': grantCoreRoles },
    admin: { 'core:access-roles.change': grantCoreRoles },
    'ministry-leader': {
      'core:ministries.view': inMinistry,
      'core:ministry-structure.view': inMinistry,
      'core:ministry-structure.change': inMinistry,
      'core:ministry-members.view': inMinistry,
      // Only volunteer-level people, except that a leader edits their own Roles.
      'core:ministry-members.change': ({ churchId, ministryId, userId }) => [
        {
          churchId,
          ministryId,
          ministryAccessLevel: 'volunteer',
          operation: { in: ['add', 'editRoles', 'endMembership'] },
        },
        {
          churchId,
          ministryId,
          subjectUserId: userId,
          operation: 'editRoles',
        },
      ],
      'core:people.view': inMinistry,
      'core:invitations.view': inMinistry,
      'core:invitations.change': ({ churchId, ministryId }) => [
        { churchId, ministryId, ministryAccessLevel: 'volunteer' },
      ],
    },
    volunteer: {
      'core:own-dashboard.view': ({ churchId, volunteerId }) => [
        { churchId, volunteerId },
      ],
    },
    member: {
      'core:own-notifications.view': ownAsMember,
      'core:own-notifications.change': ownAsMember,
      'core:own-access-roles.change': dropOwnCoreRoles,
    },
  },
};
