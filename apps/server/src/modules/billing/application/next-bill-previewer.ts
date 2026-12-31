import {
  addCalendarDays,
  addCalendarMonths,
  calendarDayBounds,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  now,
  today,
} from '@lunalabs/time';
import type { IBillingStanding } from '../domain/contracts/application/billing-standing';
import type {
  INextBillPreviewer,
  NextBillPreviewerDependencies,
  PreviewNextBillInput,
  PreviewNextBillOutcome,
} from '../domain/contracts/application/next-bill-previewer';
import type { BillRepository } from '../domain/contracts/infrastructure/bill.repository';
import type { CourtesyRepository } from '../domain/contracts/infrastructure/courtesy.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import {
  BILL_MONTH_TAG,
  BillPriceMissingError,
} from '../domain/errors/bill-price-missing-error';
import {
  lockedFromOf,
  nextBillOf,
  noBillOf,
  noBillReasonOf,
} from '../domain/services/bill/next-bill';
import type { NextBillModule } from '../domain/services/bill/next-bill.types';
import {
  courtesyInForceAt,
  getsBill,
  trialUsedByCourtesy,
} from '../domain/services/courtesy/courtesy';
import { earliestTurnOffOf } from '../domain/services/trial/earliest-turn-off';
import {
  chargeableFromOnTurnOn,
  trialDaysOf,
} from '../domain/services/trial/trial-days';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';

/**
 * The next Bill for `previewNextBill`. Proposed changes are applied in memory
 * by the Module switch's own rules (spec #1550, sections 4 and 5), so the
 * answer is the one a read gives after confirming them. Writes nothing.
 */
export class NextBillPreviewer implements INextBillPreviewer {
  private readonly churchRepository: ChurchRepository;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly billRepository: Pick<BillRepository, 'findBilledMonth'>;
  private readonly moduleSwitchBilling: IModuleSwitchBilling;
  private readonly billingStanding: Pick<IBillingStanding, 'countOverdueBills'>;
  private readonly switchableModules: readonly string[];
  private readonly errorReporter: ErrorReporter;
  private readonly trialDays: number;

  constructor({
    churchRepository,
    churchModuleRepository,
    courtesyRepository,
    priceTableRepository,
    billRepository,
    moduleSwitchBilling,
    billingStanding,
    switchableModules,
    errorReporter,
    config,
  }: NextBillPreviewerDependencies) {
    this.churchRepository = churchRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.courtesyRepository = courtesyRepository;
    this.priceTableRepository = priceTableRepository;
    this.billRepository = billRepository;
    this.moduleSwitchBilling = moduleSwitchBilling;
    this.billingStanding = billingStanding;
    this.switchableModules = switchableModules;
    this.errorReporter = errorReporter;
    this.trialDays = config.billing.trialDays;
  }

  async preview({
    churchId,
    changes,
  }: PreviewNextBillInput): Promise<PreviewNextBillOutcome> {
    const modules = this.switchableModules;
    if (!changes.every(({ module }) => modules.includes(module))) {
      return { kind: 'not-switchable' };
    }
    const at = now();
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
    });
    const stored = await this.churchModuleRepository.list({ churchId });
    const { periods, trials } = await this.courtesyRepository.findFacts({
      churchId,
    });
    const listed = await this.moduleSwitchBilling.findListPrices({
      churchId,
      modules,
      at,
    });
    const { memberCount } = listed;
    const churchToday = today({ instant: at, timeZone });
    const thisMonth = firstOfMonth({ day: churchToday });
    const issuedOn = addCalendarMonths({ day: thisMonth, months: 1 });
    const states = modules.map((module): NextBillModule => {
      const state = stored.find((row) => row.module === module);
      const trial = trials.find((row) => row.module === module);
      const isOn = state?.isOn ?? false;
      const offAppliesNotBefore = state?.turningOff?.appliesNotBefore ?? null;
      const chargeableFrom = trial?.chargeableFrom ?? null;
      const lockedFrom = lockedFromOf({ state });
      const change = changes.find((row) => row.module === module);
      if (change?.isOn && !isOn) {
        const { trialDays } = this;
        const firstTrial = courtesyInForceAt({ periods, at, timeZone })
          ? trialUsedByCourtesy({ at, timeZone })
          : trialDaysOf({ startedAt: at, timeZone, trialDays });
        return {
          module,
          isOn: true,
          offAppliesNotBefore: null,
          lockedFrom: null,
          chargeableFrom: trial
            ? chargeableFromOnTurnOn({ trial, at, timeZone })
            : firstTrial.chargeableFrom,
        };
      }
      // A turn-off that already waits is neither asked for again nor cancelled.
      if (change?.isOn === false && isOn && !offAppliesNotBefore) {
        const earliest = trial
          ? earliestTurnOffOf({
              chargeableFrom: trial.chargeableFrom,
              at,
              timeZone,
            })
          : at;
        // Applied at once, or held by a running block during the Trial: either
        // way nothing more is charged.
        const waits = compareInstants({ left: earliest, right: at }) > 0;
        if (!waits)
          return {
            module,
            isOn: false,
            offAppliesNotBefore: null,
            chargeableFrom,
            lockedFrom: null,
          };
        return {
          module,
          isOn,
          offAppliesNotBefore: earliest,
          chargeableFrom,
          lockedFrom,
        };
      }
      // A locked Module shows no line and the note: the same calculation as the 1st's.
      return { module, isOn, offAppliesNotBefore, chargeableFrom, lockedFrom };
    });
    const listPrices = listed.modules.map(({ module, rangePrices }) => ({
      module,
      isOn: states.some((state) => state.module === module && state.isOn),
      rangePrices,
    }));
    // Under a Courtesy it is the Courtesy that makes them free, not the Trial.
    const runningTrials = courtesyInForceAt({ periods, at, timeZone })
      ? []
      : states.flatMap(({ module, isOn, chargeableFrom }) =>
          isOn &&
          chargeableFrom !== null &&
          compareCalendarDays({ left: churchToday, right: chargeableFrom }) < 0
            ? [
                {
                  module,
                  lastDay: addCalendarDays({ day: chargeableFrom, days: -1 }),
                },
              ]
            : [],
        );
    const turningOff = states.flatMap(
      ({ module, isOn, offAppliesNotBefore }) => {
        if (!isOn || !offAppliesNotBefore) return [];
        const waitsForDay =
          compareInstants({ left: offAppliesNotBefore, right: at }) > 0;
        const day = waitsForDay
          ? today({ instant: offAppliesNotBefore, timeZone })
          : null;
        return [{ module, day }];
      },
    );
    // The one question: a month a Courtesy leaves without a Bill needs no price.
    if (!getsBill({ periods, month: issuedOn, timeZone })) {
      const bill = noBillOf({ issuedOn, memberCount });
      return {
        kind: 'previewed',
        bill,
        runningTrials,
        turningOff,
        listPrices,
        noBillReason: 'courtesy',
      };
    }
    const prices = await this.priceTableRepository.listPrices({ modules });
    const billedThisMonth = await this.billRepository.findBilledMonth({
      churchId,
      month: thisMonth,
    });
    try {
      const bill = nextBillOf({
        at,
        timeZone,
        memberCount,
        modules: states,
        prices,
        billedThisMonth,
        thisMonthFree: !getsBill({ periods, month: thisMonth, timeZone }),
      });
      const { start: issuedAt } = calendarDayBounds({
        day: issuedOn,
        timeZone,
      });
      // Off by the 1st, even at the latest a running block may hold it.
      const goingOff = states.flatMap(
        ({ module, isOn, offAppliesNotBefore }) => {
          if (!isOn || !offAppliesNotBefore) return [];
          const state = stored.find((row) => row.module === module);
          const offBy = state?.turningOff?.latestAt ?? offAppliesNotBefore;
          return compareInstants({ left: offBy, right: issuedAt }) < 0
            ? [module]
            : [];
        },
      );
      const noBillReason = noBillReasonOf({ bill, modules: states, goingOff });
      return {
        kind: 'previewed',
        bill,
        runningTrials,
        turningOff,
        listPrices,
        noBillReason,
        ...(noBillReason === 'locked' && {
          overdueBills: await this.billingStanding.countOverdueBills({
            churchId,
            at,
          }),
        }),
      };
    } catch (error) {
      if (!(error instanceof BillPriceMissingError)) throw error;
      // The previewed Bill is next month's: the Platform Operator adds its price.
      this.errorReporter.report({
        error,
        churchId,
        tags: {
          [BILL_MONTH_TAG]: issuedOn,
        },
      });
      return { kind: 'price-missing' };
    }
  }
}
