import type { DomainError } from '@church/building-blocks';
import type { Locale } from '@church/i18n/runtime';

export interface DomainErrorMessageInput {
  error: DomainError;
  locale: Locale;
}
