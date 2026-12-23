/** The kinds Billing supplies words for, all filed under Faturamento. */
export type BillingNotificationKind =
  | 'trial_ending'
  | 'module_turned_off'
  | 'member_range_approaching'
  | 'member_range_crossed'
  | 'price_change'
  | 'terms_version'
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

/** What a late Bill's notice says next. */
export interface GraceLinesInput {
  /** The first notice: "if you've already paid, please ignore this". */
  firstNotice: boolean;
  /** The Lock date the last notice names; null on the others. */
  lockOn: string | null;
  nothingToLock: boolean;
  hasPayer: boolean;
}
