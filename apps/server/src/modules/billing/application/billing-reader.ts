import {
  addCalendarMonths,
  compareCalendarDays,
  firstOfMonth,
  now,
  today,
} from '@lunalabs/time';
import type {
  AlertsOfInput,
  BillingOverview,
  BillingReaderDependencies,
  BillsPage,
  ChurchBillViews,
  ChurchToday,
  IBillingReader,
  IsLateInput,
  ListBillsInput,
  PixAutomaticOfInput,
  ReadBillingInput,
  TodayOfInput,
  ViewsOfInput,
} from '../domain/contracts/application/billing-reader';
import type { BillRepository } from '../domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { PaymentProviderName } from '../domain/contracts/infrastructure/payment-provider';
import type { PixAutomaticRepository } from '../domain/contracts/infrastructure/pix-automatic.repository';
import {
  billStandingOf,
  canPayBill,
} from '../domain/services/bill/bill-standing';
import {
  courtesyInForceAt,
  waitsForEndingNotice,
} from '../domain/services/courtesy/courtesy';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import { isOverdue, unpaidBillFactsOf } from '../domain/services/grace/overdue';
import { pixAutomaticStateOf } from '../domain/services/payment/pix-automatic-state';
import type { PixAutomaticState } from '../domain/services/payment/pix-automatic-state.types';
import { dueRangeNotices } from '../domain/services/pricing/range-notice';
import type { RangeNotice } from '../domain/services/pricing/range-notice.types';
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
    'findChurchBillOfMonth' | 'listChurchBills'
  >;
  private readonly memberCountRepository: Pick<
    MemberCountRepository,
    'findHighest'
  >;
  private readonly churchModuleRepository: Pick<
    ChurchModuleRepository,
    'listOn'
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
    this.pixAutomaticRepository = pixAutomaticRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.billInvoiceReader = billInvoiceReader;
    this.provider = provider;
    this.approachingRatio = policy.rangeApproachingRatio;
    this.pixAutomaticEnabled = policy.pixAutomaticEnabled;
  }

  async read({ churchId }: ReadBillingInput): Promise<BillingOverview> {
    const { day, timeZone, periods } = await this.todayOf({ churchId });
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
    const pixAutomatic = await this.pixAutomaticOf({ churchId });
    const at = now();
    const courtesy = courtesyInForceAt({ periods, at, timeZone });
    // The alerts follow the count job's rule (spec #1554, section 6).
    const holdsAlerts = waitsForEndingNotice({ periods, at, timeZone });
    return {
      isBillingOff: this.provider === null,
      currentBill,
      paymentMethod:
        pixAutomatic === 'active' ? 'pix-automatic' : 'pix-or-boleto-monthly',
      pixAutomatic,
      alerts: holdsAlerts ? [] : await this.alertsOf({ churchId, month }),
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
    const facts = { today: day, timeZone };
    const late = isOff
      ? []
      : summaries.filter((summary) =>
          isLate({ ...facts, summary, backOnAt: null }),
        );
    // Read only with a Bill it can change: coming back on moves a start later.
    const { backOnAt } = parseBillingSwitch({
      stored:
        late.length > 0
          ? await this.platformSettingsRepository.findBillingSwitch({})
          : undefined,
    });
    const { showsServiceInvoices, byBillId } =
      await this.billInvoiceReader.read({
        churchId,
        billIds: summaries.map(({ id }) => id),
      });
    const bills = summaries.map((summary) => {
      const { id, month, issuedAt, dueOn, totalCentavos } = summary;
      const { forgivenReason, lines } = summary;
      const { status, hasPayer, hasPayableCharge } = summary;
      const overdue =
        late.includes(summary) && isLate({ ...facts, summary, backOnAt });
      return {
        id,
        month,
        issuedAt,
        dueOn,
        totalCentavos,
        forgivenReason,
        lines,
        standing: billStandingOf({ status, hasPayer, isOverdue: overdue }),
        canPay:
          !isOff && canPayBill({ status, totalCentavos, hasPayableCharge }),
        serviceInvoice: byBillId.get(id) ?? null,
      };
    });
    return { bills, showsServiceInvoices };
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
    const { timeZone, periods } = await this.courtesyRepository.findFacts({
      churchId,
    });
    return { day: today({ instant: now(), timeZone }), timeZone, periods };
  }

  /** As the count job decides them, shown all month while they hold. */
  private async alertsOf({
    churchId,
    month,
  }: AlertsOfInput): Promise<RangeNotice[]> {
    const modules = await this.churchModuleRepository.listOn({ churchId });
    if (modules.length === 0) return [];
    const repository = this.memberCountRepository;
    const highest = await repository.findHighest({ churchId, month });
    if (highest === null) return [];
    const lastMonthHighest = await repository.findHighest({
      churchId,
      month: addCalendarMonths({ day: month, months: -1 }),
    });
    return dueRangeNotices({
      highest,
      lastMonthHighest,
      sent: [],
      approachingRatio: this.approachingRatio,
    });
  }
}
