import { z } from 'zod';
import { serviceUnavailableResponseSchema } from './service-unavailable.dto';
import { requestValidationErrorResponseSchema } from './validation-error.dto';

/** The `{ error, message }` body every refusal sends (`refuse` and the global error handler). */
export const errorResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
});

/**
 * Any refusal a route sends but has not declared for that status yet: the
 * `{ error, message }` envelope plus whatever facts its code carries, kept
 * as sent.
 */
export const refusalResponseSchema = z.looseObject({
  error: z.string(),
  message: z.string(),
});

/** What a session lookup refuses with: no session (401), auth backend down (503). */
export const sessionErrorResponses = {
  401: errorResponseSchema,
  503: serviceUnavailableResponseSchema,
};

/** What the Active Church hook refuses with: the session refusals, or no Church Membership (403). */
export const authErrorResponses = {
  ...sessionErrorResponses,
  403: errorResponseSchema,
};

/** The Active Church hook's own 409: no Church chosen yet among several Memberships. */
export const activeChurchSelectionRequiredResponseSchema = z.object({
  error: z.enum(['ACTIVE_CHURCH_SELECTION_REQUIRED']),
  message: z.string(),
});

/**
 * What the Active Church hook adds to the session refusals; `declareRefusals`
 * attaches it to every route the hook guards.
 */
export const activeChurchErrorResponses = {
  409: activeChurchSelectionRequiredResponseSchema,
};

/** What the request validator refuses with; attached to every route it validates. */
export const requestValidationErrorResponses = {
  422: requestValidationErrorResponseSchema,
};

/** The Origin check's 403: a browser request from an Origin this API doesn't allow. */
export const forbiddenOriginResponseSchema = z.object({
  error: z.enum(['FORBIDDEN']),
  message: z.string(),
});

/** What the Origin check refuses a non-GET request with; routes without a 403 get it. */
export const originErrorResponses = {
  403: forbiddenOriginResponseSchema,
};
