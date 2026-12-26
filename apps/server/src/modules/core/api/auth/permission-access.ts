/**
 * The permission guards every Module's controllers share. Each one is an assertion: it
 * returns when the caller may go on and throws a `RefusalError` the global error
 * handler answers. The order is fixed here: 403 `MODULE_OFF` to any member
 * when the permission's Module is off in the Active Church, then 403
 * `MODULE_LOCKED` for a `change` permission of a Module that is locked there,
 * before the permission and the record are looked at, also where the route
 * would answer 404; then 403 when the caller holds the permission nowhere, then 404 for an
 * object they may not reach, indistinguishable from a missing one.
 */
import type { MinistryId } from '../../domain/branded-ids/ministry-id';
import type { VolunteerId } from '../../domain/branded-ids/volunteer-id';
import type {
  AskedQuestion,
  ListAccess,
  ReachPermission,
} from '../../domain/permissions/permission-question';
import { recordQuestion } from '../../domain/permissions/record-question';
import { requestCaller } from '../utils/request-caller';
import type {
  AssertMinistryPermissionInput,
  AssertOwnVolunteerPermissionInput,
  AssertPermissionHeldInput,
  AssertPermissionInput,
  CreateRoutePermissionHookInput,
  PermissionHook,
  RefusalOfInput,
  RequireListAccessInput,
  ResolvePermittedMinistryInput,
} from './permission-access.types';
import { RefusalError } from '@/shared/api/utils/refusal-error';

/**
 * What a refused decision answers: `MODULE_OFF` or `MODULE_LOCKED` whatever the
 * route would say.
 */
export function refusalOf({
  decision,
  otherwise,
}: RefusalOfInput): RefusalError {
  const reason = decision.allowed ? null : decision.reason;
  const isModuleState = reason === 'MODULE_OFF' || reason === 'MODULE_LOCKED';
  return new RefusalError({ code: isModuleState ? reason : otherwise });
}

/** 403 for a caller who may not do this to this record. */
export async function assertPermission<TQuestion extends AskedQuestion>({
  authorityGuard,
  request,
  question,
}: AssertPermissionInput<TQuestion>): Promise<void> {
  const decision = await authorityGuard.decidePermission({
    ...requestCaller({ request }),
    question,
  });
  if (!decision.allowed) throw refusalOf({ decision, otherwise: 'FORBIDDEN' });
}

/** 403 for a caller who could do this to no record; the record is still to be asked. */
export async function assertPermissionHeld<TQuestion extends AskedQuestion>({
  authorityGuard,
  request,
  permission,
}: AssertPermissionHeldInput<TQuestion>): Promise<void> {
  const decision = await authorityGuard.decidePermissionAnywhere({
    ...requestCaller({ request }),
    permission,
  });
  if (!decision.allowed) throw refusalOf({ decision, otherwise: 'FORBIDDEN' });
}

/** The function check (403), then 404 for a Ministry out of reach or missing. */
export async function assertMinistryPermission<
  TQuestion extends AskedQuestion,
>({
  ministryId,
  ...held
}: AssertMinistryPermissionInput<TQuestion>): Promise<void> {
  await assertPermissionHeld(held);
  const { authorityGuard, request, permission } = held;
  const decision = await authorityGuard.decideMinistryPermission({
    ...requestCaller({ request }),
    permission,
    ministryId,
  });
  if (!decision.allowed) throw refusalOf({ decision, otherwise: 'NOT_FOUND' });
}

/**
 * `assertMinistryPermission` for a route that never answers 403: a caller who
 * holds the permission nowhere gets the 404 of a missing Ministry.
 */
export async function assertPermittedMinistry<TQuestion extends AskedQuestion>(
  access: AssertMinistryPermissionInput<TQuestion>,
): Promise<void> {
  const { authorityGuard, request, permission, ministryId } = access;
  const asked = { ...requestCaller({ request }), permission };
  const held = await authorityGuard.decidePermissionAnywhere(asked);
  const decision = held.allowed
    ? await authorityGuard.decideMinistryPermission({ ...asked, ministryId })
    : held;
  if (!decision.allowed) throw refusalOf({ decision, otherwise: 'NOT_FOUND' });
}

/**
 * `assertMinistryPermission`, then an archived Ministry is 404 too. Returns the
 * Ministry.
 */
export async function resolvePermittedMinistry<
  TQuestion extends AskedQuestion,
>({
  ministryManager,
  ...access
}: ResolvePermittedMinistryInput<TQuestion>): Promise<MinistryId> {
  const { ministryId, request } = access;
  await assertMinistryPermission(access);
  await ministryManager.getActive({ churchId: request.churchId, ministryId });
  return ministryId;
}

/** 403 for a caller who doesn't hold it over their own Volunteer profile. */
export async function assertOwnVolunteerPermission<
  TQuestion extends AskedQuestion,
>({
  permission,
  ...access
}: AssertOwnVolunteerPermissionInput<TQuestion>): Promise<void> {
  await assertPermissionHeld({ ...access, permission });
  const { churchId, volunteerId } = access.request;
  // Held only by who serves, so the caller's own profile is there to ask about.
  const record = { churchId, volunteerId: volunteerId as VolunteerId };
  const question = recordQuestion<TQuestion>({ permission, record });
  await assertPermission({ ...access, question });
}

/** 403 for a caller who may see none of it, then what narrows the list to theirs. */
export async function requireListAccess<
  TQuestion extends AskedQuestion,
  TPermission extends ReachPermission<TQuestion>,
>({
  permission,
  ...asked
}: RequireListAccessInput<TQuestion, TPermission>): Promise<
  ListAccess<TQuestion, TPermission>
> {
  const { authorityGuard, request } = asked;
  const caller = requestCaller({ request });
  // One read of the caller answers both. Facts that don't fit the Active Church
  // hold nothing, so they get the 403 too.
  const access = await authorityGuard.resolveAccess(caller);
  const heldIn = access.conditionsFor({ permission });
  if (heldIn.length > 0) return { access, permission };
  // Only to say why: the caller is the request's own, so nothing is read again.
  const decision = await authorityGuard.decidePermissionAnywhere({
    ...caller,
    permission,
  });
  throw refusalOf({ decision, otherwise: 'FORBIDDEN' });
}

/**
 * Asks each route's own `config.permission` about the Active Church or the
 * caller's own records: 403 when it is refused, and for a route that names none.
 * As a controller's `preValidation` hook (after Active Church) it gates every
 * route before its input is validated; as a `preHandler`, after.
 */
export function createRoutePermissionHook({
  authorityGuard,
}: CreateRoutePermissionHookInput): PermissionHook {
  return async (request) => {
    const { churchId, userId, routeOptions } = request;
    const { permission } = routeOptions.config;
    if (!permission) throw new RefusalError({ code: 'FORBIDDEN' });
    const question = { permission, record: { churchId, userId } };
    await assertPermission({ authorityGuard, request, question });
  };
}
