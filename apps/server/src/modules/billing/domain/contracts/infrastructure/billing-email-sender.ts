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
  /** The button: Módulos; null for who may not open it, as Finance. */
  actionUrl: string | null;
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
  /** The button: Faturamento. */
  actionUrl: string;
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
  /** The button: Faturamento. */
  actionUrl: string;
}

/** A new price for the Church's Member Range, 30 days ahead. */
export interface PriceChangeEmail extends BillingEmailBase {
  kind: 'billing.price-change';
  module: string;
  memberRange: BillingEmailRange;
  priceReais: number;
  previousPriceReais: number | null;
  firstBillOn: CalendarDay;
  /** The button: Faturamento. */
  actionUrl: string;
}

/** A new Terms of Use version, announced or now in effect. */
export interface TermsVersionEmail extends BillingEmailBase {
  kind: 'billing.terms-version';
  version: string;
  effectiveFrom: Instant;
  churchTimezone: string;
  moment: 'announced' | 'effective';
  /** The button: Módulos, which the Owner may open. */
  actionUrl: string;
}

/** An off Module's data is deleted on a day: 30 days before, then 7 (spec #1555). */
export interface ModuleDataDeletionEmail extends BillingEmailBase {
  kind: 'billing.module-data-deletion';
  module: string;
  warning: RetentionWarning;
  deletionOn: CalendarDay;
  hasOverdueBill: boolean;
  /** The button: Módulos; null for who may not open it, as Finance. */
  actionUrl: string | null;
}

/**
 * A money-event email (spec #1551 section 9): to the Owner and Finance, or as
 * the Transactional email to the Billing Profile's email, which no User may own.
 */
interface BillingMoneyEmailBase extends BillingEmailBase {
  /** The Billing Profile's email, no member's: its own greeting and footer. */
  toBillingEmail: boolean;
  amountCentavos: number;
}

/** A Bill was issued: its amount and due day, or why it can't be paid yet. */
export interface BillIssuedEmail extends BillingMoneyEmailBase {
  kind: 'billing.bill-issued';
  month: CalendarDay;
  dueOn: CalendarDay;
  link: 'ready' | 'no-profile' | 'later';
  /**
   * The button: Faturamento for the Owner and Finance; the provider's page
   * for the Billing Profile's email, null where the provider has none.
   */
  actionUrl: string | null;
}

/** A Bill became paid: the Transactional email's only. */
export interface PaymentConfirmedEmail extends BillingMoneyEmailBase {
  kind: 'billing.payment-confirmed';
  month: CalendarDay;
  paidOn: CalendarDay;
  /** Its Service Invoice: ready, to appear on Faturamento later, or none coming. */
  invoice: 'ready' | 'later' | null;
  /** The button: the provider's PDF of a ready invoice; null without it. */
  actionUrl: string | null;
}

/** A payment attempt failed (a Pix Automático attempt, a saved card later). */
export interface PaymentAttemptFailedEmail extends BillingMoneyEmailBase {
  kind: 'billing.payment-attempt-failed';
  attemptedOn: CalendarDay;
  /** Null when no attempt is left. */
  nextAttemptOn: CalendarDay | null;
  /** As BillIssuedEmail's. */
  actionUrl: string | null;
}

/** Pix Automático can't pay this month's Bill: Pix or boleto this time. */
export interface PixAutomaticUnavailableEmail extends BillingEmailBase {
  kind: 'billing.pix-automatic-unavailable';
  dueOn: CalendarDay;
  /** The button: Faturamento. */
  actionUrl: string;
}

/** The method on file stopped working: back to Pix or boleto each month. */
export interface PaymentMethodStoppedEmail extends BillingEmailBase {
  kind: 'billing.payment-method-stopped';
  method: 'pix-automatic';
  reason: 'revoked' | 'expired' | 'refused';
  /** The button: Faturamento. */
  actionUrl: string;
}

/** To the new Owner: a method is on file, and they can replace it. */
export interface PaymentMethodOnFileEmail extends BillingEmailBase {
  kind: 'billing.payment-method-on-file';
  method: 'pix-automatic';
  /** The button: Faturamento. */
  actionUrl: string;
}

/** What the Grace Period's emails say of the Bill (spec #1552, section 11). */
interface GraceBillEmailBase extends BillingMoneyEmailBase {
  month: CalendarDay;
  /** No paid Module is on: no Lock is threatened. */
  nothingToLock: boolean;
  /** False without a payer: it asks for the Dados de cobrança. */
  hasPayer: boolean;
  /** Faturamento for the Owner and Finance; null for the Billing Profile's email. */
  actionUrl: string | null;
}

/** A Bill is overdue: the first notice, the reminder or the last notice. */
export interface BillOverdueEmail extends GraceBillEmailBase {
  kind: 'billing.bill-overdue';
  dueOn: CalendarDay;
  stage: 'first' | 'reminder' | 'last';
  /** The Lock date the last notice names; null otherwise. */
  lockOn: CalendarDay | null;
}

/** A refund or a lost chargeback made a paid Bill unpaid again. */
export interface BillReopenedEmail extends GraceBillEmailBase {
  kind: 'billing.bill-reopened';
}

/** The 1st's reminder: the Church still owes, with no paid Module on. */
export interface DebtStillOwedEmail extends BillingMoneyEmailBase {
  kind: 'billing.debt-still-owed';
  /** False without a payer: it asks for the Dados de cobrança. */
  hasPayer: boolean;
  actionUrl: string;
}

/** The Billing Lock applied: the paid Modules are read-only until the Bills are paid. */
export interface BillingLockAppliedEmail extends BillingEmailBase {
  kind: 'billing.lock-applied';
  lockedAt: Instant;
  churchTimezone: string;
  actionUrl: string;
}

/** A locked paid Module was turned off at the month's start. */
export interface ModuleTurnedOffAutomaticallyEmail extends BillingEmailBase {
  kind: 'billing.module-turned-off-automatically';
  module: string;
  appliedAt: Instant;
  churchTimezone: string;
  /** Whole reais a month it no longer charges; null with no price in effect. */
  priceReais: number | null;
  actionUrl: string;
}

/** A Courtesy ends in 30 days, and what the Bills cost from then. */
export interface CourtesyEndingEmail extends BillingEmailBase {
  kind: 'billing.courtesy-ending';
  until: CalendarDay;
  firstBillOn: CalendarDay;
  /** Each paid Module on, priced on the first Bill's day; empty with none on. */
  modules: BillingEmailModulePrice[];
  hasBillingProfile: boolean;
  /** The button: Faturamento. */
  actionUrl: string;
}

export type BillingEmailPayload =
  | TrialEndingEmail
  | ModuleDataDeletionEmail
  | CourtesyEndingEmail
  | MemberRangeApproachingEmail
  | MemberRangeCrossedEmail
  | PriceChangeEmail
  | TermsVersionEmail
  | BillIssuedEmail
  | PaymentConfirmedEmail
  | PaymentAttemptFailedEmail
  | PixAutomaticUnavailableEmail
  | PaymentMethodStoppedEmail
  | PaymentMethodOnFileEmail
  | BillOverdueEmail
  | BillReopenedEmail
  | DebtStillOwedEmail
  | BillingLockAppliedEmail
  | ModuleTurnedOffAutomaticallyEmail;
