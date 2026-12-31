import {
  addCalendarMonths,
  calendarDayBounds,
  compareCalendarDays,
  firstOfMonth,
  now,
  today,
} from '@lunalabs/time';
import type {
  AlertsOfInput,
  BillCounts,
  BillingOverview,
  BillingReaderDependencies,
  BillsPage,
  ChurchBillViews,
  ChurchToday,
  CountUnpaidInput,
  FindBillStatusInput,
  IBillingReader,
  IsLateInput,
  LateAmongInput,
  ListBillsInput,
  ModuleRangePrices,
  PixAutomaticOfInput,
  RangeAlert,
  RangePricesOfInput,
  ReadBillingInput,
  TodayOfInput,
  ViewsOfInput,
} from '../domain/contracts/application/billing-reader';
import type {
  BillRepository,
  ChurchBillSummary,
} from '../domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { PaymentProviderName } from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import {
  billStandingOf,
  canPayBill,
} from '../domain/services/bill/bill-standing';
import type { StoredBillStatus } from '../domain/services/bill/bill-standing.types';
import {
  courtesyInForceAt,
  freeUntil,
  getsBill,
  waitsForEndingNotice,
} from '../domain/services/courtesy/courtesy';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import { isOverdue, unpaidBillFactsOf } from '../domain/services/grace/overdue';
import { pixAutomaticStateOf } from '../domain/services/payment/pix-automatic-state';
import type { PixAutomaticState } from '../domain/services/payment/pix-automatic-state.types';
import { dueRangeNotices } from '../domain/services/pricing/range-notice';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** Vencida follows the one overdue rule (#1552), read only for an unpaid Bill. */
function isLate({
  summary,
  today: day,
  timeZone,
  backOnAt,
}: IsLateInput): boolean {
  const bill = unpaidBillFactsOf({ bill: summary, timeZone, backOnAt });
  return summary.status === 'unpaid' && isOverdue({ bill, today: day });
}

/**
 * Faturamento (spec #1551, sections 10 and 12): this month's Bill in the
 * Church's time zone, the payment method with Pix Automático's state and the
 * Member Range alerts; and the Bills before this month, so the current one
 * never shows twice. The next Bill stays with `previewNextBill` (Kit,
 * 2026-12-22).
 */
export class BillingReader implements IBillingReader {
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly billRepository: Pick<
    BillRepository,
    | 'findChurchBillOfMonth'
    | 'findChurchBillStatus'
    | 'listChurchBills'
    | 'listUnpaidChurchBills'
  >;
  private readonly memberCountRepository: Pick<
    MemberCountRepository,
    'findHighest'
  >;
  private readonly churchModuleRepository: Pick<
    ChurchModuleRepository,
    'listOn'
  >;
  private readonly priceTableRepository: Pick<
    PriceTableRepository,
    'findPriceInEffect'
  >;
  private readonly pixAutomaticRepository: Pick<
    PixAutomaticRepository,
    'findLatestAuthorization'
  >;
  private readonly platformSettingsRepository: BillingReaderDependencies['platformSettingsRepository'];
  private readonly billInvoiceReader: BillingReaderDependencies['billInvoiceReader'];
  private readonly provider: PaymentProviderName | null;
  private readonly approachingRatio: number;
  private readonly pixAutomaticEnabled: boolean;

  constructor({
    courtesyRepository,
    billRepository,
    memberCountRepository,
    churchModuleRepository,
    priceTableRepository,
    pixAutomaticRepository,
    platformSettingsRepository,
    billInvoiceReader,
    provider,
    policy,
  }: BillingReaderDependencies) {
    this.courtesyRepository = courtesyRepository;
    this.billRepository = billRepository;
    this.memberCountRepository = memberCountRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.priceTableRepository = priceTableRepository;
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.billInvoiceReader = billInvoiceReader;
    this.provider = provider;
    this.approachingRatio = policy.rangeApproachingRatio;
    this.pixAutomaticEnabled = policy.pixAutomaticEnabled;
  }

  async read({ churchId }: ReadBillingInput): Promise<BillingOverview> {
    const facts = await this.todayOf({ churchId });
    const { day, timeZone, periods } = facts;
    const month = firstOfMonth({ day });
    const summary = await this.billRepository.findChurchBillOfMonth({
      churchId,
      month,
    });
    const { bills, showsServiceInvoices } = await this.viewsOf({
      churchId,
      summaries: summary ? [summary] : [],
      today: day,
      timeZone,
    });
    const [currentBill = null] = bills;
    const billCounts = await this.countUnpaid({
      churchId,
      today: day,
      timeZone,
    });
    const pixAutomatic = await this.pixAutomaticOf({ churchId });
    const at = now();
    const courtesy = courtesyInForceAt({ periods, at, timeZone });
    // The alerts follow the count job's rule (spec #1554, section 6).
    const holdsAlerts = waitsForEndingNotice({ periods, at, timeZone });
    return {
      isBillingOff: this.provider === null,
      currentBill,
      billCounts,
      paymentMethod:
        pixAutomatic === 'active' ? 'pix-automatic' : 'pix-or-boleto-monthly',
      pixAutomatic,
      alerts: holdsAlerts
        ? []
        : await this.alertsOf({ churchId, month, facts }),
      courtesy: courtesy && {
        until: courtesy.until,
        endingNoticeSent: courtesy.endingNoticeSentAt !== null,
      },
      showsServiceInvoices,
    };
  }

  async listBills({
    churchId,
    limit,
    cursor,
  }: ListBillsInput): Promise<BillsPage> {
    const { day, timeZone } = await this.todayOf({ churchId });
    const thisMonth = firstOfMonth({ day });
    // A cursor never reaches this month: past Bills only.
    const isPastCursor =
      cursor !== undefined &&
      compareCalendarDays({ left: cursor, right: thisMonth }) < 0;
    const before = isPastCursor ? cursor : thisMonth;
    // One more than the page tells whether another page follows.
    const found = await this.billRepository.listChurchBills({
      churchId,
      before,
      limit: limit + 1,
    });
    const page = found.slice(0, limit);
    const views = await this.viewsOf({
      churchId,
      summaries: page,
      today: day,
      timeZone,
    });
    const last = page.at(-1);
    return found.length > limit && last
      ? { ...views, nextCursor: last.month }
      : views;
  }

  findBillStatus({
    churchId,
    billId,
  }: FindBillStatusInput): Promise<StoredBillStatus | null> {
    return this.billRepository.findChurchBillStatus({ churchId, billId });
  }

  /**
   * Each Bill with its standing, Pagar agora and Service Invoice, as both
   * reads show it. With billing off none is late and none can be paid (#1912).
   */
  private async viewsOf({
    churchId,
    summaries,
    today: day,
    timeZone,
  }: ViewsOfInput): Promise<ChurchBillViews> {
    const isOff = this.provider === null;
    const late = await this.lateAmong({ summaries, today: day, timeZone });
    const { showsServiceInvoices, byBillId } =
      await this.billInvoiceReader.read({
        churchId,
        billIds: summaries.map(({ id }) => id),
      });
    const bills = summaries.map((summary) => {
      const { id, month, issuedAt, dueOn, totalCentavos } = summary;
      const { forgivenReason, lines } = summary;
      const { status, paidOn, paidWith, hasPayer, hasPayableCharge } = summary;
      const { paidThrough } = summary;
      return {
        id,
        month,
        issuedAt,
        dueOn,
        totalCentavos,
        // A Bill back to unpaid keeps neither here.
        paidOn: status === 'paid' ? paidOn : null,
        paidWith: status === 'paid' ? paidWith : null,
        forgivenReason,
        lines,
        standing: billStandingOf({
          status,
          hasPayer,
          isOverdue: late.includes(summary),
        }),
        canPay:
          !isOff && canPayBill({ status, totalCentavos, hasPayableCharge }),
        canOpenReceipt:
          !isOff && status === 'paid' && paidThrough === this.provider,
        serviceInvoice: byBillId.get(id) ?? null,
      };
    });
    return { bills, showsServiceInvoices };
  }

  /** The overdue Bills among these; none with billing off (#1912). */
  private async lateAmong({
    summaries,
    today: day,
    timeZone,
  }: LateAmongInput): Promise<ChurchBillSummary[]> {
    if (this.provider === null) return [];
    const facts = { today: day, timeZone };
    const late = summaries.filter((summary) =>
      isLate({ ...facts, summary, backOnAt: null }),
    );
    // Read only with a Bill it can change: coming back on moves a start later.
    if (late.length === 0) return [];
    const { backOnAt } = parseBillingSwitch({
      stored: await this.platformSettingsRepository.findBillingSwitch({}),
    });
    return late.filter((summary) => isLate({ ...facts, summary, backOnAt }));
  }

  /** Every unpaid Bill, open or overdue, never both: the badge's own rule. */
  private async countUnpaid({
    churchId,
    today: day,
    timeZone,
  }: CountUnpaidInput): Promise<BillCounts> {
    const unpaid = await this.billRepository.listUnpaidChurchBills({
      churchId,
    });
    const late = await this.lateAmong({
      summaries: unpaid,
      today: day,
      timeZone,
    });
    return { open: unpaid.length - late.length, overdue: late.length };
  }

  /** Null while the setting is off or the deployment has no payment provider. */
  private async pixAutomaticOf({
    churchId,
  }: PixAutomaticOfInput): Promise<PixAutomaticState | null> {
    if (!this.pixAutomaticEnabled || !this.provider) return null;
    const latest = await this.pixAutomaticRepository.findLatestAuthorization({
      churchId,
      provider: this.provider,
    });
    return pixAutomaticStateOf({ latest });
  }

  private async todayOf({ churchId }: TodayOfInput): Promise<ChurchToday> {
    const facts = await this.courtesyRepository.findFacts({ churchId });
    const { timeZone } = facts;
    return { ...facts, day: today({ instant: now(), timeZone }) };
  }

  /** As the count job decides them, shown all month while they hold. */
  private async alertsOf({
    churchId,
    month,
    facts,
  }: AlertsOfInput): Promise<RangeAlert[]> {
    const modules = await this.churchModuleRepository.listOn({ churchId });
    if (modules.length === 0) return [];
    const repository = this.memberCountRepository;
    const highest = await repository.findHighest({ churchId, month });
    if (highest === null) return [];
    const lastMonthHighest = await repository.findHighest({
      churchId,
      month: addCalendarMonths({ day: month, months: -1 }),
    });
    const notices = dueRangeNotices({
      highest,
      lastMonthHighest,
      sent: [],
      approachingRatio: this.approachingRatio,
    });
    const alerts: RangeAlert[] = [];
    for (const notice of notices) {
      if (notice.kind === 'crossed') {
        alerts.push(notice);
        continue;
      }
      const nextPosition = notice.nextRange.position;
      const prices = { churchId, month, facts, modules, nextPosition };
      alerts.push({ ...notice, modules: await this.rangePricesOf(prices) });
    }
    return alerts;
  }

  /**
   * What the next Range changes, Module by Module, at the prices the next
   * Bill keeps: those in effect on next month's 1st, as in the count job's
   * notice. Nothing about money for a Church or a Module that is free.
   */
  private async rangePricesOf({
    month,
    facts: { timeZone, periods, trials },
    modules,
    nextPosition,
  }: RangePricesOfInput): Promise<ModuleRangePrices[]> {
    const at = now();
    const nextMonth = addCalendarMonths({ day: month, months: 1 });
    const isFreeChurch =
      courtesyInForceAt({ periods, at, timeZone }) !== null ||
      !getsBill({ periods, month: nextMonth, timeZone });
    if (isFreeChurch) return [];
    const billAt = calendarDayBounds({ day: nextMonth, timeZone }).start;
    const prices: ModuleRangePrices[] = [];
    for (const module of modules) {
      const trial = trials.find((row) => row.module === module) ?? null;
      if (freeUntil({ periods, at, timeZone, trial })) continue;
      const priceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange: nextPosition - 1,
        at: billAt,
      });
      const nextPriceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange: nextPosition,
        at: billAt,
      });
      if (priceReais === null || nextPriceReais === null) continue;
      if (priceReais === nextPriceReais) continue;
      prices.push({ module, priceReais, nextPriceReais });
    }
    return prices;
  }
}
