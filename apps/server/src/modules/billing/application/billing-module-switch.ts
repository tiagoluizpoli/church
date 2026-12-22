import type { Instant } from '@lunalabs/time';
import type { BillingModuleSwitchDependencies } from '../domain/contracts/application/billing-module-switch';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '../domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import {
  chargeableFromOnTurnOn,
  trialDaysOf,
} from '../domain/services/trial/trial-days';
import type {
  FindListPricesInput,
  FindTrialsInput,
  IModuleSwitchBilling,
  ListPrices,
  MayTurnOnAnswer,
  ModuleSwitchBillingInput,
  ModuleTrialView,
} from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

/**
 * Billing's answers to the Module switch. A paid Module turns on only with a
 * price in effect for the Church's Member Range: it fails closed. Its first
 * turn-on starts its Trial.
 */
export class BillingModuleSwitch implements IModuleSwitchBilling {
  private readonly churchRepository: ChurchRepository;
  private readonly memberCountRepository: MemberCountRepository;
  private readonly moduleTrialRepository: ModuleTrialRepository;
  private readonly priceTableRepository: PriceTableRepository;
  private readonly trialDays: number;

  constructor({
    churchRepository,
    memberCountRepository,
    moduleTrialRepository,
    priceTableRepository,
    config,
  }: BillingModuleSwitchDependencies) {
    this.churchRepository = churchRepository;
    this.memberCountRepository = memberCountRepository;
    this.moduleTrialRepository = moduleTrialRepository;
    this.priceTableRepository = priceTableRepository;
    this.trialDays = config.billing.trialDays;
  }

  async findListPrices({
    churchId,
    modules,
    at,
    tx,
  }: FindListPricesInput): Promise<ListPrices> {
    const memberCount = await this.memberCountRepository.countLive({
      churchId,
      tx,
    });
    const { position, from, upTo } = memberRangeOf({ count: memberCount });
    const prices = [];
    for (const module of modules) {
      const priceReais = await this.priceTableRepository.findPriceInEffect({
        module,
        memberRange: position,
        at,
        tx,
      });
      prices.push({ module, priceReais });
    }
    return { memberCount, memberRange: { from, upTo }, modules: prices };
  }

  /** Asked under the Church lock, so the count and the price can't change before the turn-on. */
  async mayTurnOn({
    churchId,
    module,
    at,
    tx,
  }: ModuleSwitchBillingInput): Promise<MayTurnOnAnswer> {
    const {
      modules: [price],
    } = await this.findListPrices({ churchId, modules: [module], at, tx });
    if (price?.priceReais == null) {
      return { allowed: false, reason: 'MODULE_PRICE_MISSING' };
    }
    return { allowed: true };
  }

  findEarliestTurnOff({ at }: ModuleSwitchBillingInput): Promise<Instant> {
    return Promise.resolve(at);
  }

  async findTrials({
    churchId,
    modules,
    tx,
  }: FindTrialsInput): Promise<ModuleTrialView[]> {
    const trials = await this.moduleTrialRepository.list({ churchId, tx });
    return modules.map((module) => {
      const trial = trials.find((row) => row.module === module);
      if (!trial) return { module, trial: null, chargeableFrom: null };
      const { startedAt, lastDay, chargeableFrom } = trial;
      return { module, trial: { startedAt, lastDay }, chargeableFrom };
    });
  }

  /**
   * Under the Church lock: a Module turned on again keeps its Trial, free to
   * its last day, and costs money from the turn-on's day once it is used.
   */
  async onTurnedOn({
    churchId,
    module,
    at,
    tx,
  }: ModuleSwitchBillingInput): Promise<void> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const repository = this.moduleTrialRepository;
    const trials = await repository.list({ churchId, tx });
    const trial = trials.find((row) => row.module === module);
    if (!trial) {
      const { trialDays } = this;
      const days = trialDaysOf({ startedAt: at, timeZone, trialDays });
      await repository.startIfAbsent({
        churchId,
        module,
        startedAt: at,
        ...days,
        tx,
      });
      return;
    }
    const chargeableFrom = chargeableFromOnTurnOn({ trial, at, timeZone });
    if (chargeableFrom === trial.chargeableFrom) return;
    await repository.saveChargeableFrom({
      churchId,
      module,
      chargeableFrom,
      tx,
    });
  }
}
