import type { Instant } from '@lunalabs/time';
import type { BillingModuleSwitchDependencies } from '../domain/contracts/application/billing-module-switch';
import type { MemberCountRepository } from '../domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '../domain/contracts/infrastructure/price-table.repository';
import { memberRangeOf } from '../domain/services/pricing/member-range';
import type {
  FindListPricesInput,
  IModuleSwitchBilling,
  ListPrices,
  MayTurnOnAnswer,
  ModuleSwitchBillingInput,
} from '@/modules/core/domain/contracts/application/module-switch-billing';

/**
 * Billing's answers to the Module switch. A paid Module turns on only with a
 * price in effect for the Church's Member Range: it fails closed.
 */
export class BillingModuleSwitch implements IModuleSwitchBilling {
  private readonly memberCountRepository: MemberCountRepository;
  private readonly priceTableRepository: PriceTableRepository;

  constructor({
    memberCountRepository,
    priceTableRepository,
  }: BillingModuleSwitchDependencies) {
    this.memberCountRepository = memberCountRepository;
    this.priceTableRepository = priceTableRepository;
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

  onTurnedOn(_input: ModuleSwitchBillingInput): Promise<void> {
    return Promise.resolve();
  }
}
