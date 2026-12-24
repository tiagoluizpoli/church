import {
  calendarDaysBetween,
  compareCalendarDays,
  compareInstants,
  today as dayOf,
  now,
} from '@lunalabs/time';
import type {
  BillingState,
  BillingStatusReaderDependencies,
  BillingStatusReport,
  ChurchBillingStatus,
  ChurchLock,
  ChurchModuleStanding,
  ChurchOverdue,
  DeletedChurchInvoice,
  DeletedChurchRefund,
  DeletedChurchRefundsOfInput,
  IBillingStatusReader,
  InvoiceReviewOfInput,
  IsNearBoundaryInput,
  LockOfInput,
  OverdueOfInput,
  ReadReportInput,
  ReviewOfInput,
  StandingOfInput,
  StatusOfInput,
} from '../domain/contracts/application/billing-status-reader';
import type { BillingStatusRepository } from '../domain/contracts/infrastructure/billing-status.repository';
import { courtesyInForceAt } from '../domain/services/courtesy/courtesy';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import {
  graceTimelineStartOf,
  isOverdue,
  unpaidBillFactsOf,
} from '../domain/services/grace/overdue';
import { memberCountMonthOf } from '../domain/services/pricing/member-count-month';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import { dueRangeNotices } from '../domain/services/pricing/range-notice';
import { invoiceReviewLineOf } from '../domain/services/report/invoice-review';
import { reviewLinesOf } from '../domain/services/report/review';
import type {
  ReviewedBill,
  ReviewLine,
} from '../domain/services/report/review.types';

/**
 * `billing-status` (spec #1554, section 7): loads everything in a fixed set of
 * statements, then asks the same rules the app asks, in memory. Writes nothing.
 * While billing is off it still lists what is owed as overdue (#1912): the
 * app's rule says nothing is, but the debts stay.
 */
export class BillingStatusReader implements IBillingStatusReader {
  private readonly repository: BillingStatusRepository;
  private readonly platformSettingsRepository: BillingStatusReaderDependencies['platformSettingsRepository'];
  private readonly invoiceSettings: BillingStatusReaderDependencies['invoiceSettings'];
  private readonly unitOfWork: BillingStatusReaderDependencies['unitOfWork'];
  private readonly switchableModules: readonly string[];
  private readonly approachingRatio: number;

  constructor({
    billingStatusRepository,
    platformSettingsRepository,
    invoiceSettings,
    unitOfWork,
    switchableModules,
    policy,
  }: BillingStatusReaderDependencies) {
    this.repository = billingStatusRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.invoiceSettings = invoiceSettings;
    this.unitOfWork = unitOfWork;
    this.switchableModules = switchableModules;
    this.approachingRatio = policy.rangeApproachingRatio;
  }

  async read(): Promise<BillingStatusReport> {
    // One snapshot: a Waiver committed between two statements shows whole or not at all.
    return this.unitOfWork.runWith({
      work: (tx) => this.readReport({ tx }),
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
  }

  private async readReport({
    tx,
  }: ReadReportInput): Promise<BillingStatusReport> {
    const at = now();
    const repository = this.repository;
    const modules = this.switchableModules;
    const { backOnAt } = parseBillingSwitch({
      stored: await this.platformSettingsRepository.findBillingSwitch({ tx }),
    });
    const churches = await repository.listChurches({ tx });
    const moduleRows = await repository.listModules({ modules, tx });
    const trials = await repository.listTrials({ modules, tx });
    const bills = await repository.listUnpaidBills({ tx });
    const months = churches.map(({ timeZone }) =>
      memberCountMonthOf({ at, timeZone }),
    );
    const counts = await repository.listMemberCounts({
      months: [...new Set(months)],
      tx,
    });
    const payments = await repository.listReviewPayments({ tx });
    const invoices = await repository.listReviewInvoices({ tx });
    const invoiceSettings = await this.invoiceSettings.read({ tx });

    const modulesOf = Map.groupBy(moduleRows, ({ churchId }) => churchId);
    const trialsOf = Map.groupBy(trials, ({ churchId }) => churchId);
    const billsOf = Map.groupBy(bills, ({ churchId }) => churchId);
    const countsOf = Map.groupBy(counts, ({ churchId }) => churchId);
    const paymentsOf = Map.groupBy(payments, ({ bill }) => bill.churchId);
    const invoicesOf = Map.groupBy(invoices, ({ churchId }) => churchId);
    const statuses = churches.map((church) => {
      const { churchId, timeZone } = church;
      const month = memberCountMonthOf({ at, timeZone });
      const count = countsOf.get(churchId)?.find((row) => row.month === month);
      return this.statusOf({
        church,
        at,
        modules: modulesOf.get(churchId) ?? [],
        trials: trialsOf.get(churchId) ?? [],
        bills: billsOf.get(churchId) ?? [],
        members: count?.highestCount ?? null,
        payments: paymentsOf.get(churchId) ?? [],
        invoices: invoicesOf.get(churchId) ?? [],
        backOnAt,
      });
    });
    return {
      churches: statuses,
      deletedChurchRefunds: deletedChurchRefundsOf({
        payments: paymentsOf.get(null) ?? [],
        at,
      }),
      deletedChurchInvoices: invoiceReviewOf({
        invoices: invoicesOf.get(null) ?? [],
        at,
      }),
      invoiceSettings,
    };
  }

  private statusOf({
    church,
    at,
    modules,
    trials,
    bills,
    members,
    payments,
    invoices,
    backOnAt,
  }: StatusOfInput): ChurchBillingStatus {
    const { name, slug, timeZone, courtesyPeriods: periods } = church;
    const today = dayOf({ instant: at, timeZone });
    const standings = this.switchableModules.map((module) =>
      standingOf({ module, modules, trials, today, timeZone }),
    );
    const overdue = overdueOf({ bills, today, timeZone, backOnAt });
    const period = courtesyInForceAt({ periods, at, timeZone });
    const lock = lockOf({ modules });
    const isInTrial = modules.some(
      ({ module }) =>
        module.isOn &&
        trials.some(
          (trial) =>
            trial.module === module.module &&
            compareCalendarDays({ left: trial.lastDay, right: today }) >= 0,
        ),
    );
    const state: BillingState =
      lock?.kind === 'locked'
        ? 'Locked'
        : overdue
          ? 'Overdue'
          : period
            ? 'Courtesy'
            : isInTrial
              ? 'Trial'
              : modules.some(({ module }) => module.isOn)
                ? 'Paying'
                : 'No paid module';
    return {
      name,
      slug,
      timeZone,
      state,
      overdue,
      lock,
      courtesy: period && { until: period.until },
      modules: standings,
      members,
      memberRange: members === null ? null : memberRangeOf({ count: members }),
      isNearBoundary: this.isNearBoundary({ members }),
      review: reviewOf({ payments, today }),
      invoiceReview: invoiceReviewOf({ invoices, at }).map(({ line }) => line),
    };
  }

  private isNearBoundary({ members }: IsNearBoundaryInput): boolean {
    if (members === null) return false;
    // Nothing sent and no month before: the flag stays all month, also once the notice went out.
    const notices = dueRangeNotices({
      highest: members,
      lastMonthHighest: null,
      sent: [],
      approachingRatio: this.approachingRatio,
    });
    return notices.some(({ kind }) => kind === 'approaching');
  }
}

function standingOf({
  module,
  modules,
  trials,
  today,
  timeZone,
}: StandingOfInput): ChurchModuleStanding {
  const stored = modules.find((row) => row.module.module === module)?.module;
  // No row means off.
  if (!stored?.isOn) return { module, state: 'off' };
  if (stored.lockedSince) return { module, state: 'locked' };
  if (stored.turningOff) {
    const { appliesNotBefore: instant } = stored.turningOff;
    const day = dayOf({ instant, timeZone });
    return { module, state: 'turning-off', day };
  }
  const lastDay = trials.find((trial) => trial.module === module)?.lastDay;
  if (lastDay && compareCalendarDays({ left: lastDay, right: today }) >= 0) {
    return { module, state: 'trial', day: lastDay };
  }
  return { module, state: 'on' };
}

/** Only a Module that is on is locked or waits for its Lock; the earliest says it. */
function lockOf({ modules }: LockOfInput): ChurchLock | null {
  const on = modules.map(({ module }) => module).filter(({ isOn }) => isOn);
  // list-order: only the earliest Lock instant of one Church's Modules is taken
  const [since] = on
    .flatMap(({ lockedSince }) => (lockedSince ? [lockedSince] : []))
    .toSorted((left, right) => compareInstants({ left, right }));
  if (since) return { kind: 'locked', since };
  // list-order: only the earliest waiting instant of one Church's Modules is taken
  const [until] = on
    .flatMap(({ lockWaiting }) => (lockWaiting ? [lockWaiting.latestAt] : []))
    .toSorted((left, right) => compareInstants({ left, right }));
  return until ? { kind: 'waiting', until } : null;
}

function overdueOf({
  bills,
  today,
  timeZone,
  backOnAt,
}: OverdueOfInput): ChurchOverdue | null {
  const overdue = bills.flatMap((stored) => {
    const bill = unpaidBillFactsOf({ bill: stored, timeZone, backOnAt });
    if (!isOverdue({ bill, today })) return [];
    const start = graceTimelineStartOf({ bill });
    if (!start) return [];
    const days = calendarDaysBetween({ start: start.startsOn, end: today });
    return [{ totalCentavos: stored.totalCentavos, days }];
  });
  if (overdue.length === 0) return null;
  return {
    count: overdue.length,
    totalCentavos: overdue.reduce((sum, row) => sum + row.totalCentavos, 0),
    days: Math.max(...overdue.map(({ days }) => days)),
  };
}

/**
 * Money to refund on the Bills of deleted Churches, Bill by Bill in the order
 * read. Only refunds owed: a partial refund is listed by the Church's own day.
 */
function deletedChurchRefundsOf({
  payments,
  at,
}: DeletedChurchRefundsOfInput): DeletedChurchRefund[] {
  // Any time zone: the day decides only which partial refunds are listed.
  const today = dayOf({ instant: at, timeZone: 'UTC' });
  const byBill = Map.groupBy(payments, ({ bill }) => bill.billId);
  return [...byBill].flatMap(([billId, rows]) =>
    reviewOf({ payments: rows, today }).flatMap((line) =>
      line.kind === 'partial-refund' ? [] : [{ billId, line }],
    ),
  );
}

/** The invoices somebody has to look at, in the order read. */
function invoiceReviewOf({
  invoices,
  at,
}: InvoiceReviewOfInput): DeletedChurchInvoice[] {
  return invoices.flatMap(({ billId, invoice }) => {
    const line = invoiceReviewLineOf({ invoice, at });
    return line ? [{ billId, line }] : [];
  });
}

/** The Church's Review lines, Bill by Bill in the order read. */
function reviewOf({ payments, today }: ReviewOfInput): ReviewLine[] {
  const byBill = Map.groupBy(payments, ({ bill }) => bill.billId);
  return [...byBill.values()].flatMap((rows) => {
    const [first] = rows;
    if (!first) return [];
    const { month, status, forgivenReason, totalCentavos } = first.bill;
    const bill: ReviewedBill = {
      month,
      status,
      forgivenReason,
      totalCentavos,
      payments: rows.map(({ chargeId, kind, amountCentavos, happenedOn }) => ({
        chargeId,
        kind,
        amountCentavos,
        happenedOn,
      })),
    };
    return reviewLinesOf({ bill, today });
  });
}
