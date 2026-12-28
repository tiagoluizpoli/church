import { calendarDaysBetween, now, today } from '@lunalabs/time';
import type {
  BillingStandingDependencies,
  BillingStandingView,
  GetBillingStandingInput,
  HasOverdueBillInput,
  IBillingStanding,
  OverdueAmongInput,
  OverdueBillsNow,
  OverdueBillView,
  OverdueBillViewInput,
} from '../domain/contracts/application/billing-standing';
import type {
  GraceRepository,
  UnpaidDueBill,
} from '../domain/contracts/infrastructure/grace.repository';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import {
  arrivedLastNoticeOf,
  graceDatesOf,
} from '../domain/services/grace/grace-dates';
import {
  MAX_GRACE_PERIOD_DAYS,
  MIN_GRACE_PERIOD_DAYS,
  parseGracePeriod,
} from '../domain/services/grace/grace-period';
import { lockedModulesOffOn } from '../domain/services/grace/locked-modules-off';
import {
  graceTimelineStartOf,
  isOverdue,
  unpaidBillFactsOf,
} from '../domain/services/grace/overdue';

function overdueAmong({
  bills,
  timeZone,
  today: churchToday,
  backOnAt,
}: OverdueAmongInput): UnpaidDueBill[] {
  return bills.filter((bill) =>
    isOverdue({
      bill: unpaidBillFactsOf({ bill, timeZone, backOnAt }),
      today: churchToday,
    }),
  );
}

/**
 * The overdue rule for one Church (spec #1552, sections 5 and 6): the
 * turn-on refusal, `turnOnBlocked` and `getBillingStanding` all ask it. A
 * Church with nothing overdue costs one statement. While billing is off
 * nothing is overdue, and once back every late Bill counts from that day (#1912).
 */
export class BillingStanding implements IBillingStanding {
  private readonly graceRepository: GraceRepository;
  private readonly platformSettingsRepository: BillingStandingDependencies['platformSettingsRepository'];
  private readonly churchModuleRepository: BillingStandingDependencies['churchModuleRepository'];

  constructor({
    graceRepository,
    platformSettingsRepository,
    churchModuleRepository,
  }: BillingStandingDependencies) {
    this.graceRepository = graceRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.churchModuleRepository = churchModuleRepository;
  }

  async hasOverdueBill(input: HasOverdueBillInput): Promise<boolean> {
    return (await this.findOverdue(input)) !== null;
  }

  async countOverdueBills(input: HasOverdueBillInput): Promise<number> {
    const overdue = await this.findOverdue(input);
    return overdue?.bills.length ?? 0;
  }

  async getStanding({
    churchId,
    logError,
  }: GetBillingStandingInput): Promise<BillingStandingView> {
    const at = now();
    const overdue = await this.findOverdue({ churchId, at });
    if (!overdue) {
      return {
        overdueBills: [],
        nothingToLock: false,
        lockedModulesOffOn: null,
      };
    }
    const modules = await this.churchModuleRepository.list({ churchId });
    const stored =
      await this.platformSettingsRepository.findBillingGracePeriodDays({});
    const { graceDays, isInvalid } = parseGracePeriod({ stored });
    if (isInvalid) {
      // Never the value: it is free-form operator input.
      logError(
        `[Billing] billing_grace_period_days is not a whole number of days from ${MIN_GRACE_PERIOD_DAYS} to ${MAX_GRACE_PERIOD_DAYS}; using ${graceDays}`,
      );
    }
    return {
      overdueBills: overdue.bills.map((bill) =>
        this.viewOf({ bill, overdue, graceDays }),
      ),
      nothingToLock: !overdue.hasPaidModuleOn,
      lockedModulesOffOn: lockedModulesOffOn({
        modules,
        at,
        today: overdue.today,
      }),
    };
  }

  private async findOverdue({
    churchId,
    at,
    tx,
  }: HasOverdueBillInput): Promise<OverdueBillsNow | null> {
    const { timeZone, hasPaidModuleOn, bills } =
      await this.graceRepository.listUnpaidDue({ churchId, at, tx });
    if (timeZone === null) return null;
    const churchToday = today({ instant: at, timeZone });
    const facts = { timeZone, today: churchToday };
    const late = overdueAmong({ ...facts, bills, backOnAt: null });
    if (late.length === 0) return null;
    // Coming back on only moves a start later: a Bill not late stays so.
    const { isOff, backOnAt } = parseBillingSwitch({
      stored: await this.platformSettingsRepository.findBillingSwitch({ tx }),
    });
    if (isOff) return null;
    const overdue = overdueAmong({ ...facts, bills: late, backOnAt });
    if (overdue.length === 0) return null;
    return { ...facts, hasPaidModuleOn, bills: overdue, backOnAt };
  }

  private viewOf({
    bill,
    overdue,
    graceDays,
  }: OverdueBillViewInput): OverdueBillView {
    const { timeZone, today: churchToday, backOnAt } = overdue;
    const start = graceTimelineStartOf({
      bill: unpaidBillFactsOf({ bill, timeZone, backOnAt }),
    });
    if (!start) {
      throw new Error(`Bill ${bill.billId} is listed overdue without a start.`);
    }
    // A row written for an earlier start, before a reopen, sent nothing on this one.
    const current =
      bill.timeline?.startsOn === start.startsOn ? bill.timeline : null;
    const lastNoticeAt = current?.lastNoticeSentAt ?? null;
    const sent = arrivedLastNoticeOf({
      queuedOn: lastNoticeAt && today({ instant: lastNoticeAt, timeZone }),
      namedLockOn: current?.namedLockOn ?? null,
      arrivedLockOn: current?.arrivedLockOn ?? null,
    });
    return {
      billId: bill.billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      dueOn: bill.dueOn,
      hasPayer: bill.hasPayer,
      daysLate: calendarDaysBetween({
        start: start.startsOn,
        end: churchToday,
      }),
      ...graceDatesOf({ start, graceDays, today: churchToday, sent }),
    };
  }
}
