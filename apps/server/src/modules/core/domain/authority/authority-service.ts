import {
  type KeepPermission,
  PermissionNotHeldError,
} from '@lunalabs/permissions';
import type { MinistryId } from '../branded-ids/ministry-id';
import { isModuleOn } from '../module-state';
import type {
  CallerHeldRole,
  CorePermissionQuestion,
} from '../permissions/core-access';
import type {
  AskedAccess,
  AskedQuestion,
  AskedRecord,
  SentAccess,
} from '../permissions/permission-question';
import type {
  AccessOfInput,
  AuthorityActor,
  AuthorityDecision,
  AuthorityDenyReason,
  DecidePermissionAnywhereInput,
  DecidePermissionInput,
  FindRefusalBeforeAskingInput,
  HeldRolesInput,
  IsChurchAdminInput,
  IsPermissionLockedInput,
  IsPermissionOnInput,
  MinistryMembershipFact,
  PermissionScope,
  SentAccessOfInput,
} from './types';

interface DenyInput {
  reason: AuthorityDenyReason;
}

interface FindMinistryMembershipInput {
  actor: AuthorityActor;
  ministryId: MinistryId;
}

interface FindRecordMismatchInput {
  actor: AuthorityActor;
  record: AskedRecord;
}

interface RefusalReasonInput {
  access: AskedAccess<CorePermissionQuestion>;
  record: AskedRecord;
  scope: PermissionScope;
}

/** Core's roles that are never held for a whole Church, whatever a row says. */
const NEVER_CHURCH_WIDE: ReadonlySet<string> = new Set([
  'ministry-leader',
  'volunteer',
  'member',
]);

/** A permission's Module is the prefix of its name: `<module>:<thing>.<action>`. */
const MODULE_SEPARATOR = ':';

/**
 * Is the Module of this permission on in the caller's Active Church? It reads
 * the state the caller's Church Membership carries: no record means off.
 */
function isPermissionOn({ actor, permission }: IsPermissionOnInput): boolean {
  const [module = ''] = permission.split(MODULE_SEPARATOR);
  return isModuleOn({
    module,
    modulesOn: actor.churchMembership?.modulesOn ?? [],
  });
}

/**
 * Is this a `change` permission of a Module that is locked in the caller's
 * Active Church? Locked is on and read-only (spec #1552): its `read`
 * permissions answer as usual.
 */
function isPermissionLocked({
  actor,
  permission,
  declaration,
}: IsPermissionLockedInput): boolean {
  if (declaration?.kind !== 'change') return false;
  const [module = ''] = permission.split(MODULE_SEPARATOR);
  return actor.churchMembership?.modulesLocked.includes(module) ?? false;
}

/**
 * The catalog's condition: only the permissions of a Module that is on, and
 * none of the `change` ones of a Module that is locked.
 */
function keepModulesOn({ actor }: HeldRolesInput): KeepPermission {
  return ({ name: permission, declaration }) =>
    isPermissionOn({ actor, permission }) &&
    !isPermissionLocked({ actor, permission, declaration });
}

/** `admin` is the Church Access Level of the Owner and of an Admin. */
function isChurchAdmin(input: IsChurchAdminInput): boolean {
  return input.accessLevel === 'admin';
}

function allow(): AuthorityDecision {
  return { allowed: true };
}

function deny(input: DenyInput): AuthorityDecision {
  return { allowed: false, reason: input.reason };
}

function findMinistryMembership(
  input: FindMinistryMembershipInput,
): MinistryMembershipFact | undefined {
  return input.actor.ministryMemberships.find(
    (membership) => membership.ministryId === input.ministryId,
  );
}

/**
 * The caller's facts as Access Roles, and the one place they become roles. Facts
 * that contradict the Active Church give none: a stale Church Membership, or a
 * Ministry Membership of another Church.
 */
function heldRoles({ actor }: HeldRolesInput): CallerHeldRole[] {
  const { activeChurchId: churchId, churchMembership, userId } = actor;
  if (churchMembership?.churchId !== churchId) return [];
  const roles: CallerHeldRole[] = [
    { role: 'member', facts: { churchId, userId } },
  ];
  for (const role of churchMembership.accessRoles) {
    if (NEVER_CHURCH_WIDE.has(role)) continue;
    roles.push({ role, facts: { churchId } });
  }
  const { volunteerId } = actor;
  if (!volunteerId) return roles;
  const memberships = actor.ministryMemberships.filter(
    (membership) => membership.churchId === churchId,
  );
  if (memberships.length > 0) {
    roles.push({ role: 'volunteer', facts: { churchId, volunteerId } });
  }
  for (const { accessLevel, ministryId } of memberships) {
    if (accessLevel !== 'leader') continue;
    roles.push({
      role: 'ministry-leader',
      facts: { churchId, ministryId, userId },
    });
  }
  return roles;
}

/**
 * Everything this caller may do, for questions about several records and for a
 * list's filter. Facts that don't fit the Active Church give nothing, and a
 * Module that is off gives none of its permissions.
 */
function accessOf<TQuestion extends AskedQuestion>({
  catalog,
  actor,
}: AccessOfInput<TQuestion>): AskedAccess<TQuestion> {
  const roles = heldRoles({ actor });
  const keep = keepModulesOn({ actor });
  return catalog.accessFor({ heldRoles: roles, keep });
}

/** The same access, as the rules sent to the browser. */
function sentAccessOf<TQuestion extends AskedQuestion>({
  catalog,
  actor,
}: SentAccessOfInput<TQuestion>): SentAccess<TQuestion> {
  const roles = heldRoles({ actor });
  const keep = keepModulesOn({ actor });
  return catalog.accessFor({ heldRoles: roles, keep });
}

/**
 * What refuses before any permission or record is looked at: a caller who is
 * no member of the Active Church (as when every Module is on), then a member
 * asking a permission of a Module that is off there, then a `change` one of a
 * Module that is locked there. Off wins over locked.
 */
function findRefusalBeforeAsking({
  actor,
  permission,
  permissions,
}: FindRefusalBeforeAskingInput): AuthorityDenyReason | null {
  const { activeChurchId, churchMembership } = actor;
  if (!churchMembership) return 'NO_CHURCH_MEMBERSHIP';
  if (churchMembership.churchId !== activeChurchId) {
    return 'STALE_CHURCH_MEMBERSHIP';
  }
  if (!isPermissionOn({ actor, permission })) return 'MODULE_OFF';
  const declaration = permissions.get(permission);
  return isPermissionLocked({ actor, permission, declaration })
    ? 'MODULE_LOCKED'
    : null;
}

/** A record that doesn't fit the Active Church refuses before the permission is asked. */
function findRecordMismatch({
  actor,
  record,
}: FindRecordMismatchInput): AuthorityDenyReason | null {
  const { activeChurchId } = actor;
  if (record.churchId !== activeChurchId) return 'CROSS_CHURCH_RESOURCE';
  const { ministryId } = record;
  const membership =
    ministryId && findMinistryMembership({ actor, ministryId });
  return membership && membership.churchId !== activeChurchId
    ? 'CONFLICTING_SCOPE'
    : null;
}

/**
 * Why the catalog's "no" is a 403 or a 404, for every permission: the caller of
 * `decide` says by `scope` what a refusal may reveal (`PermissionScope`).
 */
function refusalReason({
  access,
  record: { churchId, ministryId },
  scope,
}: RefusalReasonInput): AuthorityDenyReason {
  if (scope === 'function') return 'INSUFFICIENT_ACCESS_LEVEL';
  if (scope === 'object' || !ministryId) return 'OUTSIDE_SCOPE';
  const seesMinistry = access.can({
    permission: 'core:ministries.view',
    record: { churchId, ministryId },
  });
  return seesMinistry ? 'INSUFFICIENT_ACCESS_LEVEL' : 'OUTSIDE_SCOPE';
}

export const AuthorityService = {
  accessOf,
  sentAccessOf,

  /** May this caller do this to this very record? */
  decide<TQuestion extends AskedQuestion>({
    catalog,
    actor,
    question,
    scope = 'function',
  }: DecidePermissionInput<TQuestion>): AuthorityDecision {
    const { permission, record } = question;
    const { permissions } = catalog;
    const mismatch =
      findRefusalBeforeAsking({ actor, permission, permissions }) ??
      findRecordMismatch({ actor, record });
    if (mismatch) return deny({ reason: mismatch });
    const access = accessOf({ catalog, actor });
    if (access.can(question)) return allow();
    const reason = refusalReason({ access, record, scope });
    return deny({ reason });
  },

  /**
   * Could this caller do it to any record at all? It answers the 403 that comes
   * before a 404, and is never a "yes" about a record.
   */
  decideAnywhere<TQuestion extends AskedQuestion>({
    catalog,
    actor,
    permission,
  }: DecidePermissionAnywhereInput<TQuestion>): AuthorityDecision {
    const { permissions } = catalog;
    const mismatch = findRefusalBeforeAsking({
      actor,
      permission,
      permissions,
    });
    if (mismatch) return deny({ reason: mismatch });
    const access = accessOf({ catalog, actor });
    try {
      access.requireAnywhere({ permission });
      return allow();
    } catch (error) {
      if (!(error instanceof PermissionNotHeldError)) throw error;
      return deny({ reason: 'INSUFFICIENT_ACCESS_LEVEL' });
    }
  },

  /**
   * Answers "is this caller a Church admin?" from their Church Access Level
   * alone, for a caller whose Church Membership is already known to be in the
   * Church being asked about.
   */
  isChurchAdmin,
} as const;
