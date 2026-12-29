import { sumPrices } from '@church/domain-rules/billing-wording';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatCalendarDay,
  formatMonthYear,
  parseCalendarDay,
  parseInstant,
  today,
} from '@lunalabs/time';
import { ReceiptText } from 'lucide-react';
import type { BillingNoticeModulePrice } from '@/features/billing/lib/billing-notice-module-price.types';
import type {
  BillingNotificationKind,
  ChurchDayInput,
  DeletionWordsInput,
  GraceLinesInput,
  OverdueWordsInput,
  PayLineInput,
  WhatGoesInput,
} from '@/features/billing/lib/billing-notification-kinds.types';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { formatListPrice } from '@/shared/billing/format-list-price';
import { formatCount, rangeText } from '@/shared/billing/member-range-text';
import type {
  NotificationCategoryDisplay,
  NotificationKinds,
  NotificationNavigationTarget,
  NotificationWords,
} from '@/shared/components/notification-catalog.types';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';

/**
 * Faturamento: billing notices, which can't be muted. The Tipo filter offers it
 * to those who see the Church's bills, the Owner and Finance; an Admin gets
 * only the turn-off bell, and finds it under Todos.
 */
export const billingNotificationCategory: NotificationCategoryDisplay = {
  label: () => m.notification_category_billing(),
  Icon: ReceiptText,
  tone: 'church',
  offeredTo: ({ access, churchId }) =>
    access.can({ permission: 'billing:bills.view', record: { churchId } }),
};

/** The money notices open Faturamento, as their emails' button does. */
const BILLING: NotificationNavigationTarget = { to: '/app/billing' };

const MODULES: NotificationNavigationTarget = { to: '/app/modules' };

/** Módulos for a reader who may open it, asked as its page does; Finance gets these notices and may not. */
const modulesIfAllowed = (access: CallerAccess) =>
  access.heldAnywhere({ permission: 'core:modules.view' }) ? MODULES : null;

/** A paid Module's name as Módulos shows it; its prefix for one this build doesn't know. */
function moduleName(module: string): string {
  return module === 'scheduling' ? m.church_modules_scheduling_name() : module;
}

/** Each paid Module with its price per month, in one sentence's list. */
function modulePrices(modules: readonly BillingNoticeModulePrice[]): string {
  return modules
    .map(({ module, priceReais }) =>
      priceReais === null
        ? m.notification_member_range_module_no_price({
            moduleName: moduleName(module),
          })
        : m.notification_member_range_module_price({
            moduleName: moduleName(module),
            price: formatListPrice({ priceReais }),
          }),
    )
    .join('; ');
}

/** An instant's day in the Church's time zone, as the email names it: no hour. */
const churchDay = ({ instant, timeZone }: ChurchDayInput) =>
  formatCalendarDay({
    day: today({ instant: parseInstant({ value: instant }), timeZone }),
  });

/** `Abril 2027`: a Bill's month, from its 1st. */
const monthOf = (month: string) =>
  formatMonthYear({
    day: parseCalendarDay({ value: month }),
    locale: getLocale(),
  });

/** A late Bill's next steps, as its email says them (spec #1552, section 11). */
function graceLines({
  firstNotice,
  lockOn,
  nothingToLock,
  hasPayer,
}: GraceLinesInput): string[] {
  const lines: string[] = [];
  if (nothingToLock) {
    lines.push(m.notification_grace_nothing_to_lock());
  } else if (lockOn) {
    lines.push(
      m.notification_bill_overdue_lock_on({
        date: formatCalendarDay({ day: parseCalendarDay({ value: lockOn }) }),
      }),
      m.notification_bill_overdue_pix_counts(),
    );
  } else {
    lines.push(m.notification_grace_lock_threat());
  }
  if (!hasPayer) lines.push(m.notification_bill_issued_no_profile());
  // Last: what to do about the Bill comes before the excuse for ignoring this.
  if (firstNotice) lines.push(m.notification_bill_overdue_already_paid());
  return lines;
}

/** What paying a late Bill does as things stand now, by the server's answer. */
function payLine({ data, toPay }: PayLineInput): string {
  const amount = formatCentavos({ centavos: data.amountCentavos });
  if (toPay.locked)
    return m.notification_bill_overdue_pay_to_unlock({ amount });
  if (data.nothingToLock) {
    return m.notification_bill_overdue_pay_to_turn_on({ amount });
  }
  if (!toPay.by) return m.notification_bill_overdue_pay_now({ amount });
  return m.notification_bill_overdue_pay_by({
    amount,
    date: formatCalendarDay({ day: parseCalendarDay({ value: toPay.by }) }),
  });
}

/**
 * An overdue Bill's notice (#2036): while it is owed, what to do first and the
 * rest under the details; once it is not, the words it was sent with.
 */
function overdueWords({
  data,
}: OverdueWordsInput): Pick<NotificationWords, 'summary' | 'details'> {
  const { toPay, stage, lockOn, nothingToLock, hasPayer } = data;
  const body = m.notification_bill_overdue_body({
    amount: formatCentavos({ centavos: data.amountCentavos }),
    date: formatCalendarDay({ day: parseCalendarDay({ value: data.dueOn }) }),
  });
  const firstNotice = stage === 'first';
  if (!toPay) {
    const rest = graceLines({ firstNotice, lockOn, nothingToLock, hasPayer });
    return { summary: [body, ...rest].join(' '), details: [] };
  }
  const summary = [
    // Without a payer there is nothing to pay with yet: that comes first.
    ...(hasPayer ? [] : [m.notification_bill_issued_no_profile()]),
    payLine({ data, toPay }),
    ...(toPay.hasOthers ? [m.notification_bill_overdue_pay_others()] : []),
  ].join(' ');
  // Locked: the summary says so, and "vão ficar" would no longer be true.
  const rest = toPay.locked
    ? [
        ...(lockOn ? [m.notification_bill_overdue_pix_counts()] : []),
        ...(firstNotice ? [m.notification_bill_overdue_already_paid()] : []),
      ]
    : graceLines({ firstNotice, lockOn, nothingToLock, hasPayer: true });
  return { summary, details: [body, ...rest].map((text) => ({ text })) };
}

const OVERDUE_TITLES = {
  first: m.notification_bill_overdue_first_title,
  reminder: m.notification_bill_overdue_reminder_title,
  last: m.notification_bill_overdue_last_title,
};

/** A retention warning's words: what goes on which day, and how to keep it. */
function deletionWords({ data, title }: DeletionWordsInput): NotificationWords {
  const body = m.notification_module_data_deletion_body({
    moduleName: moduleName(data.module),
  });
  return {
    title: title({
      moduleName: moduleName(data.module),
      date: formatCalendarDay({
        day: parseCalendarDay({ value: data.deletionOn }),
      }),
    }),
    // First, so a summary cut to a line or two still says it.
    summary: data.hasOverdueBill
      ? `${m.notification_module_data_deletion_overdue()} ${body}`
      : body,
    details: whatGoes({ module: data.module }).map((text) => ({ text })),
  };
}

/** What goes with an off Module's data and what stays, as the email says it. */
function whatGoes({ module }: WhatGoesInput): string[] {
  return module === 'scheduling'
    ? [
        m.notification_module_data_deletion_what_goes_scheduling(),
        m.notification_module_data_deletion_what_stays_scheduling(),
      ]
    : [m.notification_module_data_deletion_what_goes_other()];
}

/**
 * Billing's notice kinds. Those that name Módulos and reach Finance open it
 * only for who may: to the others the words say who can act.
 */
export const billingNotificationKinds: NotificationKinds<BillingNotificationKind> =
  {
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    trial_ending: {
      words: ({ data }) => ({
        title: m.notification_trial_ending_title({
          moduleName: moduleName(data.module),
          date: formatCalendarDay({
            day: parseCalendarDay({ value: data.lastDay }),
          }),
        }),
        summary:
          data.priceReais === null
            ? m.notification_trial_ending_body_no_price()
            : m.notification_trial_ending_body({
                price: formatListPrice({ priceReais: data.priceReais }),
              }),
        details: [],
      }),
      destination: ({ access }) => modulesIfAllowed(access),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    module_turned_off: {
      words: ({ data }) => {
        const when = churchDay({
          instant: data.appliedAt,
          timeZone: data.churchTimezone,
        });
        const automatic = data.reason === 'automatic';
        const happened = automatic
          ? m.notification_module_turned_off_automatically_body({ when })
          : m.notification_module_turned_off_body({ when });
        const toBilling = data.audience === 'billing';
        // An Admin's copy carries no amount and no word of money; nor does a Module with no price.
        const amount =
          toBilling && data.priceReais !== null
            ? m.notification_module_turned_off_price({
                price: formatListPrice({ priceReais: data.priceReais }),
              })
            : null;
        const pay =
          automatic && toBilling
            ? m.notification_module_turned_off_automatically_pay()
            : null;
        const title = automatic
          ? m.notification_module_turned_off_automatically_title
          : m.notification_module_turned_off_title;
        return {
          title: title({ moduleName: moduleName(data.module) }),
          summary: [happened, pay, amount].filter(Boolean).join(' '),
          details: [],
        };
      },
      // Like its email's button: only who pays, and only when a late bill did it.
      destination: ({ data }) =>
        data.reason === 'automatic' && data.audience === 'billing'
          ? BILLING
          : null,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    member_range_approaching: {
      words: ({ data }) => ({
        title: m.notification_member_range_approaching_title(),
        summary: m.notification_member_range_approaching_body({
          count: formatCount(data.memberCount),
          range: rangeText(data.nextRange),
          prices: modulePrices(data.modules),
        }),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    member_range_crossed: {
      words: ({ data }) => ({
        title: m.notification_member_range_crossed_title({
          range: rangeText(data.memberRange),
        }),
        summary: m.notification_member_range_crossed_body({
          count: formatCount(data.memberCount),
          price: formatListPrice({
            priceReais: sumPrices({
              pricesReais: data.modules.map(({ priceReais }) => priceReais),
            }),
          }),
          previousPrice: formatListPrice({
            priceReais: sumPrices({
              pricesReais: data.modules.map(
                ({ previousPriceReais }) => previousPriceReais,
              ),
            }),
          }),
        }),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    price_change: {
      words: ({ data }) => {
        const range = rangeText(data.memberRange);
        return {
          title: m.notification_price_change_title({
            moduleName: moduleName(data.module),
            date: formatCalendarDay({
              day: parseCalendarDay({ value: data.firstBillOn }),
            }),
          }),
          summary:
            data.previousPriceReais === null
              ? m.notification_price_change_body_no_previous({
                  range,
                  price: formatListPrice({ priceReais: data.priceReais }),
                })
              : m.notification_price_change_body({
                  range,
                  price: formatListPrice({ priceReais: data.priceReais }),
                  previousPrice: formatListPrice({
                    priceReais: data.previousPriceReais,
                  }),
                }),
          details: [],
        };
      },
      destination: () => BILLING,
    },
    // The Owner's alone; Módulos keeps its alert until the version is accepted.
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    terms_version: {
      words: ({ data }) => {
        const { version } = data;
        const date = churchDay({
          instant: data.effectiveFrom,
          timeZone: data.churchTimezone,
        });
        return data.moment === 'announced'
          ? {
              title: m.notification_terms_announced_title({ version }),
              summary: m.notification_terms_announced_body({ date }),
              details: [],
            }
          : {
              title: m.notification_terms_effective_title({ version }),
              summary: m.notification_terms_effective_body(),
              details: [],
            };
      },
      destination: () => MODULES,
    },
    // Owner and Finance, 30 and 7 days before an off Module's data goes (#1555).
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    module_data_deletion_soon: {
      words: ({ data }) =>
        deletionWords({
          data,
          title: m.notification_module_data_deletion_soon_title,
        }),
      destination: ({ access }) => modulesIfAllowed(access),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    module_data_deletion_week: {
      words: ({ data }) =>
        deletionWords({
          data,
          title: m.notification_module_data_deletion_week_title,
        }),
      destination: ({ access }) => modulesIfAllowed(access),
    },
    // Money events (spec #1551 section 9): the payment link is in the email.
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    bill_issued: {
      words: ({ data }) => {
        const amount = m.notification_bill_issued_body({
          amount: formatCentavos({ centavos: data.amountCentavos }),
          date: formatCalendarDay({
            day: parseCalendarDay({ value: data.dueOn }),
          }),
        });
        const waiting =
          data.link === 'no-profile'
            ? m.notification_bill_issued_no_profile()
            : m.notification_bill_issued_link_later();
        return {
          title: m.notification_bill_issued_title({
            month: monthOf(data.month),
          }),
          summary: data.link === 'ready' ? amount : `${amount} ${waiting}`,
          details: [],
        };
      },
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    payment_confirmed: {
      words: ({ data }) => {
        const received = m.notification_payment_confirmed_body({
          amount: formatCentavos({ centavos: data.amountCentavos }),
          date: formatCalendarDay({
            day: parseCalendarDay({ value: data.paidOn }),
          }),
        });
        const invoice =
          data.invoice === 'ready'
            ? m.notification_payment_confirmed_invoice_ready()
            : m.notification_payment_confirmed_invoice_later();
        return {
          title: m.notification_payment_confirmed_title({
            month: monthOf(data.month),
          }),
          // Spec #1553: with no invoice coming it says nothing of one.
          summary: data.invoice ? `${received} ${invoice}` : received,
          details: [],
        };
      },
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    payment_attempt_failed: {
      words: ({ data }) => {
        const amount = formatCentavos({ centavos: data.amountCentavos });
        const date = formatCalendarDay({
          day: parseCalendarDay({ value: data.attemptedOn }),
        });
        return {
          title: m.notification_payment_attempt_failed_title(),
          summary:
            data.nextAttemptOn === null
              ? m.notification_payment_attempt_failed_body_last({
                  amount,
                  date,
                })
              : m.notification_payment_attempt_failed_body({
                  amount,
                  date,
                  nextDate: formatCalendarDay({
                    day: parseCalendarDay({ value: data.nextAttemptOn }),
                  }),
                }),
          details: [],
        };
      },
      destination: () => BILLING,
    },
    // Pix Automático's three open Faturamento, where the Bill is paid.
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    pix_automatic_unavailable: {
      words: ({ data }) => ({
        title: m.notification_pix_automatic_unavailable_title(),
        summary: m.notification_pix_automatic_unavailable_body({
          date: formatCalendarDay({
            day: parseCalendarDay({ value: data.dueOn }),
          }),
        }),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    payment_method_stopped: {
      words: ({ data }) => ({
        title: m.notification_payment_method_stopped_title(),
        summary: {
          revoked: m.notification_payment_method_stopped_body_revoked,
          expired: m.notification_payment_method_stopped_body_expired,
          refused: m.notification_payment_method_stopped_body_refused,
        }[data.reason](),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    payment_method_on_file: {
      words: () => ({
        title: m.notification_payment_method_on_file_title(),
        summary: m.notification_payment_method_on_file_body(),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    bill_overdue: {
      words: ({ data }) => ({
        title: OVERDUE_TITLES[data.stage]({ month: monthOf(data.month) }),
        ...overdueWords({ data }),
      }),
      action: () => m.notification_action_pay(),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    bill_reopened: {
      words: ({ data }) => ({
        title: m.notification_bill_reopened_title({
          month: monthOf(data.month),
        }),
        summary: [
          m.notification_bill_reopened_body({
            amount: formatCentavos({ centavos: data.amountCentavos }),
          }),
          ...graceLines({
            firstNotice: false,
            lockOn: null,
            nothingToLock: data.nothingToLock,
            hasPayer: data.hasPayer,
          }),
        ].join(' '),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    debt_still_owed: {
      words: ({ data }) => ({
        title: m.notification_debt_still_owed_title(),
        summary: [
          m.notification_debt_still_owed_body({
            amount: formatCentavos({ centavos: data.amountCentavos }),
          }),
          m.notification_grace_nothing_to_lock(),
          ...(data.hasPayer ? [] : [m.notification_bill_issued_no_profile()]),
        ].join(' '),
        details: [],
      }),
      destination: () => BILLING,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    billing_lock_applied: {
      words: ({ data }) => {
        const when = churchDay({
          instant: data.lockedAt,
          timeZone: data.churchTimezone,
        });
        // A manager's copy says nothing of money or of what is unpaid.
        const next =
          data.audience === 'billing'
            ? m.notification_billing_lock_applied_pay()
            : m.notification_billing_lock_applied_manager();
        return {
          title: m.notification_billing_lock_applied_title(),
          summary: `${m.notification_billing_lock_applied_body({ when })} ${next}`,
          details: [],
        };
      },
      destination: ({ data }) => (data.audience === 'billing' ? BILLING : null),
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    billing_unlocked: {
      // A Waiver unlocks too: it never says a payment was confirmed.
      words: () => ({
        title: m.notification_billing_unlocked_title(),
        summary: m.notification_billing_unlocked_body(),
        details: [],
      }),
      destination: () => null,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    courtesy_ending: {
      words: ({ data }) => {
        const day = (value: string) =>
          formatCalendarDay({ day: parseCalendarDay({ value }) });
        const prices = data.modules
          .map(({ module, priceReais }) =>
            priceReais === null
              ? m.notification_member_range_module_no_price({
                  moduleName: moduleName(module),
                })
              : m.notification_courtesy_ending_module_price({
                  moduleName: moduleName(module),
                  price: formatListPrice({ priceReais }),
                }),
          )
          .join('; ');
        const bills =
          data.modules.length === 0
            ? m.notification_courtesy_ending_body_no_module()
            : m.notification_courtesy_ending_body({
                date: day(data.firstBillOn),
                prices,
              });
        const profile = data.hasBillingProfile
          ? null
          : m.notification_courtesy_ending_add_profile();
        return {
          title: m.notification_courtesy_ending_title({
            date: day(data.until),
          }),
          summary: [bills, profile].filter(Boolean).join(' '),
          details: [],
        };
      },
      destination: () => BILLING,
    },
    // The Platform Operator's Waiver (#1554): never its reason.
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    bill_waived: {
      words: ({ data }) => ({
        title: m.notification_bill_waived_title({
          month: monthOf(data.month),
          amount: formatCentavos({ centavos: data.amountCentavos }),
        }),
        summary: m.notification_bill_waived_body(),
        details: [],
      }),
      destination: () => BILLING,
    },
  };
