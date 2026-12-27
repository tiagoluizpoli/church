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
  | 'payment_method_on_file'
  | 'bill_overdue'
  | 'bill_reopened'
  | 'debt_still_owed'
  | 'billing_lock_applied'
  | 'billing_unlocked'
  | 'courtesy_ending'
  | 'bill_waived';

type BillOverdueData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'bill_overdue' }
>['data'];

export interface OverdueWordsInput {
  data: BillOverdueData;
}

/** The first thing an unpaid Bill's notice says: pay it, and what that does. */
export interface PayLineInput {
  data: BillOverdueData;
  toPay: NonNullable<BillOverdueData['toPay']>;
}

/** What a late Bill's notice says next. */
export interface GraceLinesInput {
  /** The first notice: "if you've already paid, please ignore this". */
  firstNotice: boolean;
  /** The Lock date the last notice names; null on the others. */
  lockOn: string | null;
  nothingToLock: boolean;
  hasPayer: boolean;
}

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

export interface ChurchDayInput {
  instant: string;
  timeZone: string;
}
