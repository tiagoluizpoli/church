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
  hasVolunteerMembership?: boolean;
  /** The Active Church the answer is for. */
  churchId?: string;
  /** The rules as sent; by default, what the server's catalog gives the flags above. */
  rules?: GetCallerCapabilities200['rules'];
}

/** What an Admin holds for the whole Church: every management permission but bills. */
const ADMIN_HELD: HeldPermission[] = [
  'core:church-settings.view',
  'core:church-settings.change',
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
];

const MEMBER_OWN: OwnPermission[] = [
  'core:own-notifications.view',
  'core:own-notifications.change',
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
  ministryIds: string[];
  hasVolunteerMembership: boolean;
}

function fixtureRules({
  churchId,
  isChurchAdmin,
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
      accessRole: { in: ['admin', 'ministry-leader'] },
    });
    for (const permission of ADMIN_HELD) hold(permission, { churchId });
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

/** A `getCallerCapabilities` response for one persona, defaulting to a plain Church Member. */
export function callerCapabilitiesFixture({
  isChurchAdmin = false,
  ledMinistries = 0,
  hasVolunteerMembership = false,
  churchId = DEFAULT_CHURCH_ID,
  rules,
}: CallerCapabilitiesFixtureInput = {}): GetCallerCapabilities200 {
  const led = Array.from({ length: ledMinistries }, (_, index) => ({
    ministryId: `ministry-${index + 1}`,
    name: `Ministry ${index + 1}`,
  }));
  return {
    churchId,
    isChurchAdmin,
    ledMinistries: led,
    hasVolunteerMembership,
    rules:
      rules ??
      fixtureRules({
        churchId,
        isChurchAdmin,
        ministryIds: led.map(({ ministryId }) => ministryId),
        hasVolunteerMembership,
      }),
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
}: CallerCapabilitiesStateInput = {}): CallerCapabilitiesState {
  const answer = callerCapabilitiesFixture({
    isChurchAdmin,
    ledMinistries: leadsMinistries ? 1 : 0,
    hasVolunteerMembership,
  });
  return {
    isChurchAdmin,
    leadsMinistries,
    hasVolunteerMembership,
    ledMinistryIds: [],
    isResolving,
    isError: false,
    retry: vi.fn(),
    access: new RulesAccess<CallerRecords, OwnPermission>({
      rules: isResolving ? undefined : answer.rules,
      scopeId: DEFAULT_CHURCH_ID,
    }),
    rulesKey: isResolving ? '' : JSON.stringify(answer.rules),
  };
}
