import type { CalendarDay } from '@lunalabs/time';
import type { CourtesyPeriod } from '../../services/courtesy/courtesy.types';
import type { StoredUnpaidBill } from '../../services/grace/overdue.types';
import type { ReviewedBill } from '../../services/report/review.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchModule } from '@/modules/core/domain/entities/church-module';

export interface ReportedChurch {
  churchId: ChurchId;
  name: string;
  slug: string;
  timeZone: string;
  courtesyPeriods: CourtesyPeriod[];
}

export interface ReportedModule {
  churchId: ChurchId;
  module: ChurchModule;
}

export interface ReportedTrial {
  churchId: ChurchId;
  module: string;
  lastDay: CalendarDay;
}

export interface ReportedUnpaidBill extends StoredUnpaidBill {
  churchId: ChurchId;
  totalCentavos: number;
}

export interface ReportedMemberCount {
  churchId: ChurchId;
  month: CalendarDay;
  highestCount: number;
}

export interface ReportedReviewBill extends Omit<ReviewedBill, 'payments'> {
  /** Null once the Church is deleted: its Bill stays (#1545 W8). */
  churchId: ChurchId | null;
  billId: string;
}

export interface ReportedPayment {
  bill: ReportedReviewBill;
  chargeId: string;
  kind: ReviewedBill['payments'][number]['kind'];
  amountCentavos: number;
  happenedOn: CalendarDay;
}

export interface ListReportedModulesInput {
  /** The paid Modules. */
  modules: readonly string[];
}

export interface ListReportedMemberCountsInput {
  months: CalendarDay[];
}

/**
 * What `billing-status` reads: every method is one statement over all
 * Churches, never one per Church, and none reads a payer or a person.
 */
export interface BillingStatusRepository {
  /** Every Church with its Courtesy periods, by name. */
  listChurches(): Promise<ReportedChurch[]>;
  listModules(input: ListReportedModulesInput): Promise<ReportedModule[]>;
  listTrials(input: ListReportedModulesInput): Promise<ReportedTrial[]>;
  /** Unpaid Bills of every Church, through the unpaid-Bill index. */
  listUnpaidBills(): Promise<ReportedUnpaidBill[]>;
  listMemberCounts(
    input: ListReportedMemberCountsInput,
  ): Promise<ReportedMemberCount[]>;
  /**
   * The whole payment history of each forgiven Bill and each with a second or
   * partly refunded payment, by month and then as it happened; a deleted
   * Church's Bills too. It reads no payer.
   */
  listReviewPayments(): Promise<ReportedPayment[]>;
}
