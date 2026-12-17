import { PermissionCatalog } from '@lunalabs/permissions';
import type { CoreHeldRole, CorePermissionRecords } from './core-access';
import { corePermissions } from './core-permissions';

/**
 * Core's permissions alone, for an authority manager built without the whole
 * catalog. It answers "no" to anything another Module declares; the composition
 * root always injects the catalog of every Module.
 */
export const corePermissionCatalog = new PermissionCatalog<
  CorePermissionRecords,
  CoreHeldRole
>({ modules: [corePermissions] });
