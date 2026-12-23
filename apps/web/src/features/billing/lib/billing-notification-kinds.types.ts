import type { m } from '@church/i18n/messages';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** The kinds Billing supplies words for, all filed under Faturamento. */
export type BillingNotificationKind =
  | 'trial_ending'
  | 'module_turned_off'
  | 'member_range_approaching'
  | 'member_range_crossed'
  | 'price_change'
  | 'terms_version'
  | 'module_data_deletion_soon'
  | 'module_data_deletion_week'
  | 'bill_issued'
  | 'payment_confirmed'
  | 'payment_attempt_failed'
  | 'pix_automatic_unavailable'
  | 'payment_method_stopped'
  | 'payment_method_on_file';

export interface DeletionWordsInput {
  /** Both retention warnings carry the same facts. */
  data: Extract<
    GetNotifications200ItemsItem,
    { kind: 'module_data_deletion_soon' }
  >['data'];
  title: typeof m.notification_module_data_deletion_soon_title;
}

export interface WhatGoesInput {
  module: string;
}
