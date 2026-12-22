import { m } from '@church/i18n/messages';
import { formatCalendarDay } from '@lunalabs/time';
import type { BillingEmailPayload } from '../../domain/contracts/infrastructure/billing-email-sender';
import type {
  BillingModuleNameInput,
  BillingPriceInput,
  TrialEndingContentInput,
} from '../../domain/contracts/infrastructure/billing-email-templates';
import type { EmailContent } from '@/modules/core/domain/contracts/infrastructure/email-layout';
import type { EmailTemplates } from '@/modules/core/domain/contracts/infrastructure/email-templates';

/** Billing's wording, one template per kind it emails. */
export const billingEmailTemplates: EmailTemplates<BillingEmailPayload> = {
  'billing.trial-ending': { content: trialEndingContent },
};

/** A paid Module's name as Módulos shows it; its prefix for one this build doesn't know. */
export function billingModuleName({
  module,
  locale,
}: BillingModuleNameInput): string {
  return module === 'scheduling'
    ? m.church_modules_scheduling_name({}, { locale })
    : module;
}

/** Whole reais, tax included, as Módulos shows a list price. */
export function billingPrice({
  priceReais,
  locale,
}: BillingPriceInput): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(priceReais);
}

/** Title and body reuse the bell's catalog keys, so both channels agree. */
function trialEndingContent({
  payload,
  locale,
}: TrialEndingContentInput): EmailContent {
  const options = { locale };
  const { churchName, module, lastDay, priceReais } = payload;
  const moduleName = billingModuleName({ module, locale });
  const subject = m.notification_trial_ending_title(
    { moduleName, date: formatCalendarDay({ day: lastDay }) },
    options,
  );
  const firstName = payload.recipientFirstName.trim();
  return {
    subject,
    greeting: firstName
      ? m.email_greeting_notification({ firstName }, options)
      : m.email_greeting_transactional({}, options),
    heading: subject,
    facts: [
      priceReais === null
        ? m.notification_trial_ending_body_no_price({}, options)
        : m.notification_trial_ending_body(
            { price: billingPrice({ priceReais, locale }) },
            options,
          ),
    ],
    footer: m.email_footer_billing({ churchName }, options),
  };
}
