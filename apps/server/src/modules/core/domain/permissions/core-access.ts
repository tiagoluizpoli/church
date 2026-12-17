import type { HeldRole, PermissionCatalog } from '@lunalabs/permissions';
import type { ChurchId } from '../branded-ids/church-id';
import type { MinistryId } from '../branded-ids/ministry-id';
import type { UserId } from '../branded-ids/user-id';
import type { VolunteerId } from '../branded-ids/volunteer-id';
import type { MinistryAccessLevel } from '../entities/ministry-membership';

export interface ChurchScoped {
  churchId: ChurchId;
}

export interface MinistryScoped extends ChurchScoped {
  ministryId: MinistryId;
}

/** A record that belongs to one Church Member. */
export interface OwnedByMember extends ChurchScoped {
  userId: UserId;
}

/** A record that belongs to one Volunteer. */
export interface OwnedByVolunteer extends ChurchScoped {
  volunteerId: VolunteerId;
}

/**
 * One Ministry Membership and what is done to it: whose it is and its stored
 * level; for an `add`, the level it is created at.
 */
export interface MinistryMemberRecord extends MinistryScoped {
  subjectUserId: UserId;
  ministryAccessLevel: MinistryAccessLevel;
  operation: 'add' | 'editRoles' | 'endMembership';
}

/**
 * The Access Role being given or taken, which another Module may own, and the
 * Ministry it is held in; null for a Church-wide role.
 */
export interface AccessRoleRecord extends ChurchScoped {
  accessRole: string;
  ministryId: MinistryId | null;
}

/** One Ministry, or null for every Ministry of the Church at once. */
export interface MinistryReachRecord extends ChurchScoped {
  ministryId: MinistryId | null;
}

/**
 * A Church Member as seen through one of their Ministries; null for somebody in
 * none. A leader sees a person only through a Ministry they lead.
 */
export interface PersonRecord extends ChurchScoped {
  ministryId: MinistryId | null;
}

/** A Ministry Invitation, or an admin one, which has no Ministry. */
export interface InvitationRecord extends ChurchScoped {
  ministryId: MinistryId | null;
}

/** The level is the one the Ministry Invitation offers. */
export interface InvitationChangeRecord extends InvitationRecord {
  ministryAccessLevel: MinistryAccessLevel | null;
}

/** Core's permissions, and the record each one is checked against. */
export interface CorePermissionRecords {
  'core:church-settings.view': ChurchScoped;
  'core:church-settings.change': ChurchScoped;
  'core:calendar.view': ChurchScoped;
  'core:calendar.change': ChurchScoped;
  'core:event-templates.view': ChurchScoped;
  'core:event-templates.change': ChurchScoped;
  'core:ministries.view': MinistryReachRecord;
  'core:ministries.change': ChurchScoped;
  'core:ministry-structure.view': MinistryScoped;
  'core:ministry-structure.change': MinistryScoped;
  'core:ministry-members.view': MinistryScoped;
  'core:ministry-members.change': MinistryMemberRecord;
  'core:people.view': PersonRecord;
  'core:access-roles.change': AccessRoleRecord;
  'core:invitations.view': InvitationRecord;
  'core:invitations.change': InvitationChangeRecord;
  'core:own-notifications.view': OwnedByMember;
  'core:own-notifications.change': OwnedByMember;
  'core:own-dashboard.view': OwnedByVolunteer;
}

/** One led Ministry; the User says which Ministry Membership is their own. */
export interface MinistryLeaderFacts extends MinistryScoped {
  userId: UserId;
}

/** Core's Access Roles, and the facts that say where a person holds each. */
export interface CoreRoleFacts {
  owner: ChurchScoped;
  admin: ChurchScoped;
  'ministry-leader': MinistryLeaderFacts;
  volunteer: OwnedByVolunteer;
  member: OwnedByMember;
}

export interface CoreAccess {
  records: CorePermissionRecords;
  roles: CoreRoleFacts;
}

export type CorePermission = keyof CorePermissionRecords;

/** A role of Core a person holds, with the facts that say where. */
export type CoreHeldRole = HeldRole<CoreRoleFacts>;

/** What the gatekeeper asks: Core's own catalog, or that of every Module. */
export type CorePermissionCatalog = Pick<
  PermissionCatalog<CorePermissionRecords, CoreHeldRole>,
  'accessFor'
>;

/** A permission with the record it is asked about. */
export type CorePermissionQuestion = {
  [TPermission in CorePermission]: {
    permission: TPermission;
    record: CorePermissionRecords[TPermission];
  };
}[CorePermission];

/** The permissions asked about a Ministry, or something in it. */
export type CoreMinistryPermission = {
  [TPermission in CorePermission]: MinistryScoped extends CorePermissionRecords[TPermission]
    ? 'ministryId' extends keyof CorePermissionRecords[TPermission]
      ? TPermission
      : never
    : never;
}[CorePermission];

/**
 * The permissions a list is read by: a null Ministry asks about the whole
 * Church, so a Ministry leader holds them only Ministry by Ministry.
 */
export type CoreReachPermission = {
  [TPermission in CoreMinistryPermission]: MinistryReachRecord extends CorePermissionRecords[TPermission]
    ? TPermission
    : never;
}[CoreMinistryPermission];

/** The permissions asked about the Church, or about the caller's own records. */
export type CoreCallerPermission = {
  [TPermission in CorePermission]: OwnedByMember extends CorePermissionRecords[TPermission]
    ? TPermission
    : never;
}[CorePermission];
