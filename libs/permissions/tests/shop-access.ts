import type { PermissionModule } from '@/permission-module';

/** A made-up shop, so the library is tested with no word of the app's own. */
export interface ShopRecords {
  'orders:order.view': { shopId: string; branchId: string | null };
  'orders:order.change': {
    shopId: string;
    branchId: string | null;
    status: 'open' | 'closed';
  };
  'orders:own-basket.change': { shopId: string; customerId: string };
}

export interface ShopFact {
  shopId: string;
}

export interface BranchFact extends ShopFact {
  branchId: string;
}

export interface CustomerFact extends ShopFact {
  customerId: string;
}

export interface ShopRoles {
  boss: ShopFact;
  clerk: BranchFact;
  customer: CustomerFact;
}

export interface ShopAccess {
  records: ShopRecords;
  roles: ShopRoles;
}

const inBranch = ({ shopId, branchId }: BranchFact) => [{ shopId, branchId }];

export const shopModule: PermissionModule<ShopAccess> = {
  permissions: {
    'orders:order.view': { kind: 'read', source: 'grant' },
    'orders:order.change': { kind: 'change', source: 'grant' },
    'orders:own-basket.change': { kind: 'change', source: 'fact' },
  },
  roles: {
    boss: {
      source: 'grant',
      everyPermission: ({ shopId }) => [{ shopId }],
    },
    clerk: { source: 'grant' },
    customer: { source: 'fact' },
  },
  holds: {
    clerk: {
      'orders:order.view': inBranch,
      'orders:order.change': ({ shopId, branchId }) => [
        { shopId, branchId, status: 'open' },
      ],
    },
    customer: {
      'orders:own-basket.change': ({ shopId, customerId }) => [
        { shopId, customerId },
      ],
    },
  },
};
