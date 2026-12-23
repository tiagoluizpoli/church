import type {
  BillingEmailModulePrice,
  BillingEmailRange,
  MemberRangeApproachingEmail,
  MemberRangeCrossedEmail,
  ModuleDataDeletionEmail,
  PriceChangeEmail,
  TermsVersionEmail,
  TrialEndingEmail,
} from './billing-email-sender';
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

export interface MemberRangeApproachingContentInput {
  payload: MemberRangeApproachingEmail;
  locale: EmailLocale;
}

export interface MemberRangeCrossedContentInput {
  payload: MemberRangeCrossedEmail;
  locale: EmailLocale;
}

export interface PriceChangeContentInput {
  payload: PriceChangeEmail;
  locale: EmailLocale;
}

export interface ModuleDataDeletionContentInput {
  payload: ModuleDataDeletionEmail;
  locale: EmailLocale;
}

export interface TermsVersionContentInput {
  payload: TermsVersionEmail;
  locale: EmailLocale;
}

export interface BillingRangeInput {
  range: BillingEmailRange;
  locale: EmailLocale;
}

export interface BillingModulePricesInput {
  modules: readonly BillingEmailModulePrice[];
  locale: EmailLocale;
}

export interface BillingGreetingInput {
  recipientFirstName: string;
  locale: EmailLocale;
}
