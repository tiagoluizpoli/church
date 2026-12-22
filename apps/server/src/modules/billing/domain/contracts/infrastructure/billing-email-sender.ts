import type { CalendarDay } from '@lunalabs/time';

/** Billing's email payloads: the facts its kind handlers freeze for each kind. */

/** A paid Module's Trial ends soon, with the price it becomes. */
export interface TrialEndingEmail {
  kind: 'billing.trial-ending';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  module: string;
  lastDay: CalendarDay;
  daysBefore: number;
  /** Whole reais a month; null with no price in effect. */
  priceReais: number | null;
}

export type BillingEmailPayload = TrialEndingEmail;
