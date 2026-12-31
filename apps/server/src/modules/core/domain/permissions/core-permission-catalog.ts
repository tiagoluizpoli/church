import { PermissionCatalog } from '@lunalabs/permissions';
import type { CoreHeldRole } from './core-access';
import { corePermissions } from './core-permissions';
import type { AskedRecord } from './permission-question';

/**
 * Core's permissions alone, for an authority manager built without the whole
 * catalog. It answers "no" to anything another Module declares; the composition
 * root always injects the catalog of every Module.
 */
export const corePermissionCatalog = new PermissionCatalog<
  Record<string, AskedRecord>,
  CoreHeldRole
>({ modules: [corePermissions] });
