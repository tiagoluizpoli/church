import {
  addCalendarMonths,
  addMilliseconds,
  calendarDayBounds,
  compareInstants,
  firstOfMonth,
  fromDate,
  today,
} from '@lunalabs/time';
import type {
  BillIssuerDependencies,
  IBillIssuer,
  IssueMissingBillInput,
  IssueMissingBillOutcome,
  MemberCountOfInput,
  ModuleStatesInput,
} from '../domain/contracts/application/bill-issuer';
import type { BillRepository } from '../domain/contracts/infrastructure/bill.repository';
import type { BillingProfileRepository } from '../domain/contracts/infrastructure/billing-profile.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import {
  BILL_MONTH_TAG,
  BillPriceMissingError,
} from '../domain/errors/bill-price-missing-error';
import { issuedBillOf } from '../domain/services/bill/issued-bill';
import { lockedFromOf, nextBillOf } from '../domain/services/bill/next-bill';
import type {
  NextBill,
  NextBillModule,
} from '../domain/services/bill/next-bill.types';
import { getsBill } from '../domain/services/courtesy/courtesy';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

/** The month's Bill is computed as of its first instant minus this. */
const BEFORE_THE_FIRST_MS = 1;

const SETTLED: IssueMissingBillOutcome = { kind: 'settled' };

/**
 * Issues a Church's Bill for the month that has started (spec #1551, section
 * 4), once: as of that month's first instant minus one, from the Modules as
 * they still stand, at the price in effect at the month's first instant, with
 * the month before's highest count (a live count without one). A month with a
 * Billed-month row is never recalculated. Every change of the Church's
 * Modules asks this first, so whatever runs first issues the same Bill. A
 * Module locked then, or whose Lock waits, is answered back: the caller asks
 * Core to turn it off automatically (spec #1552, section 8). A month a
 * Courtesy leaves without a Bill gets its row with no Bill and needs no
 * price, and the month after counts it as covered (spec #1554, section 4).
 */
export class BillIssuer implements IBillIssuer {
  private readonly churchRepository: ChurchRepository;
  private readonly churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly memberCountRepository: MemberCountRepository;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly billingProfileRepository: BillingProfileRepository;
  private readonly billRepository: BillRepository;
  private readonly errorReporter: ErrorReporter;
  private readonly switchableModules: readonly string[];
  private readonly issuesBills: boolean;
  private readonly minimumChargeCents: number;

  constructor({
    churchRepository,
    churchModuleRepository,
    courtesyRepository,
    memberCountRepository,
    priceTableRepository,
    billingProfileRepository,
    billRepository,
    errorReporter,
    switchableModules,
    issuesBills,
    minimumChargeCents,
  }: BillIssuerDependencies) {
    this.churchRepository = churchRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.courtesyRepository = courtesyRepository;
    this.memberCountRepository = memberCountRepository;
    this.priceTableRepository = priceTableRepository;
    this.billingProfileRepository = billingProfileRepository;
    this.billRepository = billRepository;
    this.errorReporter = errorReporter;
    this.switchableModules = switchableModules;
    this.issuesBills = issuesBills;
    this.minimumChargeCents = minimumChargeCents;
  }

  async issueMissing({
    churchId,
    at,
    tx,
  }: IssueMissingBillInput): Promise<IssueMissingBillOutcome> {
    if (!this.issuesBills) return SETTLED;
    const church = await this.churchRepository.getById({ id: churchId, tx });
    const { timezone: timeZone } = church;
    const month = firstOfMonth({ day: today({ instant: at, timeZone }) });
    const { start: monthStart } = calendarDayBounds({ day: month, timeZone });
    // Only a month that started after the Church was created is billed.
    const createdAt = fromDate({ date: church.createdAt });
    if (compareInstants({ left: createdAt, right: monthStart }) >= 0) {
      return SETTLED;
    }
    const repository = this.billRepository;
    if (await repository.findBilledMonth({ churchId, month, tx })) {
      return SETTLED;
    }
    // Read under the caller's Church lock, as every Courtesy change is made.
    const { periods, trials } = await this.courtesyRepository.findFacts({
      churchId,
      tx,
    });
    const modules = await this.moduleStatesOf({ churchId, trials, tx });
    const asOf = addMilliseconds({
      instant: monthStart,
      milliseconds: -BEFORE_THE_FIRST_MS,
    });
    if (!getsBill({ periods, month, timeZone })) {
      // Locked Modules still go off on the 1st, as for any Church (spec #1552, section 8).
      const lockedModules = modules.flatMap(({ module, isOn, lockedFrom }) =>
        isOn &&
        lockedFrom !== null &&
        compareInstants({ left: lockedFrom, right: asOf }) <= 0
          ? [module]
          : [],
      );
      await repository.saveBilledMonth({
        churchId,
        month,
        bill: null,
        settledAt: at,
        tx,
      });
      return { kind: 'issued', lockedModules };
    }
    const lastMonth = addCalendarMonths({ day: month, months: -1 });
    const billedThisMonth = await repository.findBilledMonth({
      churchId,
      month: lastMonth,
      tx,
    });
    const memberCount = await this.memberCountOf({ churchId, lastMonth, tx });
    const prices = await this.priceTableRepository.listPrices({
      modules: this.switchableModules,
      tx,
    });
    let calculated: NextBill;
    try {
      calculated = nextBillOf({
        at: asOf,
        timeZone,
        memberCount,
        modules,
        prices,
        billedThisMonth,
        thisMonthFree: !getsBill({ periods, month: lastMonth, timeZone }),
      });
    } catch (error) {
      if (!(error instanceof BillPriceMissingError)) throw error;
      // The Platform Operator adds the price; nothing is issued until then.
      this.errorReporter.report({
        error,
        churchId,
        tags: { [BILL_MONTH_TAG]: month },
      });
      return { kind: 'price-missing', error };
    }
    // Locked at the month's first instant minus one: its Lock wins over the month.
    const lockedModules = calculated.notes.flatMap((note) =>
      'locked' in note ? [note.module] : [],
    );
    const saved = await this.billingProfileRepository.find({ churchId, tx });
    const bill = issuedBillOf({
      bill: calculated,
      issuedAt: at,
      timeZone,
      // A locked Module is on but billed no more: with nothing else, no Bill.
      hasPaidModuleOn: modules.some(
        ({ module, isOn }) => isOn && !lockedModules.includes(module),
      ),
      churchName: church.name,
      payer: saved?.profile ?? null,
      minimumChargeCents: this.minimumChargeCents,
    });
    // Written before the caller asks the automatic turn-off: that request's own
    // issue-first question then finds this row and issues nothing again.
    await repository.saveBilledMonth({
      churchId,
      month,
      bill,
      settledAt: at,
      tx,
    });
    return { kind: 'issued', lockedModules };
  }

  /** Each paid Module as stored: on, its waiting turn-off and its charging. */
  private async moduleStatesOf({
    churchId,
    trials,
    tx,
  }: ModuleStatesInput): Promise<NextBillModule[]> {
    const stored = await this.churchModuleRepository.list({ churchId, tx });
    return this.switchableModules.map((module) => {
      const state = stored.find((row) => row.module === module);
      const trial = trials.find((row) => row.module === module);
      return {
        module,
        isOn: state?.isOn ?? false,
        offAppliesNotBefore: state?.turningOff?.appliesNotBefore ?? null,
        chargeableFrom: trial?.chargeableFrom ?? null,
        lockedFrom: lockedFromOf({ state }),
      };
    });
  }

  /** The month before's highest count, or a live count without its row. */
  private async memberCountOf({
    churchId,
    lastMonth,
    tx,
  }: MemberCountOfInput): Promise<number> {
    const repository = this.memberCountRepository;
    const highest = await repository.findHighest({
      churchId,
      month: lastMonth,
      tx,
    });
    return highest ?? (await repository.countLive({ churchId, tx }));
  }
}
