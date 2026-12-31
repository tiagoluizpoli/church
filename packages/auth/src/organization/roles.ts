import type { Role } from 'better-auth/plugins/access';
import { memberAc } from 'better-auth/plugins/organization/access';

/**
 * The organization role set: `member` alone. Better Auth says who belongs to a
 * Church; what they may do there is an Access Role in `access_grant` (ADR-0023).
 *
 * Passing this object as the plugin's `roles` option replaces the default set
 * for *permission resolution* — `hasPermission` reads `options.roles` alone.
 * It does **not** narrow the endpoints' accepted-role validation, which unions
 * the plugin's own `{ admin, owner, member }` with these; `add-member` does not
 * validate the role at all. `assertConfiguredRole` closes that gap.
 */
export const organizationRoles = {
  member: memberAc,
} satisfies Record<string, Role>;

export type OrganizationRole = keyof typeof organizationRoles;

/** The role the creator of an organization receives, in place of `owner`. */
export const organizationCreatorRole: OrganizationRole = 'member';
