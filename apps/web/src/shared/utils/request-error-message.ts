import { m } from '@church/i18n/messages';
import { isAxiosError } from 'axios';

interface RequestErrorInput {
  error: unknown;
}

/**
 * The server's translated envelope message, else the translated generic error;
 * axios' own English text (network failure, status line) is never shown.
 */
export function requestErrorMessage(error: unknown): string {
  const message = isAxiosError<{ message?: unknown }>(error)
    ? error.response?.data?.message
    : undefined;
  return typeof message === 'string' && message
    ? message
    : m.common_generic_error();
}

/** The server's envelope error code (`MINISTRY_NOT_FOUND`), if the request got one. */
export function requestErrorCode({
  error,
}: RequestErrorInput): string | undefined {
  const code = isAxiosError<{ error?: unknown }>(error)
    ? error.response?.data?.error
    : undefined;
  return typeof code === 'string' ? code : undefined;
}
