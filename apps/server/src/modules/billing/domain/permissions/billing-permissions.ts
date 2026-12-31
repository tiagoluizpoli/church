import type { PermissionModule } from '@lunalabs/permissions';
import type { BillingAccess, BillingKnownAccess } from './billing-access';
import type { ChurchScoped } from '@/modules/core/domain/permissions/core-access';

const inChurch = ({ churchId }: ChurchScoped) => [{ churchId }];

/** Finance is given and taken away by `grantAccessRole` and `revokeAccessRole`. */
export const billingGrantedChurchRoles: readonly string[] = ['finance'];

/**
 * Billing's permissions and its Access Role, Finance. The Owner holds bills by
 * derivation, an Admin doesn't, only the Owner grants Finance, and its holder
 * may drop it.
 */
export const billingPermissions: PermissionModule<
  BillingAccess,
  BillingKnownAccess
> = {
  permissions: {
    'billing:bills.view': {
      kind: 'read',
      source: 'grant',
      withheldFrom: ['admin'],
    },
    'billing:bills.change': {
      kind: 'change',
      source: 'grant',
      withheldFrom: ['admin'],
    },
  },
  roles: { finance: { source: 'grant' } },
  holds: {
    finance: {
      'billing:bills.view': inChurch,
      'billing:bills.change': inChurch,
    },
    // Nobody gives themselves Finance; its holder may drop it.
    owner: {
      'core:access-roles.change': ({ churchId }) => [
        { churchId, accessRole: 'finance', isSelf: false },
      ],
    },
    member: {
      'core:own-access-roles.change': ({ churchId }) => [
        { churchId, accessRole: 'finance', isSelf: true },
      ],
    },
  },
};
