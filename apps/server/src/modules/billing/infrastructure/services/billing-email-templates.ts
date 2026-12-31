import {
  formatCentavos,
  formatListPrice,
  formatMemberCount,
  memberRangeText,
  sumPrices,
} from '@church/domain-rules/billing-wording';
import { m } from '@church/i18n/messages';
import { formatCalendarDay, formatMonthYear, today } from '@lunalabs/time';
import type { BillingEmailPayload } from '../../domain/contracts/infrastructure/billing-email-sender';
import type {
  BillIssuedContentInput,
  BillingActionInput,
  BillingGreetingInput,
  BillingLockAppliedContentInput,
  BillingModuleNameInput,
  BillingModulePricesInput,
  BillingRangeInput,
  BillOverdueContentInput,
  BillReopenedContentInput,
  ChurchDayInput,
  CourtesyEndingContentInput,
  DebtStillOwedContentInput,
  GraceLinesInput,
  LastAttemptFailedBodyInput,
  MemberRangeApproachingContentInput,
  MemberRangeCrossedContentInput,
  ModuleDataDeletionContentInput,
  ModuleTurnedOffAutomaticallyContentInput,
  MoneyEmailActionInput,
  MoneyEmailFrame,
  MoneyEmailFrameInput,
  PageActionInput,
  PaymentAttemptFailedContentInput,
  PaymentConfirmedContentInput,
  PaymentMethodOnFileContentInput,
  PaymentMethodStoppedContentInput,
  PixAutomaticUnavailableContentInput,
  PriceChangeContentInput,
  TermsVersionContentInput,
  TrialEndingContentInput,
} from '../../domain/contracts/infrastructure/billing-email-templates';
import type {
  EmailAction,
  EmailContent,
} from '@/modules/core/domain/contracts/infrastructure/email-layout';
import type { EmailTemplates } from '@/modules/core/domain/contracts/infrastructure/email-templates';

/** Billing's wording, one template per kind it emails. */
export const billingEmailTemplates: EmailTemplates<BillingEmailPayload> = {
  'billing.trial-ending': { content: trialEndingContent },
  'billing.courtesy-ending': { content: courtesyEndingContent },
  'billing.member-range-approaching': { content: rangeApproachingContent },
  'billing.member-range-crossed': { content: rangeCrossedContent },
  'billing.price-change': { content: priceChangeContent },
  'billing.terms-version': { content: termsVersionContent },
  'billing.module-data-deletion': { content: moduleDataDeletionContent },
  'billing.bill-issued': { content: billIssuedContent },
  'billing.payment-confirmed': { content: paymentConfirmedContent },
  'billing.payment-attempt-failed': { content: paymentAttemptFailedContent },
  'billing.pix-automatic-unavailable': {
    content: pixAutomaticUnavailableContent,
  },
  'billing.payment-method-stopped': { content: paymentMethodStoppedContent },
  'billing.payment-method-on-file': { content: paymentMethodOnFileContent },
  'billing.bill-overdue': { content: billOverdueContent },
  'billing.bill-reopened': { content: billReopenedContent },
  'billing.debt-still-owed': { content: debtStillOwedContent },
  'billing.lock-applied': { content: lockAppliedContent },
  'billing.module-turned-off-automatically': {
    content: moduleTurnedOffAutomaticallyContent,
  },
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

/** The button to Módulos; none without a URL. */
function modulesAction({
  actionUrl,
  locale,
}: PageActionInput): Pick<EmailContent, 'action'> {
  if (actionUrl === null) {
    return {};
  }
  const label = m.email_action_open_modules({}, { locale });
  return { action: { label, url: actionUrl } };
}

/** The button to Faturamento. */
function billingAction({ actionUrl, locale }: BillingActionInput): EmailAction {
  const label = m.email_action_open_billing({}, { locale });
  return { label, url: actionUrl };
}

/** An instant's day in the Church's time zone: an email names no hour. */
function churchDay({ instant, timeZone }: ChurchDayInput): string {
  const day = today({ instant, timeZone });
  return formatCalendarDay({ day });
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
            { price: formatListPrice({ priceReais, locale }) },
            options,
          ),
    ],
    ...modulesAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName }, options),
  };
}

/** What goes with an off Module's data and what stays: Scheduling's own, or all of it. */
function moduleDataWhatGoes({
  module,
  locale,
}: BillingModuleNameInput): string[] {
  const options = { locale };
  return module === 'scheduling'
    ? [
        m.notification_module_data_deletion_what_goes_scheduling({}, options),
        m.notification_module_data_deletion_what_stays_scheduling({}, options),
      ]
    : [m.notification_module_data_deletion_what_goes_other({}, options)];
}

function moduleDataDeletionContent({
  payload,
  locale,
}: ModuleDataDeletionContentInput): EmailContent {
  const options = { locale };
  const { churchName, module, warning, deletionOn, hasOverdueBill } = payload;
  const moduleName = billingModuleName({ module, locale });
  const words = { moduleName, date: formatCalendarDay({ day: deletionOn }) };
  const subject =
    warning === 'first'
      ? m.notification_module_data_deletion_soon_title(words, options)
      : m.notification_module_data_deletion_week_title(words, options);
  const overdue = hasOverdueBill
    ? [m.notification_module_data_deletion_overdue({}, options)]
    : [];
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_module_data_deletion_body({ moduleName }, options),
      ...moduleDataWhatGoes({ module, locale }),
      ...overdue,
    ],
    ...modulesAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName }, options),
  };
}

/** Title and body reuse the bell's catalog keys, so both channels agree. */
function courtesyEndingContent({
  payload,
  locale,
}: CourtesyEndingContentInput): EmailContent {
  const options = { locale };
  const { until, firstBillOn, modules, hasBillingProfile } = payload;
  const subject = m.notification_courtesy_ending_title(
    { date: formatCalendarDay({ day: until }) },
    options,
  );
  const prices = modules
    .map(({ module, priceReais }) => {
      const moduleName = billingModuleName({ module, locale });
      return priceReais === null
        ? m.notification_member_range_module_no_price({ moduleName }, options)
        : m.notification_courtesy_ending_module_price(
            { moduleName, price: formatListPrice({ priceReais, locale }) },
            options,
          );
    })
    .join('; ');
  const date = formatCalendarDay({ day: firstBillOn });
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      modules.length === 0
        ? m.notification_courtesy_ending_body_no_module({}, options)
        : m.notification_courtesy_ending_body({ date, prices }, options),
      ...(hasBillingProfile
        ? []
        : [m.notification_courtesy_ending_add_profile({}, options)]),
    ],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** A Member Range in words, as Módulos shows it: "faixa de 151 a 500 membros". */
export function billingRange({ range, locale }: BillingRangeInput): string {
  const options = { locale };
  return memberRangeText({
    range,
    locale,
    wording: {
      first: (words) => m.church_modules_range_first(words, options),
      between: (words) => m.church_modules_range_between(words, options),
      last: (words) => m.church_modules_range_last(words, options),
    },
  });
}

/** Each paid Module with its price per month, in one sentence's list. */
export function billingModulePrices({
  modules,
  locale,
}: BillingModulePricesInput): string {
  const options = { locale };
  return modules
    .map(({ module, priceReais }) => {
      const moduleName = billingModuleName({ module, locale });
      return priceReais === null
        ? m.notification_member_range_module_no_price({ moduleName }, options)
        : m.notification_member_range_module_price(
            { moduleName, price: formatListPrice({ priceReais, locale }) },
            options,
          );
    })
    .join('; ');
}

function greetingOf({
  recipientFirstName,
  locale,
}: BillingGreetingInput): string {
  const options = { locale };
  const firstName = recipientFirstName.trim();
  return firstName
    ? m.email_greeting_notification({ firstName }, options)
    : m.email_greeting_transactional({}, options);
}

/** The count nears its Range's end: the next Range and what it would cost. */
function rangeApproachingContent({
  payload,
  locale,
}: MemberRangeApproachingContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_member_range_approaching_title({}, options);
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_member_range_approaching_body(
        {
          count: formatMemberCount({ count: payload.memberCount, locale }),
          range: billingRange({ range: payload.nextRange, locale }),
          prices: billingModulePrices({ modules: payload.modules, locale }),
        },
        options,
      ),
    ],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** A higher Range than last month's: the next Bill costs X instead of Y. */
function rangeCrossedContent({
  payload,
  locale,
}: MemberRangeCrossedContentInput): EmailContent {
  const options = { locale };
  const { modules } = payload;
  const subject = m.notification_member_range_crossed_title(
    { range: billingRange({ range: payload.memberRange, locale }) },
    options,
  );
  const price = sumPrices({
    pricesReais: modules.map(({ priceReais }) => priceReais),
  });
  const previousPrice = sumPrices({
    pricesReais: modules.map(({ previousPriceReais }) => previousPriceReais),
  });
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_member_range_crossed_body(
        {
          count: formatMemberCount({ count: payload.memberCount, locale }),
          price: formatListPrice({ priceReais: price, locale }),
          previousPrice: formatListPrice({ priceReais: previousPrice, locale }),
        },
        options,
      ),
    ],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** A new price for the Church's Range: what it pays from which Bill. */
function priceChangeContent({
  payload,
  locale,
}: PriceChangeContentInput): EmailContent {
  const options = { locale };
  const { module, priceReais, previousPriceReais } = payload;
  const subject = m.notification_price_change_title(
    {
      moduleName: billingModuleName({ module, locale }),
      date: formatCalendarDay({ day: payload.firstBillOn }),
    },
    options,
  );
  const range = billingRange({ range: payload.memberRange, locale });
  const price = formatListPrice({ priceReais, locale });
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      previousPriceReais === null
        ? m.notification_price_change_body_no_previous(
            { range, price },
            options,
          )
        : m.notification_price_change_body(
            {
              range,
              price,
              previousPrice: formatListPrice({
                priceReais: previousPriceReais,
                locale,
              }),
            },
            options,
          ),
    ],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** A Terms version, announced 30 days ahead or in effect from today, to the Owner. */
function termsVersionContent({
  payload,
  locale,
}: TermsVersionContentInput): EmailContent {
  const options = { locale };
  const date = churchDay({
    instant: payload.effectiveFrom,
    timeZone: payload.churchTimezone,
  });
  // The bell names the version; the email names the Terms by their day.
  const subject =
    payload.moment === 'announced'
      ? m.email_terms_announced_subject({ date }, options)
      : m.email_terms_effective_subject({ date }, options);
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      payload.moment === 'announced'
        ? m.email_terms_announced_body({ date }, options)
        : m.email_terms_effective_body({}, options),
    ],
    ...modulesAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_terms({ churchName: payload.churchName }, options),
  };
}

/**
 * The Owner and Finance are greeted by name as billing contacts; the Billing
 * Profile's email, no member's, gets the Transactional greeting and footer.
 */
function moneyEmailFrame({
  payload,
  locale,
}: MoneyEmailFrameInput): MoneyEmailFrame {
  const options = { locale };
  const { churchName } = payload;
  return payload.toBillingEmail
    ? {
        greeting: m.email_greeting_transactional({}, options),
        footer: m.email_footer_billing_email({ churchName }, options),
      }
    : {
        greeting: greetingOf({ ...payload, locale }),
        footer: m.email_footer_billing({ churchName }, options),
      };
}

/** A Bill was issued: the amount and due day, then the link, or why it isn't here. */
function billIssuedContent({
  payload,
  locale,
}: BillIssuedContentInput): EmailContent {
  const options = { locale };
  const { link } = payload;
  const subject = m.notification_bill_issued_title(
    { month: formatMonthYear({ day: payload.month, locale }) },
    options,
  );
  const amount = m.notification_bill_issued_body(
    {
      amount: formatCentavos({ centavos: payload.amountCentavos, locale }),
      date: formatCalendarDay({ day: payload.dueOn }),
    },
    options,
  );
  const waiting =
    link === 'no-profile'
      ? m.notification_bill_issued_no_profile({}, options)
      : m.notification_bill_issued_link_later({}, options);
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: link === 'ready' ? [amount] : [amount, waiting],
    ...moneyEmailAction({ payload, locale }),
  };
}

/**
 * The button: the provider's page for the Billing Profile's email, which may
 * have no login; Faturamento for the Owner and Finance; none without a URL.
 */
function moneyEmailAction({
  payload,
  locale,
}: MoneyEmailActionInput): Pick<EmailContent, 'action'> {
  const { actionUrl } = payload;
  if (actionUrl === null) {
    return {};
  }
  const label = payload.toBillingEmail
    ? m.email_action_pay_bill({}, { locale })
    : m.email_action_open_billing({}, { locale });
  return { action: { label, url: actionUrl } };
}

/** A Bill became paid: what was received, and on which day. */
function paymentConfirmedContent({
  payload,
  locale,
}: PaymentConfirmedContentInput): EmailContent {
  const options = { locale };
  const { invoice, actionUrl } = payload;
  const subject = m.notification_payment_confirmed_title(
    { month: formatMonthYear({ day: payload.month, locale }) },
    options,
  );
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: [
      m.notification_payment_confirmed_body(
        {
          amount: formatCentavos({ centavos: payload.amountCentavos, locale }),
          date: formatCalendarDay({ day: payload.paidOn }),
        },
        options,
      ),
      ...(invoice === 'ready'
        ? [m.notification_payment_confirmed_invoice_ready({}, options)]
        : []),
      ...(invoice === 'later'
        ? [m.notification_payment_confirmed_invoice_later({}, options)]
        : []),
    ],
    ...(actionUrl !== null && {
      action: {
        label: m.email_action_open_service_invoice({}, options),
        url: actionUrl,
      },
    }),
  };
}

/** A payment attempt failed: when, and the next one, or that none is left. */
function paymentAttemptFailedContent({
  payload,
  locale,
}: PaymentAttemptFailedContentInput): EmailContent {
  const options = { locale };
  const { nextAttemptOn } = payload;
  const subject = m.notification_payment_attempt_failed_title({}, options);
  const amount = formatCentavos({ centavos: payload.amountCentavos, locale });
  const date = formatCalendarDay({ day: payload.attemptedOn });
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: [
      nextAttemptOn === null
        ? lastAttemptFailedBody({ payload, amount, date, locale })
        : m.notification_payment_attempt_failed_body(
            {
              amount,
              date,
              nextDate: formatCalendarDay({ day: nextAttemptOn }),
            },
            options,
          ),
    ],
    ...moneyEmailAction({ payload, locale }),
  };
}

/** No attempt left: members pay in Faturamento; the billing email by its button. */
function lastAttemptFailedBody({
  payload,
  amount,
  date,
  locale,
}: LastAttemptFailedBodyInput): string {
  return payload.toBillingEmail
    ? m.notification_payment_attempt_failed_body_last_email(
        { amount, date },
        { locale },
      )
    : m.notification_payment_attempt_failed_body_last(
        { amount, date },
        { locale },
      );
}

/** Pix Automático can't pay this month's Bill, to the Owner and Finance. */
function pixAutomaticUnavailableContent({
  payload,
  locale,
}: PixAutomaticUnavailableContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_pix_automatic_unavailable_title({}, options);
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_pix_automatic_unavailable_body(
        { date: formatCalendarDay({ day: payload.dueOn }) },
        options,
      ),
    ],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** The method on file stopped working, to the Owner and Finance. */
function paymentMethodStoppedContent({
  payload,
  locale,
}: PaymentMethodStoppedContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_payment_method_stopped_title({}, options);
  const reasons = {
    revoked: m.notification_payment_method_stopped_body_revoked,
    expired: m.notification_payment_method_stopped_body_expired,
    refused: m.notification_payment_method_stopped_body_refused,
  } as const;
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [reasons[payload.reason]({}, options)],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** To the new Owner: a method is on file, and they can replace it. */
function paymentMethodOnFileContent({
  payload,
  locale,
}: PaymentMethodOnFileContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_payment_method_on_file_title({}, options);
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [m.notification_payment_method_on_file_body({}, options)],
    action: billingAction({ actionUrl: payload.actionUrl, locale }),
    footer: m.email_footer_billing({ churchName: payload.churchName }, options),
  };
}

/** An overdue notice's subject, by its stage. */
const OVERDUE_TITLES = {
  first: m.notification_bill_overdue_first_title,
  reminder: m.notification_bill_overdue_reminder_title,
  last: m.notification_bill_overdue_last_title,
} as const;

/**
 * What a Grace Period notice adds below the amount (spec #1552, section 11):
 * the Lock threat, its date and that Pix counts at once on the last; or, with
 * nothing to lock, that no Module can be turned on; the Dados de cobrança
 * without a payer; and "se você já pagou" on the first notice (O1).
 */
export function graceLines({ payload, locale }: GraceLinesInput): string[] {
  const options = { locale };
  const { stage, lockOn, nothingToLock, hasPayer } = payload;
  const lines: string[] = [];
  if (nothingToLock) {
    lines.push(m.notification_grace_nothing_to_lock({}, options));
  } else if (lockOn) {
    const date = formatCalendarDay({ day: lockOn });
    lines.push(
      m.notification_bill_overdue_lock_on({ date }, options),
      m.notification_bill_overdue_pix_counts({}, options),
    );
  } else {
    lines.push(m.notification_grace_lock_threat({}, options));
  }
  if (!hasPayer) {
    lines.push(m.notification_bill_issued_no_profile({}, options));
  }
  // Last: what to do about the Bill comes before the excuse for ignoring this.
  if (stage === 'first') {
    lines.push(m.notification_bill_overdue_already_paid({}, options));
  }
  return lines;
}

/** A Bill is overdue: its amount and due day, then what happens next. */
function billOverdueContent({
  payload,
  locale,
}: BillOverdueContentInput): EmailContent {
  const options = { locale };
  const subject = OVERDUE_TITLES[payload.stage](
    { month: formatMonthYear({ day: payload.month, locale }) },
    options,
  );
  const amount = formatCentavos({ centavos: payload.amountCentavos, locale });
  const date = formatCalendarDay({ day: payload.dueOn });
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: [
      m.notification_bill_overdue_body({ amount, date }, options),
      ...graceLines({ payload, locale }),
      // The billing email has no link here: it points to the Bill issued email.
      ...(payload.toBillingEmail
        ? [m.email_bill_overdue_link_in_issued_email({}, options)]
        : []),
    ],
    ...moneyEmailAction({ payload, locale }),
  };
}

/** A paid Bill is unpaid again: it must be paid once more. */
function billReopenedContent({
  payload,
  locale,
}: BillReopenedContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_bill_reopened_title(
    { month: formatMonthYear({ day: payload.month, locale }) },
    options,
  );
  const amount = formatCentavos({ centavos: payload.amountCentavos, locale });
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: [
      m.notification_bill_reopened_body({ amount }, options),
      ...graceLines({ payload, locale }),
    ],
    ...moneyEmailAction({ payload, locale }),
  };
}

/** The 1st's reminder: what the Church still owes. */
function debtStillOwedContent({
  payload,
  locale,
}: DebtStillOwedContentInput): EmailContent {
  const options = { locale };
  const subject = m.notification_debt_still_owed_title({}, options);
  const amount = formatCentavos({ centavos: payload.amountCentavos, locale });
  return {
    subject,
    ...moneyEmailFrame({ payload, locale }),
    heading: subject,
    facts: [
      m.notification_debt_still_owed_body({ amount }, options),
      m.notification_grace_nothing_to_lock({}, options),
      ...(payload.hasPayer
        ? []
        : [m.notification_bill_issued_no_profile({}, options)]),
    ],
    ...moneyEmailAction({ payload, locale }),
  };
}

/** The Billing Lock applied: read-only from when, and that paying clears it. */
function lockAppliedContent({
  payload,
  locale,
}: BillingLockAppliedContentInput): EmailContent {
  const options = { locale };
  const { churchName, actionUrl } = payload;
  const subject = m.notification_billing_lock_applied_title({}, options);
  const when = churchDay({
    instant: payload.lockedAt,
    timeZone: payload.churchTimezone,
  });
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_billing_lock_applied_body({ when }, options),
      m.notification_billing_lock_applied_pay({}, options),
    ],
    action: billingAction({ actionUrl, locale }),
    footer: m.email_footer_billing({ churchName }, options),
  };
}

/** A locked Module went off at the month's start: when, and what it no longer costs. */
function moduleTurnedOffAutomaticallyContent({
  payload,
  locale,
}: ModuleTurnedOffAutomaticallyContentInput): EmailContent {
  const options = { locale };
  const { churchName, module, priceReais, actionUrl } = payload;
  const subject = m.notification_module_turned_off_automatically_title(
    { moduleName: billingModuleName({ module, locale }) },
    options,
  );
  const when = churchDay({
    instant: payload.appliedAt,
    timeZone: payload.churchTimezone,
  });
  return {
    subject,
    greeting: greetingOf({ ...payload, locale }),
    heading: subject,
    facts: [
      m.notification_module_turned_off_automatically_body({ when }, options),
      m.notification_module_turned_off_automatically_pay({}, options),
      ...(priceReais === null
        ? []
        : [
            m.notification_module_turned_off_price(
              { price: formatListPrice({ priceReais, locale }) },
              options,
            ),
          ]),
    ],
    action: billingAction({ actionUrl, locale }),
    footer: m.email_footer_billing({ churchName }, options),
  };
}
