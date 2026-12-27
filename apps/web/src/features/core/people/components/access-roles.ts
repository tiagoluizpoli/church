import { m } from '@church/i18n/messages';
import type {
  ChurchRoleCopy,
  LeaderAllowsInput,
} from '@/features/core/people/components/person-access-tab.types';

/** The Church-wide Access Roles one person gives another, in the order the dialog lists them. */
export const CHURCH_ROLES: Record<'admin' | 'finance', ChurchRoleCopy> = {
  admin: {
    name: m.access_role_admin,
    module: m.access_role_module_core,
    allows: m.access_role_admin_allows,
    taken: m.person_access_take_admin_description,
    dropped: m.person_access_drop_admin_description,
  },
  finance: {
    name: m.access_role_finance,
    module: m.access_role_module_billing,
    allows: m.access_role_finance_allows,
    taken: m.person_access_take_finance_description,
    dropped: m.person_access_drop_finance_description,
  },
};

export function isChurchRole(role: string): role is keyof typeof CHURCH_ROLES {
  return Object.hasOwn(CHURCH_ROLES, role);
}

/** What leading a Ministry allows; no word on schedules while Scheduling is off. */
export function leaderAllows({ schedulingOff }: LeaderAllowsInput): string {
  return schedulingOff
    ? m.access_role_leader_allows_scheduling_off()
    : m.access_role_leader_allows();
}

/** The Church-wide roles in the order the list and its filter name them. */
export const CHURCH_WIDE_ROLE_ORDER = ['owner', 'admin', 'finance'] as const;

/** A held role by its name on screen; one this version doesn't know shows as sent, never hidden. */
export function accessRoleName(role: string): string {
  if (role === 'owner') return m.access_role_owner();
  return isChurchRole(role) ? CHURCH_ROLES[role].name() : role;
}

/** What a held Church-wide role allows; nothing for one this version doesn't know. */
export function churchRoleAllows(role: string): string | undefined {
  if (role === 'owner') return m.access_role_owner_allows();
  return isChurchRole(role) ? CHURCH_ROLES[role].allows() : undefined;
}
