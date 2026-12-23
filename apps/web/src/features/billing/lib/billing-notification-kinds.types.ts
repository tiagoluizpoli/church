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
  | 'payment_method_on_file';
