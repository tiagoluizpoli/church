import type { Instant } from '@lunalabs/time';
import type {
  BillIssuedEmail,
  BillingEmailModulePrice,
  BillingEmailRange,
  BillingLockAppliedEmail,
  BillOverdueEmail,
  BillReopenedEmail,
  CourtesyEndingEmail,
  DebtStillOwedEmail,
  MemberRangeApproachingEmail,
  MemberRangeCrossedEmail,
  ModuleDataDeletionEmail,
  ModuleTurnedOffAutomaticallyEmail,
  PaymentAttemptFailedEmail,
  PaymentConfirmedEmail,
  PaymentMethodOnFileEmail,
  PaymentMethodStoppedEmail,
  PixAutomaticUnavailableEmail,
  PriceChangeEmail,
  TermsVersionEmail,
  TrialEndingEmail,
} from './billing-email-sender';
import type { EmailLocale } from '@/modules/core/domain/contracts/infrastructure/email-sender';

export interface CourtesyEndingContentInput {
  payload: CourtesyEndingEmail;
  locale: EmailLocale;
}

export interface TrialEndingContentInput {
  payload: TrialEndingEmail;
  locale: EmailLocale;
}

export interface BillingModuleNameInput {
  module: string;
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

export interface BillIssuedContentInput {
  payload: BillIssuedEmail;
  locale: EmailLocale;
}

export interface PaymentConfirmedContentInput {
  payload: PaymentConfirmedEmail;
  locale: EmailLocale;
}

export interface PaymentAttemptFailedContentInput {
  payload: PaymentAttemptFailedEmail;
  locale: EmailLocale;
}

export interface MoneyEmailFrameInput {
  payload: Pick<
    BillIssuedEmail,
    'recipientFirstName' | 'churchName' | 'toBillingEmail'
  >;
  locale: EmailLocale;
}

/** The greeting and footer a money-event email has, by whom it goes to. */
export interface MoneyEmailFrame {
  greeting: string;
  footer: string;
}

export interface MoneyEmailActionInput {
  payload: Pick<BillIssuedEmail, 'actionUrl' | 'toBillingEmail'>;
  locale: EmailLocale;
}

export interface PageActionInput {
  /** Null gives no button. */
  actionUrl: string | null;
  locale: EmailLocale;
}

export interface BillingActionInput {
  actionUrl: string;
  locale: EmailLocale;
}

export interface ChurchDayInput {
  instant: Instant;
  timeZone: string;
}

export interface LastAttemptFailedBodyInput {
  payload: Pick<PaymentAttemptFailedEmail, 'toBillingEmail'>;
  amount: string;
  date: string;
  locale: EmailLocale;
}

export interface PixAutomaticUnavailableContentInput {
  payload: PixAutomaticUnavailableEmail;
  locale: EmailLocale;
}

export interface PaymentMethodStoppedContentInput {
  payload: PaymentMethodStoppedEmail;
  locale: EmailLocale;
}

export interface PaymentMethodOnFileContentInput {
  payload: PaymentMethodOnFileEmail;
  locale: EmailLocale;
}

export interface BillOverdueContentInput {
  payload: BillOverdueEmail;
  locale: EmailLocale;
}

export interface BillReopenedContentInput {
  payload: BillReopenedEmail;
  locale: EmailLocale;
}

export interface BillingLockAppliedContentInput {
  payload: BillingLockAppliedEmail;
  locale: EmailLocale;
}

export interface ModuleTurnedOffAutomaticallyContentInput {
  payload: ModuleTurnedOffAutomaticallyEmail;
  locale: EmailLocale;
}

export interface DebtStillOwedContentInput {
  payload: DebtStillOwedEmail;
  locale: EmailLocale;
}

export interface GraceLinesInput {
  payload: Pick<BillOverdueEmail, 'nothingToLock' | 'hasPayer'> &
    Partial<Pick<BillOverdueEmail, 'stage' | 'lockOn'>>;
  locale: EmailLocale;
}
