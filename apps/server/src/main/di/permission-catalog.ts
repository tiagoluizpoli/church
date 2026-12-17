import { PermissionCatalog } from '@lunalabs/permissions';
import type { ChurchHeldRole, ChurchRecords } from './permission-catalog.types';
import { billingPermissions } from '@/modules/billing/domain/permissions/billing-permissions';
import { corePermissions } from '@/modules/core/domain/permissions/core-permissions';
import { schedulingPermissions } from '@/modules/scheduling/domain/permissions/scheduling-permissions';

/** What every Module declares. Nothing asks it yet (#1711, #1712). */
export const permissionCatalog = new PermissionCatalog<
  ChurchRecords,
  ChurchHeldRole
>({
  modules: [corePermissions, schedulingPermissions, billingPermissions],
});
