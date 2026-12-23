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
  ChurchBillView,
  ChurchToday,
  IBillingReader,
  ListBillsInput,
  PixAutomaticOfInput,
  ReadBillingInput,
  TodayOfInput,
  ViewOfInput,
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
import { isOverdue, unpaidBillFactsOf } from '../domain/services/grace/overdue';
import { pixAutomaticStateOf } from '../domain/services/payment/pix-automatic-state';
import type { PixAutomaticState } from '../domain/services/payment/pix-automatic-state.types';
import { dueRangeNotices } from '../domain/services/pricing/range-notice';
import type { RangeNotice } from '../domain/services/pricing/range-notice.types';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

/** A Bill with its standing and Pagar agora, as both reads show it. */
function viewOf({
  summary,
  today: day,
  timeZone,
}: ViewOfInput): ChurchBillView {
  const { id, month, issuedAt, dueOn, totalCentavos, forgivenReason, lines } =
    summary;
  const { status, hasPayer, hasPayableCharge } = summary;
  // Vencida follows the one overdue rule (#1552), read only for an unpaid Bill.
  const facts = unpaidBillFactsOf({ bill: summary, timeZone });
  const overdue = status === 'unpaid' && isOverdue({ bill: facts, today: day });
  return {
    id,
    month,
    issuedAt,
    dueOn,
    totalCentavos,
    forgivenReason,
    lines,
    standing: billStandingOf({ status, hasPayer, isOverdue: overdue }),
    canPay: canPayBill({ status, totalCentavos, hasPayableCharge }),
  };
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
  private readonly provider: PaymentProviderName | null;
  private readonly approachingRatio: number;
  private readonly pixAutomaticEnabled: boolean;

  constructor({
    courtesyRepository,
    billRepository,
    memberCountRepository,
    churchModuleRepository,
    pixAutomaticRepository,
    provider,
    policy,
  }: BillingReaderDependencies) {
    this.courtesyRepository = courtesyRepository;
    this.billRepository = billRepository;
    this.memberCountRepository = memberCountRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.pixAutomaticRepository = pixAutomaticRepository;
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
    const pixAutomatic = await this.pixAutomaticOf({ churchId });
    const at = now();
    const courtesy = courtesyInForceAt({ periods, at, timeZone });
    // The alerts follow the count job's rule (spec #1554, section 6).
    const holdsAlerts = waitsForEndingNotice({ periods, at, timeZone });
    return {
      currentBill: summary ? viewOf({ summary, today: day, timeZone }) : null,
      paymentMethod:
        pixAutomatic === 'active' ? 'pix-automatic' : 'pix-or-boleto-monthly',
      pixAutomatic,
      alerts: holdsAlerts ? [] : await this.alertsOf({ churchId, month }),
      courtesy: courtesy && {
        until: courtesy.until,
        endingNoticeSent: courtesy.endingNoticeSentAt !== null,
      },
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
    const bills = page.map((summary) =>
      viewOf({ summary, today: day, timeZone }),
    );
    const last = page.at(-1);
    return found.length > limit && last
      ? { bills, nextCursor: last.month }
      : { bills };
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
