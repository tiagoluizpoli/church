import type {
  ChurchScoped,
  CoreAccess,
} from '@/modules/core/domain/permissions/core-access';

/** Billing's permissions, and the record each one is checked against. */
export interface BillingPermissionRecords {
  'billing:bills.view': ChurchScoped;
  'billing:bills.change': ChurchScoped;
}

export interface BillingAccess {
  records: BillingPermissionRecords;
  roles: { finance: ChurchScoped };
}

/** What Billing may name: its own words and Core's. */
export interface BillingKnownAccess {
  records: BillingAccess['records'] & CoreAccess['records'];
  roles: BillingAccess['roles'] & CoreAccess['roles'];
}
