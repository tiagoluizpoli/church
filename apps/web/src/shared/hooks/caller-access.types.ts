import type { RulesAccess } from '@lunalabs/permissions';
import type {
  GetCallerCapabilities200RulesHeldItemPermission,
  GetCallerCapabilities200RulesOwnItem,
} from '@/infrastructure/api/churchAPI.schemas';

/** A permission held under conditions, as the generated API client names it. */
export type HeldPermission = GetCallerCapabilities200RulesHeldItemPermission;

/** A permission over the caller's own records: sent by name, never asked about a record. */
export type OwnPermission = GetCallerCapabilities200RulesOwnItem;

export interface ChurchScoped {
  churchId: string;
}

export interface MinistryScoped extends ChurchScoped {
  ministryId: string;
}

/** One Ministry, or null for the whole Church (a person or an offer in none). */
export interface MinistryReach extends ChurchScoped {
  ministryId: string | null;
}

/**
 * A Ministry Membership and what is done to it; for an add, the level it is made
 * at. Unlike the server's record, the Ministry may be empty (none chosen yet) and
 * the person left out: the browser never has their user id. A condition that names
 * a field the record leaves out answers no, so leaving it out can only hide.
 */
export interface MinistryMemberRecord extends MinistryReach {
  subjectUserId?: string;
  ministryAccessLevel: 'leader' | 'volunteer';
  operation: 'add' | 'editRoles' | 'endMembership';
}

/**
 * The Access Role given or taken, in one Ministry or, with null, Church-wide.
 * `isSelf`: the person it is given to or taken from is the caller.
 */
export interface AccessRoleRecord extends ChurchScoped {
  accessRole: string;
  ministryId: string | null;
  isSelf: boolean;
}

/** The offer of an invitation: an admin one has no Ministry and no level. */
export interface InvitationOfferRecord extends MinistryReach {
  ministryAccessLevel: 'leader' | 'volunteer' | null;
}

/**
 * The record the browser asks each held permission about, as the server checks
 * it. A field the server's condition names and the record leaves out answers no.
 */
export interface CallerRecords {
  'core:church-settings.view': ChurchScoped;
  'core:church-settings.change': ChurchScoped;
  'core:modules.view': ChurchScoped;
  'core:modules.change': ChurchScoped;
  'core:calendar.view': ChurchScoped;
  'core:calendar.change': ChurchScoped;
  'core:event-templates.view': ChurchScoped;
  'core:event-templates.change': ChurchScoped;
  'core:ministries.view': MinistryReach;
  'core:ministries.change': ChurchScoped;
  'core:ministry-structure.view': MinistryScoped;
  'core:ministry-structure.change': MinistryScoped;
  'core:ministry-members.view': MinistryScoped;
  'core:ministry-members.change': MinistryMemberRecord;
  'core:people.view': MinistryReach;
  'core:access-roles.change': AccessRoleRecord;
  'core:ownership.change': ChurchScoped;
  'core:invitations.view': MinistryReach;
  'core:invitations.change': InvitationOfferRecord;
  'scheduling:schedules.view': MinistryReach;
  'scheduling:schedules.change': MinistryScoped;
  'scheduling:availability.view': MinistryScoped;
  'scheduling:availability.change': MinistryScoped;
  'scheduling:usual-setup.view': MinistryScoped;
  'scheduling:usual-setup.change': MinistryScoped;
  'scheduling:swap-requests.view': MinistryScoped;
  'scheduling:swap-requests.change': MinistryScoped;
  'scheduling:ministry-settings.change': MinistryScoped;
  'scheduling:ministry-minutes.change': MinistryScoped;
  'billing:bills.view': ChurchScoped;
  'billing:bills.change': ChurchScoped;
}

/**
 * What the caller may do in the Active Church, from the rules the server sent.
 * `can` takes a record; `heldAnywhere` is for a menu, a page or a Home section,
 * and its answer can't stand for one about a record. Missing or unreadable
 * rules answer no to both.
 */
export type CallerAccess = RulesAccess<CallerRecords, OwnPermission>;
