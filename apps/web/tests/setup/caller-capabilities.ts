import { RulesAccess } from '@lunalabs/permissions';
import { vi } from 'vitest';
import type {
  GetCallerCapabilities200,
  GetCallerCapabilities200RulesHeldItem,
} from '@/infrastructure/api/churchAPI.schemas';
import type {
  CallerRecords,
  HeldPermission,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';
import type { CallerCapabilitiesState } from '@/shared/hooks/use-caller-capabilities.types';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';

interface CallerCapabilitiesFixtureInput {
  isChurchAdmin?: boolean;
  /** How many Ministries the caller leads; each gets a stand-in Ministry. */
  ledMinistries?: number;
  /** The Ministries the caller leads, by id, in place of the stand-ins. */
  ledMinistryIds?: string[];
  hasVolunteerMembership?: boolean;
  /** The Active Church the answer is for. */
  churchId?: string;
  /** The rules as sent; by default, what the server's catalog gives the flags above. */
  rules?: GetCallerCapabilities200['rules'];
  /** Volunteer Scheduling is off in the Church: not listed, and none of its permissions sent. */
  schedulingOff?: boolean;
  /** Volunteer Scheduling is locked (read-only): on, none of its `change` permissions sent. */
  schedulingLocked?: boolean;
  /** Sees and changes the Church's bills, as the Owner and Finance do. */
  seesBills?: boolean;
  /** The Lock waits for a running time block: not locked yet. */
  schedulingLockWaiting?: boolean;
  /** The caller's own Church Member id; null without a Church Membership. */
  memberId?: string | null;
}

/** The fixture caller's own Church Member id. */
export const CALLER_MEMBER_ID = 'caller-member';

/** What an Admin holds for the whole Church: every management permission but bills. */
const ADMIN_HELD: HeldPermission[] = [
  'core:church-settings.view',
  'core:church-settings.change',
  'core:modules.view',
  'core:modules.change',
  'core:calendar.view',
  'core:calendar.change',
  'core:event-templates.view',
  'core:event-templates.change',
  'core:ministries.view',
  'core:ministries.change',
  'core:ministry-structure.view',
  'core:ministry-structure.change',
  'core:ministry-members.view',
  'core:ministry-members.change',
  'core:people.view',
  'core:invitations.view',
  'core:invitations.change',
  'scheduling:schedules.view',
  'scheduling:schedules.change',
  'scheduling:availability.view',
  'scheduling:availability.change',
  'scheduling:usual-setup.view',
  'scheduling:usual-setup.change',
  'scheduling:swap-requests.view',
  'scheduling:swap-requests.change',
  'scheduling:ministry-settings.change',
  'scheduling:ministry-minutes.change',
];

/** What a Ministry Leader holds in each Ministry they lead. */
const LEADER_HELD: HeldPermission[] = [
  'core:ministries.view',
  'core:ministry-structure.view',
  'core:ministry-structure.change',
  'core:ministry-members.view',
  'core:people.view',
  'core:invitations.view',
  'scheduling:schedules.view',
  'scheduling:schedules.change',
  'scheduling:availability.view',
  'scheduling:availability.change',
  'scheduling:usual-setup.view',
  'scheduling:usual-setup.change',
  'scheduling:swap-requests.view',
  'scheduling:swap-requests.change',
  'scheduling:ministry-minutes.change',
];

const MEMBER_OWN: OwnPermission[] = [
  'core:own-notifications.view',
  'core:own-notifications.change',
  'core:own-access-roles.change',
];

const VOLUNTEER_OWN: OwnPermission[] = [
  'core:own-dashboard.view',
  'scheduling:own-schedule.view',
  'scheduling:own-availability.view',
  'scheduling:own-availability.change',
  'scheduling:own-swap-requests.change',
];

interface FixtureRulesInput {
  churchId: string;
  isChurchAdmin: boolean;
  seesBills: boolean;
  ministryIds: string[];
  hasVolunteerMembership: boolean;
}

function fixtureRules({
  churchId,
  isChurchAdmin,
  seesBills,
  ministryIds,
  hasVolunteerMembership,
}: FixtureRulesInput): GetCallerCapabilities200['rules'] {
  const held = new Map<HeldPermission, Record<string, unknown>[]>();
  const hold = (permission: HeldPermission, condition: object) => {
    held.set(permission, [
      ...(held.get(permission) ?? []),
      condition as Record<string, unknown>,
    ]);
  };
  if (isChurchAdmin) {
    hold('core:access-roles.change', {
      churchId,
      accessRole: 'admin',
      isSelf: false,
    });
    hold('core:access-roles.change', {
      churchId,
      accessRole: 'ministry-leader',
    });
    for (const permission of ADMIN_HELD) hold(permission, { churchId });
  }
  if (seesBills) {
    hold('billing:bills.view', { churchId });
    hold('billing:bills.change', { churchId });
  }
  for (const ministryId of ministryIds) {
    for (const permission of LEADER_HELD) {
      hold(permission, { churchId, ministryId });
    }
    hold('core:ministry-members.change', {
      churchId,
      ministryId,
      ministryAccessLevel: 'volunteer',
      operation: { in: ['add', 'editRoles', 'endMembership'] },
    });
    hold('core:invitations.change', {
      churchId,
      ministryId,
      ministryAccessLevel: 'volunteer',
    });
  }
  return {
    version: 1,
    scopeId: churchId,
    held: [...held].map(
      ([permission, conditions]): GetCallerCapabilities200RulesHeldItem => ({
        permission,
        conditions:
          conditions as GetCallerCapabilities200RulesHeldItem['conditions'],
      }),
    ),
    own: [...MEMBER_OWN, ...(hasVolunteerMembership ? VOLUNTEER_OWN : [])],
  };
}

/** The server leaves out every permission of a Module that is off. */
function withoutScheduling(
  rules: GetCallerCapabilities200['rules'],
): GetCallerCapabilities200['rules'] {
  return {
    ...rules,
    held: rules.held.filter(
      ({ permission }) => !permission.startsWith('scheduling:'),
    ),
    own: rules.own.filter(
      (permission) => !permission.startsWith('scheduling:'),
    ),
  };
}

/** The server leaves out the `change` permissions of a Module that is locked. */
function withoutSchedulingChanges(
  rules: GetCallerCapabilities200['rules'],
): GetCallerCapabilities200['rules'] {
  const isChange = (permission: string) =>
    permission.startsWith('scheduling:') && permission.endsWith('.change');
  return {
    ...rules,
    held: rules.held.filter(({ permission }) => !isChange(permission)),
    own: rules.own.filter((permission) => !isChange(permission)),
  };
}

/** A `getCallerCapabilities` response for one persona, defaulting to a plain Church Member. */
export function callerCapabilitiesFixture({
  isChurchAdmin = false,
  ledMinistries = 0,
  ledMinistryIds,
  hasVolunteerMembership = false,
  churchId = DEFAULT_CHURCH_ID,
  rules,
  schedulingOff = false,
  schedulingLocked = false,
  schedulingLockWaiting = false,
  seesBills = false,
  memberId = CALLER_MEMBER_ID,
}: CallerCapabilitiesFixtureInput = {}): GetCallerCapabilities200 {
  const ministryIds =
    ledMinistryIds ??
    Array.from(
      { length: ledMinistries },
      (_, index) => `ministry-${index + 1}`,
    );
  const sent =
    rules ??
    fixtureRules({
      churchId,
      isChurchAdmin,
      ministryIds,
      hasVolunteerMembership,
      seesBills,
    });
  return {
    churchId,
    memberId,
    modulesOn: schedulingOff ? [] : ['scheduling'],
    moduleLocks: schedulingOff
      ? []
      : [
          {
            module: 'scheduling',
            locked: schedulingLocked,
            lockWaiting: schedulingLockWaiting,
          },
        ],
    rules: schedulingOff
      ? withoutScheduling(sent)
      : schedulingLocked
        ? withoutSchedulingChanges(sent)
        : sent,
  };
}

/**
 * Stand-in for `callerCapabilitiesApi`; wire it in with
 * `vi.mock('@/utils/api-instances', async () => ({ callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities')).callerCapabilitiesApiMock }))`.
 */
export const callerCapabilitiesApiMock = {
  getCallerCapabilities: vi.fn(),
};

interface CallerCapabilitiesStateInput {
  isChurchAdmin?: boolean;
  leadsMinistries?: boolean;
  hasVolunteerMembership?: boolean;
  isResolving?: boolean;
  schedulingOff?: boolean;
  seesBills?: boolean;
}

/**
 * What `useCallerCapabilities` returns for one persona, its access read from the
 * rules `callerCapabilitiesFixture` sends; while resolving, nothing is held.
 */
export function callerCapabilitiesState({
  isChurchAdmin = false,
  leadsMinistries = false,
  hasVolunteerMembership = false,
  isResolving = false,
  schedulingOff = false,
  seesBills = false,
}: CallerCapabilitiesStateInput = {}): CallerCapabilitiesState {
  const answer = callerCapabilitiesFixture({
    isChurchAdmin,
    ledMinistries: leadsMinistries ? 1 : 0,
    hasVolunteerMembership,
    schedulingOff,
    seesBills,
  });
  return {
    isResolving,
    isError: false,
    retry: vi.fn(),
    access: new RulesAccess<CallerRecords, OwnPermission>({
      rules: isResolving ? undefined : answer.rules,
      scopeId: DEFAULT_CHURCH_ID,
    }),
    rulesKey: isResolving ? '' : JSON.stringify(answer.rules),
    modulesOn: isResolving ? undefined : answer.modulesOn,
  };
}
