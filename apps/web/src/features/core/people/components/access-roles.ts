import { m } from '@church/i18n/messages';
import type { ChurchRoleCopy } from '@/features/core/people/components/person-access-tab.types';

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

/** The Church-wide roles in the order the list, its filter and the chip name them. */
export const CHURCH_WIDE_ROLE_ORDER = ['owner', 'admin', 'finance'] as const;

/** Held Church-wide roles in that order, any role this version doesn't know last, as sent. */
export function inRoleOrder(roles: readonly string[]): string[] {
  const rank = (role: string) => {
    const at = CHURCH_WIDE_ROLE_ORDER.indexOf(
      role as (typeof CHURCH_WIDE_ROLE_ORDER)[number],
    );
    return at === -1 ? CHURCH_WIDE_ROLE_ORDER.length : at;
  };
  return roles.toSorted((a, b) => rank(a) - rank(b));
}

/** A held role by its name on screen; one this version doesn't know shows as sent, never hidden. */
export function accessRoleName(role: string): string {
  if (role === 'owner') return m.access_role_owner();
  return isChurchRole(role) ? CHURCH_ROLES[role].name() : role;
}
