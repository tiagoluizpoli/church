import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type {
  BillInvoiceView,
  IBillInvoiceReader,
} from './bill-invoice-reader';
import type {
  BillRepository,
  ChurchBillSummary,
} from '@/modules/billing/domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrial } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PaymentProviderName } from '@/modules/billing/domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type {
  BillStanding,
  StoredBillStatus,
} from '@/modules/billing/domain/services/bill/bill-standing.types';
import type { CourtesyPeriod } from '@/modules/billing/domain/services/courtesy/courtesy.types';
import type { PixAutomaticState } from '@/modules/billing/domain/services/payment/pix-automatic-state.types';
import type {
  ApproachingRangeNotice,
  CrossedRangeNotice,
} from '@/modules/billing/domain/services/pricing/range-notice.types';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';

/** A Church's Bill as Faturamento shows it. */
export interface ChurchBillView
  extends Omit<
    ChurchBillSummary,
    | 'status'
    | 'hasPayer'
    | 'hasPayableCharge'
    | 'paidThrough'
    | 'payerAttachedAt'
    | 'firstChargeAt'
    | 'backToUnpaidAt'
  > {
  standing: BillStanding;
  /** Pagar agora is offered. */
  canPay: boolean;
  /** Paid, and its provider can be asked for the receipt. */
  canOpenReceipt: boolean;
  /** Its Service Invoice; null with none and none coming. */
  serviceInvoice: BillInvoiceView | null;
}

/** What a Module costs a month now and in the next Member Range, whole reais. */
export interface ModuleRangePrices {
  module: string;
  priceReais: number;
  nextPriceReais: number;
}

/** "Near the next Range", with what changes there. */
export interface ApproachingRangeAlert extends ApproachingRangeNotice {
  /**
   * The paid Modules on whose price the next Range changes. Empty under a
   * Courtesy, and without a Module that is free now or has no price.
   */
  modules: ModuleRangePrices[];
}

export type RangeAlert = ApproachingRangeAlert | CrossedRangeNotice;

/** How the Church pays: Pix or boleto each month, or Pix Automático while it is active. */
export type BillingPaymentMethod = 'pix-or-boleto-monthly' | 'pix-automatic';

export interface ReadBillingInput {
  churchId: ChurchId;
}

/** Every unpaid Bill of the Church, whatever its month, in one of the two. */
export interface BillCounts {
  /** Unpaid and not overdue. */
  open: number;
  /** By the one overdue rule (#1552). */
  overdue: number;
}

/** Faturamento's top (spec #1551, section 12, `getBilling`). */
export interface BillingOverview {
  /** The deployment has no payment provider: nothing can be paid (#1912). */
  isBillingOff: boolean;
  /** This month's Bill, in the Church's time zone; null without one. */
  currentBill: ChurchBillView | null;
  billCounts: BillCounts;
  paymentMethod: BillingPaymentMethod;
  /**
   * Pix Automático's state; null while the deployment's setting is off or it
   * has no payment provider.
   */
  pixAutomatic: PixAutomaticState | null;
  /**
   * Member Range alerts, only while a paid Module is on, and not while a
   * Courtesy waits for its ending notice (spec #1554, section 6).
   */
  alerts: RangeAlert[];
  /** The Courtesy in force now; null with none. */
  courtesy: BillingCourtesyView | null;
  /** Service Invoices are on, or a Bill of the Church has one (spec #1553). */
  showsServiceInvoices: boolean;
}

export interface BillingCourtesyView {
  /** Its last day, in the Church's time zone; null is open-ended. */
  until: CalendarDay | null;
  endingNoticeSent: boolean;
}

export interface FindBillStatusInput {
  churchId: ChurchId;
  billId: string;
}

export interface ListBillsInput {
  churchId: ChurchId;
  limit: number;
  /** The last month of the previous page; omitted for the first page. */
  cursor?: CalendarDay;
}

/** Faturas anteriores: the Bills before this month, latest first. */
export interface BillsPage {
  bills: ChurchBillView[];
  /** The month to pass as the next page's cursor; absent on the last page. */
  nextCursor?: CalendarDay;
  /** As on the overview: whatever Bills this page holds. */
  showsServiceInvoices: boolean;
}

/** Bills as both reads show them, and whether to show Service Invoices at all. */
export interface ChurchBillViews {
  bills: ChurchBillView[];
  showsServiceInvoices: boolean;
}

export interface ViewsOfInput {
  churchId: ChurchId;
  summaries: ChurchBillSummary[];
  today: CalendarDay;
  /** The Church's: the overdue rule reads the Bill's instants as its days. */
  timeZone: string;
}

export interface CountUnpaidInput {
  churchId: ChurchId;
  today: CalendarDay;
  timeZone: string;
}

export type LateAmongInput = Omit<ViewsOfInput, 'churchId'>;

export interface IsLateInput {
  summary: ChurchBillSummary;
  today: CalendarDay;
  /** The Church's: the overdue rule reads the Bill's instants as its days. */
  timeZone: string;
  /** When billing last came back on; null if it never was off. */
  backOnAt: Instant | null;
}

/** Today in the Church's time zone, that time zone, and what may be free. */
export interface ChurchToday {
  day: CalendarDay;
  timeZone: string;
  periods: CourtesyPeriod[];
  trials: ModuleTrial[];
}

export interface PixAutomaticOfInput {
  churchId: ChurchId;
}

export interface TodayOfInput {
  churchId: ChurchId;
}

export interface AlertsOfInput {
  churchId: ChurchId;
  /** This month's 1st, in the Church's time zone. */
  month: CalendarDay;
  facts: ChurchToday;
}

export interface RangePricesOfInput extends AlertsOfInput {
  modules: readonly string[];
  /** The next Range's position, from 2. */
  nextPosition: number;
}

/** Faturamento's reads; it writes nothing and calls no provider. */
export interface IBillingReader {
  read(input: ReadBillingInput): Promise<BillingOverview>;
  listBills(input: ListBillsInput): Promise<BillsPage>;
  /** One Bill's stored status, a single read; null for no such Bill of the Church. */
  findBillStatus(input: FindBillStatusInput): Promise<StoredBillStatus | null>;
}

export interface BillingReaderDependencies {
  /** The Church's time zone and Courtesy periods, in the statement that reads its time zone. */
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  billRepository: Pick<
    BillRepository,
    | 'findChurchBillOfMonth'
    | 'findChurchBillStatus'
    | 'listChurchBills'
    | 'listUnpaidChurchBills'
  >;
  memberCountRepository: Pick<MemberCountRepository, 'findHighest'>;
  /** Which paid Modules are on: Range alerts show only with one. */
  churchModuleRepository: Pick<ChurchModuleRepository, 'listOn'>;
  /** Read only for a Church near the next Range. */
  priceTableRepository: Pick<PriceTableRepository, 'findPriceInEffect'>;
  pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'findLatestAuthorization'
  >;
  /** When billing came back on, read only for a Bill past its due day. */
  platformSettingsRepository: Pick<
    PlatformSettingsRepository,
    'findBillingSwitch'
  >;
  /** The state of each Bill's Service Invoice. */
  billInvoiceReader: Pick<IBillInvoiceReader, 'read'>;
  /** The deployment's payment provider; null when it has none. */
  provider: PaymentProviderName | null;
  policy: Pick<
    AppConfig['billing'],
    'rangeApproachingRatio' | 'pixAutomaticEnabled'
  >;
}
