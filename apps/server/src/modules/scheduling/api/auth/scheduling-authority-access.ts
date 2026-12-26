/**
 * Scheduling's request guards for its own records, over Core's: 403 for a caller
 * who holds the permission nowhere, then 404 for a record they may not reach,
 * indistinguishable from a missing one.
 */

import type {
  AssertParticipationScopeInput,
  AssertShiftScopeInput,
  CreateOwnPermissionHookInput,
} from './scheduling-authority-access.types';
import {
  assertOwnVolunteerPermission,
  assertPermissionHeld,
} from '@/modules/core/api/auth/permission-access';
import type { PermissionHook } from '@/modules/core/api/auth/permission-access.types';
import { requestCaller } from '@/modules/core/api/utils/request-caller';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/** The permission over the Shift's Ministry. */
export async function assertShiftScope({
  schedulingAuthority,
  shiftId,
  ...access
}: AssertShiftScopeInput): Promise<void> {
  await assertPermissionHeld(access);
  const { allowed } = await schedulingAuthority.decideShiftPermission({
    ...requestCaller(access),
    permission: access.permission,
    shiftId,
  });
  if (!allowed) throw new RefusalError({ code: 'NOT_FOUND' });
}

/** The permission over the Ministry Participation's Ministry. */
export async function assertParticipationScope({
  schedulingAuthority,
  participationId,
  ...access
}: AssertParticipationScopeInput): Promise<void> {
  await assertPermissionHeld(access);
  const { allowed } = await schedulingAuthority.decideParticipationPermission({
    ...requestCaller(access),
    permission: access.permission,
    participationId,
  });
  if (!allowed) throw new RefusalError({ code: 'NOT_FOUND' });
}

/**
 * Asks each route's own `config.ownPermission` about the caller's own Volunteer
 * profile, before the input is read: 403 for a caller who doesn't serve, and for
 * a route that names none.
 */
export function createOwnPermissionHook({
  authorityGuard,
}: CreateOwnPermissionHookInput): PermissionHook {
  return async (request) => {
    const { ownPermission: permission } = request.routeOptions.config;
    if (!permission) throw new RefusalError({ code: 'FORBIDDEN' });
    await assertOwnVolunteerPermission({ authorityGuard, request, permission });
  };
}
