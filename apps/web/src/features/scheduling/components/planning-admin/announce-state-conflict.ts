import { isAxiosError } from 'axios';
import { toast } from 'sonner';
import { requestErrorMessage } from '@/shared/utils/request-error-message';

interface AnnounceStateConflictInput {
  error: unknown;
}

const STATE_CONFLICTS = new Set([
  'ILLEGAL_STATE_TRANSITION',
  'EVENT_CANCELLED',
]);

/**
 * A refusal because the Cycle or Event changed elsewhere: the refresh that
 * follows hides the dialog that asked, so its reason goes in a toast that
 * outlives it.
 */
export function announceStateConflict({
  error,
}: AnnounceStateConflictInput): void {
  const code = isAxiosError<{ error?: string }>(error)
    ? error.response?.data?.error
    : undefined;
  if (code && STATE_CONFLICTS.has(code)) {
    toast.error(requestErrorMessage(error));
  }
}
