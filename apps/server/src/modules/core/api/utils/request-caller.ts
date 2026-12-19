import type { AuthorityCaller } from '../../domain/contracts/application/authority-manager';
import type { ModulesOn } from '../../domain/module-state.types';
import type { RequestCallerInput } from './request-caller.types';

/** The one place a controller reads who asks: the caller Active Church resolution set. */
export function requestCaller({
  request: { churchId, userId, actor },
}: RequestCallerInput): AuthorityCaller {
  return { churchId, userId, actor };
}

/** The Modules on in the caller's Active Church, read with their Church Membership. */
export function requestModulesOn({
  request: { actor },
}: RequestCallerInput): ModulesOn {
  return actor?.churchMembership?.modulesOn ?? [];
}
