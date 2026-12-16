import type { Locale } from '@lunalabs/time';
import type { ChurchRecipient } from '@/modules/core/domain/contracts/application/church-notifications';
import type { AddressRecipient } from '@/modules/core/domain/contracts/infrastructure/email-sender';

export interface RecipientLocaleInput {
  recipient: ChurchRecipient | AddressRecipient;
  defaultLocale: Locale;
}
