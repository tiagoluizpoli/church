import type { CalendarDay, Instant } from '@lunalabs/time';
import type { RetentionWarning } from '@/modules/core/domain/entities/church-module';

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

/** Who a Billing email is for, and the Church it speaks for. */
interface BillingEmailBase {
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
}

/** A Member Range by the members it holds; `upTo` null for the last one. */
export interface BillingEmailRange {
  from: number;
  upTo: number | null;
}

/** A paid Module's monthly price in whole reais; null with none in effect. */
export interface BillingEmailModulePrice {
  module: string;
  priceReais: number | null;
}

/** The count nears its Range's upper boundary. */
export interface MemberRangeApproachingEmail extends BillingEmailBase {
  kind: 'billing.member-range-approaching';
  memberCount: number;
  nextRange: BillingEmailRange;
  /** Each paid Module on, priced at the next Range. */
  modules: BillingEmailModulePrice[];
}

export interface BillingEmailModulePriceChange extends BillingEmailModulePrice {
  /** At last month's Range. */
  previousPriceReais: number | null;
}

/** This month's highest is in a higher Range than last month's. */
export interface MemberRangeCrossedEmail extends BillingEmailBase {
  kind: 'billing.member-range-crossed';
  memberCount: number;
  memberRange: BillingEmailRange;
  previousRange: BillingEmailRange;
  modules: BillingEmailModulePriceChange[];
}

/** A new price for the Church's Member Range, 30 days ahead. */
export interface PriceChangeEmail extends BillingEmailBase {
  kind: 'billing.price-change';
  module: string;
  memberRange: BillingEmailRange;
  priceReais: number;
  previousPriceReais: number | null;
  firstBillOn: CalendarDay;
}

/** A new Terms of Use version, announced or now in effect. */
export interface TermsVersionEmail extends BillingEmailBase {
  kind: 'billing.terms-version';
  version: string;
  effectiveFrom: Instant;
  churchTimezone: string;
  moment: 'announced' | 'effective';
}

/** An off Module's data is deleted on a day: 30 days before, then 7 (spec #1555). */
export interface ModuleDataDeletionEmail extends BillingEmailBase {
  kind: 'billing.module-data-deletion';
  module: string;
  warning: RetentionWarning;
  deletionOn: CalendarDay;
  hasOverdueBill: boolean;
}

export type BillingEmailPayload =
  | TrialEndingEmail
  | ModuleDataDeletionEmail
  | MemberRangeApproachingEmail
  | MemberRangeCrossedEmail
  | PriceChangeEmail
  | TermsVersionEmail;
