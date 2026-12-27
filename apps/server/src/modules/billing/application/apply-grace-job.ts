import {
  compareCalendarDays,
  firstOfMonth,
  type Instant,
  now,
  today,
} from '@lunalabs/time';
import type { TimedJob } from '@lunalabs/timed-work';
import type {
  ApplyGraceJobDependencies,
  ApplyToBillInput,
  ApplyToChurchInput,
  BillOutcome,
  ChurchRunInput,
  RemindOfDebtInput,
  SentDaysOfInput,
  SentGraceInstants,
} from '../domain/contracts/application/apply-grace-job';
import type { GraceNotice } from '../domain/contracts/application/bill-money-notices';
import type { LogError } from '../domain/contracts/application/charge-failure-line';
import { isBillNoticeTime } from '../domain/services/calendar/bill-notice-hours';
import { parseBillingSwitch } from '../domain/services/grace/billing-switch';
import {
  arrivedLastNoticeOf,
  graceDatesOf,
} from '../domain/services/grace/grace-dates';
import { dueGraceStageOf } from '../domain/services/grace/grace-notice';
import type { SentGraceDays } from '../domain/services/grace/grace-notice.types';
import {
  MAX_GRACE_PERIOD_DAYS,
  MIN_GRACE_PERIOD_DAYS,
  parseGracePeriod,
} from '../domain/services/grace/grace-period';
import {
  graceTimelineStartOf,
  isOverdue,
  unpaidBillFactsOf,
} from '../domain/services/grace/overdue';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** How many Churches the job reads at a time; a run reads every batch. */
export const APPLY_GRACE_BATCH_SIZE = 20;

const NOTHING_TODAY: BillOutcome = { overdue: false, noticedToday: false };
const NOTHING_SENT: SentGraceInstants = {
  firstNoticeSentAt: null,
  reminderSentAt: null,
  lastNoticeSentAt: null,
};

/** The Church's day each notice of a timeline went out. */
function sentDaysOf({
  sent: { firstNoticeSentAt, reminderSentAt, lastNoticeSentAt },
  timeZone,
}: SentDaysOfInput): SentGraceDays {
  const dayOf = (instant: Instant | null) =>
    instant && today({ instant, timeZone });
  return {
    firstNoticeOn: dayOf(firstNoticeSentAt),
    reminderOn: dayOf(reminderSentAt),
    lastNoticeOn: dayOf(lastNoticeSentAt),
  };
}

/**
 * The Grace Period timeline (spec #1552, section 6): tells the Owner and
 * Finance, and the billing email, of an overdue Bill on its notice days, and
 * a Church with nothing to lock of its debt on the 1st. Each Church runs in
 * one transaction under its lock, so two runs never send one notice twice,
 * and each notice commits with its timeline record. Once the Lock date its
 * arrived last notice names has come, it asks Core to lock the Church, once
 * per timeline, recorded in the same transaction. A notice waits for 08:00 in
 * the Church's time zone on its day (#2007); no date moves and the Lock doesn't
 * wait. A Church that fails keeps its notices for the next run, and the run
 * then fails with the first error.
 * While billing is off nothing is late (#1912): the job does nothing.
 */
export class ApplyGraceJob implements TimedJob {
  readonly name = 'billing.apply-grace';
  readonly intervalMs: number;
  private readonly graceRepository: ApplyGraceJobDependencies['graceRepository'];
  private readonly platformSettingsRepository: ApplyGraceJobDependencies['platformSettingsRepository'];
  private readonly churchAccessRepository: ApplyGraceJobDependencies['churchAccessRepository'];
  private readonly moduleLockCommands: ApplyGraceJobDependencies['moduleLockCommands'];
  private readonly moneyNotices: ApplyGraceJobDependencies['moneyNotices'];
  private readonly unitOfWork: UnitOfWork;
  private readonly logError: LogError;

  constructor({
    graceRepository,
    platformSettingsRepository,
    churchAccessRepository,
    moduleLockCommands,
    moneyNotices,
    unitOfWork,
    policy,
    logError,
  }: ApplyGraceJobDependencies) {
    this.graceRepository = graceRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.moduleLockCommands = moduleLockCommands;
    this.moneyNotices = moneyNotices;
    this.unitOfWork = unitOfWork;
    this.intervalMs = policy.applyGraceIntervalMs;
    this.logError = logError;
  }

  async run(): Promise<void> {
    const at = now();
    // Read, not wired: a server still running from before the switch obeys it.
    const { isOff, backOnAt } = parseBillingSwitch({
      stored: await this.platformSettingsRepository.findBillingSwitch({}),
    });
    if (isOff) return;
    const failures: unknown[] = [];
    const graceDays = await this.readGraceDays();
    let after: ChurchId | undefined;
    do {
      const batch = await this.graceRepository.listChurchesWithUnpaidDue({
        at,
        limit: APPLY_GRACE_BATCH_SIZE,
        after,
      });
      for (const churchId of batch) {
        try {
          await this.applyToChurch({ churchId, at, graceDays, backOnAt });
        } catch (error) {
          failures.push(error);
        }
      }
      after = batch.at(-1);
    } while (after);
    if (failures.length > 0) throw failures[0];
  }

  /** Read once per run: a change applies to every open timeline at once. */
  private async readGraceDays(): Promise<number> {
    const stored =
      await this.platformSettingsRepository.findBillingGracePeriodDays({});
    const { graceDays, isInvalid } = parseGracePeriod({ stored });
    if (isInvalid) {
      // Never the value: it is free-form operator input.
      this.logError(
        `[Billing] billing_grace_period_days is not a whole number of days from ${MIN_GRACE_PERIOD_DAYS} to ${MAX_GRACE_PERIOD_DAYS}; using ${graceDays}`,
      );
    }
    return graceDays;
  }

  private async applyToChurch({
    churchId,
    at,
    graceDays,
    backOnAt,
  }: ApplyToChurchInput): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      // Read under the lock: a second run sees what the first one recorded.
      const { timeZone, hasPaidModuleOn, bills } =
        await this.graceRepository.listUnpaidDue({ churchId, at, tx });
      if (timeZone === null) return;
      const run: ChurchRunInput = {
        churchId,
        at,
        timeZone,
        today: today({ instant: at, timeZone }),
        isNoticeTime: isBillNoticeTime({ instant: at, timeZone }),
        nothingToLock: !hasPaidModuleOn,
        graceDays,
        backOnAt,
        tx,
      };
      const overdue: RemindOfDebtInput['overdue'] = [];
      let noticedToday = false;
      for (const bill of bills) {
        const outcome = await this.applyToBill({ ...run, bill });
        if (outcome.overdue) overdue.push(bill);
        noticedToday ||= outcome.noticedToday;
      }
      if (!noticedToday) await this.remindOfDebt({ ...run, overdue });
    });
  }

  /** The one notice due about the Bill today, if any, with its timeline record. */
  private async applyToBill({
    churchId,
    bill,
    timeZone,
    today: churchToday,
    isNoticeTime,
    nothingToLock,
    graceDays,
    backOnAt,
    at,
    tx,
  }: ApplyToBillInput): Promise<BillOutcome> {
    const facts = unpaidBillFactsOf({ bill, timeZone, backOnAt });
    const start = graceTimelineStartOf({ bill: facts });
    if (!start || !isOverdue({ bill: facts, today: churchToday })) {
      return NOTHING_TODAY;
    }
    // A row written for an earlier start, before a reopen, sent nothing on this one.
    const current =
      bill.timeline?.startsOn === start.startsOn ? bill.timeline : null;
    const earlier = current ? null : bill.timeline;
    if (
      earlier &&
      Object.values(sentDaysOf({ sent: earlier, timeZone })).includes(
        churchToday,
      )
    ) {
      // Reopened on the day of a notice: its own goes tomorrow (#1918).
      return { overdue: true, noticedToday: true };
    }
    const sent = sentDaysOf({ sent: current ?? NOTHING_SENT, timeZone });
    const dates = graceDatesOf({
      start,
      graceDays,
      today: churchToday,
      sent: arrivedLastNoticeOf({
        queuedOn: sent.lastNoticeOn,
        namedLockOn: current?.namedLockOn ?? null,
        arrivedLockOn: current?.arrivedLockOn ?? null,
      }),
    });
    const noticedToday = Object.values(sent).includes(churchToday);
    const stage = dueGraceStageOf({ dates, today: churchToday, sent });
    const { billId, hasPayer } = bill;
    const record = { billId, startsOn: start.startsOn, at, tx };
    if (!stage) {
      // O2: only a timeline whose last notice arrived, never on that day.
      const lockDue =
        current !== null &&
        current.arrivedLockOn !== null &&
        current.lockAskedAt === null &&
        !noticedToday &&
        !nothingToLock &&
        compareCalendarDays({ left: dates.lockOn, right: churchToday }) <= 0;
      if (lockDue) {
        await this.moduleLockCommands.requestLock({ churchId, at, tx });
        await this.graceRepository.recordLockAsked(record);
      }
      return { overdue: true, noticedToday };
    }
    if (!isNoticeTime) return { overdue: true, noticedToday };
    if (
      stage === 'first' &&
      !start.isReopened &&
      (await this.graceRepository.hasFailedAttemptNoticeSince({
        churchId,
        billId,
        since: start.startsOn,
        tx,
      }))
    ) {
      // #1495: the failed attempt's notice was the first notice; record it so.
      await this.graceRepository.recordGraceNotice({
        ...record,
        notice: { stage: 'first' },
      });
      return { overdue: true, noticedToday: true };
    }
    const notice: GraceNotice =
      stage === 'first' && start.isReopened
        ? { kind: 'reopened' }
        : {
            kind: 'overdue',
            stage,
            lockOn: stage === 'last' && !nothingToLock ? dates.lockOn : null,
          };
    // Decided again under the Bill's lock: one paid since the read is skipped.
    const told = await this.moneyNotices.tellGraceNotice({
      billId,
      notice,
      nothingToLock,
      hasPayer,
      tx,
    });
    if (!told) return { overdue: false, noticedToday };
    await this.graceRepository.recordGraceNotice({
      ...record,
      notice:
        stage === 'last' ? { stage, namedLockOn: dates.lockOn } : { stage },
    });
    return { overdue: true, noticedToday: true };
  }

  /**
   * The 1st's debt reminder, once per month, to a Church with nothing to lock
   * and an overdue Bill. A missed 1st skips the month. A Module whose
   * automatic turn-off waits is still on, so none goes while one waits, and
   * none goes on the day a turn-off applied; the next 1st sends it.
   */
  private async remindOfDebt({
    churchId,
    at,
    timeZone,
    today: churchToday,
    isNoticeTime,
    nothingToLock,
    overdue,
    tx,
  }: RemindOfDebtInput): Promise<void> {
    if (!isNoticeTime || !nothingToLock || overdue.length === 0) return;
    if (firstOfMonth({ day: churchToday }) !== churchToday) return;
    // Never on a day a Module was turned off, automatically or as asked: its bell says so.
    if (
      await this.graceRepository.hasTurnOffNoticeOn({
        churchId,
        day: churchToday,
        timeZone,
        tx,
      })
    ) {
      return;
    }
    const written = await this.graceRepository.recordDebtReminder({
      churchId,
      month: churchToday,
      at,
      tx,
    });
    if (!written) return;
    await this.moneyNotices.tellDebtStillOwed({
      churchId,
      month: churchToday,
      amountCentavos: overdue.reduce(
        (sum, { totalCentavos }) => sum + totalCentavos,
        0,
      ),
      // The payer is attached to every unpaid Bill at once, as the other notices read it.
      hasPayer: overdue.every((bill) => bill.hasPayer),
      tx,
    });
  }
}
