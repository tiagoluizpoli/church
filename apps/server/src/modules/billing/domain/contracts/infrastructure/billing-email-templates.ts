import type { TrialEndingEmail } from './billing-email-sender';
import type { EmailLocale } from '@/modules/core/domain/contracts/infrastructure/email-sender';

export interface TrialEndingContentInput {
  payload: TrialEndingEmail;
  locale: EmailLocale;
}

export interface BillingModuleNameInput {
  module: string;
  locale: EmailLocale;
}

export interface BillingPriceInput {
  priceReais: number;
  locale: EmailLocale;
}
