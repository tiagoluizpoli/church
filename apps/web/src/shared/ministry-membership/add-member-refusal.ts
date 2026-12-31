import { m } from '@church/i18n/messages';
import { isAxiosError } from 'axios';
import type { AddMinistryMember409 } from '@/infrastructure/api/churchAPI.schemas';

/** The server's localized refusal (a 4xx), else a plain retry message. */
export function refusalMessage(error: unknown): string {
  const response = isAxiosError<Partial<AddMinistryMember409>>(error)
    ? error.response
    : undefined;
  const refused = response && response.status >= 400 && response.status < 500;
  return (refused && response.data?.message) || m.ministry_add_member_failed();
}
