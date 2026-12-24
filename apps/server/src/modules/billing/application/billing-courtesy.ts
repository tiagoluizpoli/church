import {
  addCalendarMonths,
  calendarDayBounds,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  fromDate,
  now,
  today as todayOf,
} from '@lunalabs/time';
import type {
  BillingCourtesyDependencies,
  CourtesyOutcome,
  CourtesyPlan,
  EndCourtesyInput,
  GrantCourtesyInput,
  IBillingCourtesy,
  PlanOfInput,
  RunCourtesyCommandInput,
} from '../domain/contracts/application/billing-courtesy';
import {
  courtesyInForceAt,
  earliestCourtesyEnd,
  firstBillAfterCourtesy,
  getsBill,
} from '../domain/services/courtesy/courtesy';
import type { CourtesyPeriod } from '../domain/services/courtesy/courtesy.types';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import { isOverdue, unpaidBillFactsOf } from '../domain/services/grace/overdue';
import type { ChurchSlug } from '@/modules/core/domain/entities/church';

/** Enough months back for every unpaid Bill a Church can still owe. */
const UNPAID_LOOKBACK_MONTHS = 120;

/**
 * The Platform Operator's Courtesy commands (spec #1554, section 4). Each
 * works everything out under the Church's lock, reading the clock only once it
 * holds it, so a command beside the 1st's issuing sees the month the issuing
 * sees. With `confirm` it writes the period and its Operator Action in one
 * transaction; without it nothing is written. A Courtesy never changes a Bill,
 * so it never asks the settle step.
 */
export class BillingCourtesy implements IBillingCourtesy {
  private readonly deps: BillingCourtesyDependencies;

  constructor(deps: BillingCourtesyDependencies) {
    this.deps = deps;
  }

  grant({ until, ...command }: GrantCourtesyInput): Promise<CourtesyOutcome> {
    return this.run({
      ...command,
      kind: 'courtesy_granted',
      decide: ({ earliest, running }) => {
        // The same end again changes nothing, however near it is.
        if (running && running.until === until) {
          return { kind: 'unchanged', until };
        }
        if (
          until &&
          compareCalendarDays({ left: until, right: earliest }) < 0
        ) {
          return { kind: 'too-soon', earliest };
        }
        return { kind: 'change', until };
      },
    });
  }

  end({ on, ...command }: EndCourtesyInput): Promise<CourtesyOutcome> {
    return this.run({
      ...command,
      kind: 'courtesy_ended',
      decide: ({ earliest, running }) => {
        if (!running) return { kind: 'none' };
        // With no day, one already ending by the earliest end stays as it is.
        const endsByEarliest =
          running.until !== null &&
          compareCalendarDays({ left: running.until, right: earliest }) <= 0;
        if (on === null && endsByEarliest) {
          return { kind: 'unchanged', until: running.until };
        }
        const until = on ?? earliest;
        if (running.until === until) return { kind: 'unchanged', until };
        if (compareCalendarDays({ left: until, right: earliest }) < 0) {
          return { kind: 'too-soon', earliest };
        }
        // Only brings the end closer: a later one is grant-courtesy's.
        if (
          running.until !== null &&
          compareCalendarDays({ left: until, right: running.until }) > 0
        ) {
          return { kind: 'later' };
        }
        return { kind: 'change', until };
      },
    });
  }

  private async run({
    church,
    operatorId,
    reason,
    confirm,
    kind,
    decide,
  }: RunCourtesyCommandInput): Promise<CourtesyOutcome> {
    const { churchRepository, churchAccessRepository, courtesyRepository } =
      this.deps;
    const found = await churchRepository.getBySlug({
      slug: church as ChurchSlug,
    });
    const churchId = found.id;
    return this.deps.unitOfWork.run(async (tx) => {
      await churchAccessRepository.lockChurch({ churchId, tx });
      // Read after the lock: "today" and the start are the ones the issuing sees.
      const at = now();
      const { timeZone, periods } = await courtesyRepository.findFacts({
        churchId,
        tx,
      });
      const today = todayOf({ instant: at, timeZone });
      const running = courtesyInForceAt({ periods, at, timeZone });
      const decision = decide({
        earliest: earliestCourtesyEnd({
          day: today,
          startedAt: running?.startedAt ?? at,
          timeZone,
        }),
        running,
      });
      if (decision.kind !== 'change') return decision;
      const { until } = decision;
      const changed: CourtesyPeriod[] = running
        ? periods.map((period) =>
            period.id === running.id ? { ...period, until } : period,
          )
        : [
            ...periods,
            { id: '', startedAt: at, until, endingNoticeSentAt: null },
          ];
      const plan = await this.planOf({
        change: { churchId, running, until },
        churchName: found.name,
        churchCreatedAt: fromDate({ date: found.createdAt }),
        periods: changed,
        timeZone,
        today,
        tx,
      });
      if (!confirm) return { kind: 'planned', plan };
      if (running) {
        await courtesyRepository.changeEnd({ id: running.id, until, tx });
      } else {
        await courtesyRepository.start({ churchId, startedAt: at, until, tx });
      }
      const endOf = (day: string | null) => ({ until: day ?? 'open-ended' });
      await this.deps.operatorActions.record({
        at,
        operatorId,
        church: { id: churchId, name: found.name },
        kind,
        reason,
        before: running ? endOf(running.until) : {},
        after: endOf(until),
        tx,
      });
      return { kind: 'done', plan };
    });
  }

  /** The preview's facts, with the change applied to the Church's periods. */
  private async planOf({
    change: { churchId, running, until },
    churchName,
    churchCreatedAt,
    periods,
    timeZone,
    today,
    tx,
  }: PlanOfInput): Promise<CourtesyPlan> {
    const {
      billRepository,
      churchModuleRepository,
      platformSettingsRepository,
    } = this.deps;
    const { isOff, backOnAt } = parseBillingSwitch({
      stored: await platformSettingsRepository.findBillingSwitch({ tx }),
    });
    const thisMonth = firstOfMonth({ day: today });
    const nextMonth = addCalendarMonths({ day: thisMonth, months: 1 });
    const free = (month: typeof thisMonth) =>
      !getsBill({ periods, month, timeZone });
    // As the issuing step decides: only a month that started after the Church
    // was created is billed.
    const { start: monthStart } = calendarDayBounds({
      day: thisMonth,
      timeZone,
    });
    const existedOnThe1st =
      compareInstants({ left: churchCreatedAt, right: monthStart }) < 0;
    const billed = await billRepository.findBilledMonth({
      churchId,
      month: thisMonth,
      tx,
    });
    const bills = await billRepository.listChurchBills({
      churchId,
      before: nextMonth,
      limit: UNPAID_LOOKBACK_MONTHS,
      tx,
    });
    const modules = await churchModuleRepository.list({ churchId, tx });
    return {
      churchName,
      running: running !== null,
      until,
      firstFreeMonth: [thisMonth, nextMonth].find(free) ?? null,
      isBillingOff: isOff,
      firstBillOn: isOff
        ? null
        : until && firstBillAfterCourtesy({ day: until }),
      stillBilledMonth:
        !isOff && existedOnThe1st && !billed && !free(thisMonth)
          ? thisMonth
          : null,
      unpaidBills: bills
        .filter(({ status }) => status === 'unpaid')
        .map((bill) => ({
          month: bill.month,
          totalCentavos: bill.totalCentavos,
          overdue: isOverdue({
            bill: unpaidBillFactsOf({ bill, timeZone, backOnAt }),
            today,
          }),
        }))
        .reverse(),
      lockedModules: modules
        .filter(({ isOn, lockedSince }) => isOn && lockedSince !== null)
        .map(({ module }) => module),
      lockWaitingModules: modules
        .filter(({ isOn, lockWaiting }) => isOn && lockWaiting !== null)
        .map(({ module }) => module),
    };
  }
}
