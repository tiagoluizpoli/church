import { isAxiosError } from 'axios';
import type { CoverSwapRequest409 } from '@/infrastructure/api/churchAPI.schemas';

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

function statusOf(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}

/** A refusal: 409 (not allowed in the current state). */
export function isConflict(error: unknown): boolean {
  return statusOf(error) === HTTP_CONFLICT;
}

/** The target is gone or never existed: 404. */
export function isNotFound(error: unknown): boolean {
  return statusOf(error) === HTTP_NOT_FOUND;
}

/** A swap request action is stale when refused (409) or when its target is gone (404). */
export function isStaleRequest(error: unknown): boolean {
  return isConflict(error) || isNotFound(error);
}

/** A board rule refused the chosen person (409 HARD_CONSTRAINT_VIOLATION). */
export function isHardConstraint(error: unknown): boolean {
  return (
    isConflict(error) &&
    isAxiosError(error) &&
    (error.response?.data as CoverSwapRequest409 | undefined)?.error ===
      'HARD_CONSTRAINT_VIOLATION'
  );
}
