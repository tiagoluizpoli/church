import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { InvoiceSettings } from '../../services/invoice/invoice-settings.types';
import type { MemberRange } from '../../services/pricing/member-range.types';
import type { InvoiceReviewLine } from '../../services/report/invoice-review.types';
import type {
  ReviewLine,
  ReviewRefundDue,
} from '../../services/report/review.types';
import type { IInvoiceSettingsReader } from './invoice-settings-reader';
import type {
  BillingStatusRepository,
  ReportedChurch,
  ReportedInvoice,
  ReportedModule,
  ReportedPayment,
  ReportedTrial,
  ReportedUnpaidBill,
} from '@/modules/billing/domain/contracts/infrastructure/billing-status.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** The first that applies, in this order. */
export const BILLING_STATES = [
  'Locked',
  'Overdue',
  'Courtesy',
  'Trial',
  'Paying',
  'No paid module',
] as const;
export type BillingState = (typeof BILLING_STATES)[number];

export interface ChurchOverdue {
  count: number;
  totalCentavos: number;
  /** Since the oldest one's Grace timeline start, as `getBillingStanding` counts. */
  days: number;
}

export type ChurchLock =
  | { kind: 'locked'; since: Instant }
  | { kind: 'waiting'; until: Instant };

/** `until` null is open-ended. */
export interface ChurchCourtesy {
  until: CalendarDay | null;
}

export type ChurchModuleStanding =
  | { module: string; state: 'on' | 'locked' | 'off' }
  | { module: string; state: 'trial' | 'turning-off'; day: CalendarDay };

/** One row of `billing-status`; it holds no personal data. */
export interface ChurchBillingStatus {
  name: string;
  slug: string;
  timeZone: string;
  state: BillingState;
  overdue: ChurchOverdue | null;
  lock: ChurchLock | null;
  courtesy: ChurchCourtesy | null;
  modules: ChurchModuleStanding[];
  /** This month's highest count; null before the month's first. */
  members: number | null;
  memberRange: MemberRange | null;
  isNearBoundary: boolean;
  review: ReviewLine[];
  invoiceReview: InvoiceReviewLine[];
}

/** Money to refund on a Bill whose Church was deleted: no name, no payer. */
export interface DeletedChurchRefund {
  billId: string;
  line: ReviewRefundDue;
}

/** An invoice to look at on a Bill whose Church was deleted. */
export interface DeletedChurchInvoice {
  billId: string;
  line: InvoiceReviewLine;
}

export interface BillingStatusReport {
  /** Every Church, by name. */
  churches: ChurchBillingStatus[];
  /** Apart from the Churches and their totals, by month as read. */
  deletedChurchRefunds: DeletedChurchRefund[];
  deletedChurchInvoices: DeletedChurchInvoice[];
  /** Whether Service Invoices are on, and what is missing. */
  invoiceSettings: InvoiceSettings;
}

export interface BillingStatusReaderDependencies {
  billingStatusRepository: BillingStatusRepository;
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findBillingSwitch'
  >;
  invoiceSettings: IInvoiceSettingsReader;
  unitOfWork: UnitOfWork;
  switchableModules: readonly string[];
  policy: Pick<AppConfig['billing'], 'rangeApproachingRatio'>;
}

export interface IBillingStatusReader {
  /** Every Church, by name, in the same statements for any number of them. */
  read(): Promise<BillingStatusReport>;
}

export interface ReadReportInput {
  tx: TransactionContext;
}

export interface StatusOfInput {
  church: ReportedChurch;
  at: Instant;
  modules: ReportedModule[];
  trials: ReportedTrial[];
  bills: ReportedUnpaidBill[];
  members: number | null;
  payments: ReportedPayment[];
  invoices: ReportedInvoice[];
  /** When billing last came back on; null if it never was off. */
  backOnAt: Instant | null;
}

export interface IsNearBoundaryInput {
  members: number | null;
}

export interface StandingOfInput {
  module: string;
  modules: ReportedModule[];
  trials: ReportedTrial[];
  today: CalendarDay;
  timeZone: string;
}

export interface LockOfInput {
  modules: ReportedModule[];
}

export interface OverdueOfInput {
  bills: ReportedUnpaidBill[];
  today: CalendarDay;
  timeZone: string;
  backOnAt: Instant | null;
}

export interface ReviewOfInput {
  payments: ReportedPayment[];
  today: CalendarDay;
}

export interface InvoiceReviewOfInput {
  invoices: ReportedInvoice[];
  at: Instant;
}

export interface DeletedChurchRefundsOfInput {
  payments: ReportedPayment[];
  at: Instant;
}
