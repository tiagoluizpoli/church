import type { Locale } from '@church/i18n/runtime';
import type { DomainError } from '@lunalabs/building-blocks';

export interface DomainErrorMessageInput {
  error: DomainError;
  locale: Locale;
}
