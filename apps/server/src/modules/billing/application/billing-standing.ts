import {
  calendarDaysBetween,
  compareCalendarDays,
  now,
  today,
} from '@lunalabs/time';
import type {
  BillingStandingDependencies,
  BillingStandingView,
  FactsOfInput,
  GetBillingStandingInput,
  HasOverdueBillInput,
  IBillingStanding,
  OverdueBillsNow,
  OverdueBillView,
  OverdueBillViewInput,
} from '../domain/contracts/application/billing-standing';
import type { GraceRepository } from '../domain/contracts/infrastructure/grace.repository';
import { graceDatesOf } from '../domain/services/grace/grace-dates';
import {
  MAX_GRACE_PERIOD_DAYS,
  MIN_GRACE_PERIOD_DAYS,
  parseGracePeriod,
} from '../domain/services/grace/grace-period';
import {
  graceTimelineStartOf,
  isOverdue,
} from '../domain/services/grace/overdue';
import type { OverdueBillFacts } from '../domain/services/grace/overdue.types';

/** A listed Bill as the overdue rule reads it, its instants made the Church's days. */
function factsOf({ bill, timeZone }: FactsOfInput): OverdueBillFacts {
  const { firstChargeAt, backToUnpaidAt, payerAttachedAt } = bill;
  const attachedOn =
    payerAttachedAt && today({ instant: payerAttachedAt, timeZone });
  return {
    status: 'unpaid',
    hasChurch: true,
    dueOn: bill.dueOn,
    hadPayerOnDueDay:
      bill.hasPayer &&
      (attachedOn === null ||
        compareCalendarDays({ left: attachedOn, right: bill.dueOn }) <= 0),
    firstChargeOn: firstChargeAt && today({ instant: firstChargeAt, timeZone }),
    reopenedOn: backToUnpaidAt && today({ instant: backToUnpaidAt, timeZone }),
  };
}

/**
 * The overdue rule for one Church (spec #1552, sections 5 and 6): the
 * turn-on refusal, `turnOnBlocked` and `getBillingStanding` all ask it. A
 * Church with nothing overdue costs one statement.
 */
export class BillingStanding implements IBillingStanding {
  private readonly graceRepository: GraceRepository;
  private readonly platformSettingsRepository: BillingStandingDependencies['platformSettingsRepository'];

  constructor({
    graceRepository,
    platformSettingsRepository,
  }: BillingStandingDependencies) {
    this.graceRepository = graceRepository;
    this.platformSettingsRepository = platformSettingsRepository;
  }

  async hasOverdueBill(input: HasOverdueBillInput): Promise<boolean> {
    return (await this.findOverdue(input)) !== null;
  }

  async getStanding({
    churchId,
    logError,
  }: GetBillingStandingInput): Promise<BillingStandingView> {
    const overdue = await this.findOverdue({ churchId, at: now() });
    if (!overdue) return { overdueBills: [], nothingToLock: false };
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
    const overdue = bills.filter((bill) =>
      isOverdue({ bill: factsOf({ bill, timeZone }), today: churchToday }),
    );
    if (overdue.length === 0) return null;
    return { timeZone, today: churchToday, hasPaidModuleOn, bills: overdue };
  }

  private viewOf({
    bill,
    overdue,
    graceDays,
  }: OverdueBillViewInput): OverdueBillView {
    const { timeZone, today: churchToday } = overdue;
    const start = graceTimelineStartOf({ bill: factsOf({ bill, timeZone }) });
    if (!start) {
      throw new Error(`Bill ${bill.billId} is listed overdue without a start.`);
    }
    // A row written for an earlier start, before a reopen, sent nothing on this one.
    const current =
      bill.timeline?.startsOn === start.startsOn ? bill.timeline : null;
    const lastNoticeAt = current?.lastNoticeSentAt ?? null;
    const sent = {
      lastNoticeOn: lastNoticeAt && today({ instant: lastNoticeAt, timeZone }),
      namedLockOn: current?.namedLockOn ?? null,
    };
    return {
      billId: bill.billId,
      month: bill.month,
      amountCentavos: bill.totalCentavos,
      dueOn: bill.dueOn,
      daysLate: calendarDaysBetween({
        start: start.startsOn,
        end: churchToday,
      }),
      ...graceDatesOf({ start, graceDays, today: churchToday, sent }),
    };
  }
}
