import type {
  ActiveChurchPreValidation,
  CreateActiveChurchPreValidationInput,
  RegisterActiveChurchPreValidationInput,
} from './active-church-pre-validation.types';
import { requireSession } from './require-session';
import { resolveActiveChurchAndPersist } from './resolve-active-church-and-persist';
import { activeChurchErrorResponses } from '@/shared/api/dtos/error-response.dto';
import { declareRefusals } from '@/shared/api/utils/declare-refusals';
import { refuse } from '@/shared/api/utils/refuse';

/**
 * The one Active-Church resolution every protected controller registers as
 * its `preValidation` hook — replaces the six duplicated hooks that each
 * derived Church by looking up the requester's Volunteer row. Resolves
 * Church from the session's active organization, revalidating Church
 * Membership on every call, and persists an auto-selected Church back onto
 * the session when the caller had exactly one Membership and none active.
 */
export function createActiveChurchPreValidation(
  input: CreateActiveChurchPreValidationInput,
): ActiveChurchPreValidation {
  const { resolver, sessionGateway, requireVolunteer = false } = input;

  // named-parameters-ignore: Fastify preValidation hook signature (request, reply)
  return async (request, reply) => {
    const session = await requireSession({ sessionGateway, request });
    const { userId, activeOrganizationId } = session;
    const resolution = await resolveActiveChurchAndPersist({
      resolver,
      sessionGateway,
      request,
      userId,
      activeOrganizationId,
    });

    if (resolution.status === 'selection_required') {
      return refuse({
        reply,
        request,
        code: 'ACTIVE_CHURCH_SELECTION_REQUIRED',
      });
    }

    if (resolution.status === 'no_membership') {
      // A stale active organization, if any, was already cleared by
      // resolveActiveChurchAndPersist above.
      return refuse({ reply, request, code: 'FORBIDDEN' });
    }

    if (requireVolunteer && !resolution.hasVolunteerMembership) {
      return refuse({ reply, request, code: 'FORBIDDEN' });
    }

    request.userId = userId;
    request.churchId = resolution.churchId;
    request.actor = resolution.actor;
    if (resolution.volunteerId) {
      request.volunteerId = resolution.volunteerId;
    }
  };
}

/**
 * Guards every route the controller registers after this call with the
 * Active Church hook, and declares the hook's 409 on each of them.
 */
export function registerActiveChurchPreValidation({
  app,
  ...input
}: RegisterActiveChurchPreValidationInput): void {
  app.addHook('onRoute', (routeOptions) => {
    routeOptions.schema = declareRefusals({
      schema: routeOptions.schema,
      refusals: activeChurchErrorResponses,
    });
  });
  app.addHook('preValidation', createActiveChurchPreValidation(input));
}
