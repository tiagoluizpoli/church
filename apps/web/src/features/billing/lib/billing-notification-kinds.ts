import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { ReceiptText } from 'lucide-react';
import type { BillingNotificationKind } from '@/features/billing/lib/billing-notification-kinds.types';
import type {
  NotificationCategoryDisplay,
  NotificationKinds,
} from '@/shared/components/notification-catalog.types';
import { formatInstantOf } from '@/shared/utils/church-time';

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

/** A paid Module's name as Módulos shows it; its prefix for one this build doesn't know. */
function moduleName(module: string): string {
  return module === 'scheduling' ? m.church_modules_scheduling_name() : module;
}

/** Whole reais, tax included, as Módulos shows a list price. */
function price(priceReais: number): string {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(priceReais);
}

/**
 * Billing's notice kinds. None opens a place: Finance can't open Módulos, and
 * the words say who can act.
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
                price: price(data.priceReais),
              }),
        details: [],
      }),
      destination: () => null,
    },
    // biome-ignore lint/style/useNamingConvention: the API's notice kind names are snake_case
    module_turned_off: {
      words: ({ data }) => {
        const when = formatInstantOf({
          value: data.appliedAt,
          timeZone: data.churchTimezone,
        });
        const happened = m.notification_module_turned_off_body({ when });
        // An Admin's copy carries no amount; nor does a Module with no price.
        const amount =
          data.audience === 'billing' && data.priceReais !== null
            ? m.notification_module_turned_off_price({
                price: price(data.priceReais),
              })
            : null;
        return {
          title: m.notification_module_turned_off_title({
            moduleName: moduleName(data.module),
          }),
          summary: amount ? `${happened} ${amount}` : happened,
          details: [],
        };
      },
      destination: () => null,
    },
  };
