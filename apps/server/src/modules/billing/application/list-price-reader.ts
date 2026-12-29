import type {
  FindMemberRangeCountInput,
  IListPriceReader,
  ListPriceReaderDependencies,
} from '../domain/contracts/application/list-price-reader';
import { priceOn } from '../domain/services/bill/next-bill';
import { memberCountMonthOf } from '../domain/services/pricing/member-count-month';
import {
  MEMBER_RANGES,
  memberRangeOf,
} from '../domain/services/pricing/member-range';
import type {
  FindListPricesInput,
  ListPrices,
} from '@/modules/core/domain/contracts/application/module-switch-billing';

/** What each Module costs now: at every Member Range, and at the Church's own. */
export class ListPriceReader implements IListPriceReader {
  private readonly churchRepository: ListPriceReaderDependencies['churchRepository'];
  private readonly memberCountRepository: ListPriceReaderDependencies['memberCountRepository'];
  private readonly priceTableRepository: ListPriceReaderDependencies['priceTableRepository'];

  constructor({
    churchRepository,
    memberCountRepository,
    priceTableRepository,
  }: ListPriceReaderDependencies) {
    this.churchRepository = churchRepository;
    this.memberCountRepository = memberCountRepository;
    this.priceTableRepository = priceTableRepository;
  }

  async findListPrices({
    churchId,
    modules,
    at,
    tx,
  }: FindListPricesInput): Promise<ListPrices> {
    const memberCount = await this.findMemberRangeCount({ churchId, at, tx });
    const { position, from, upTo } = memberRangeOf({ count: memberCount });
    const prices = await this.priceTableRepository.listPrices({ modules, tx });
    const listPrices = modules.map((module) => {
      const rangePrices = MEMBER_RANGES.map((range) => ({
        from: range.from,
        upTo: range.upTo,
        priceReais:
          priceOn({ prices, module, memberRange: range.position, at }) ?? null,
      }));
      const priceReais = rangePrices[position - 1]?.priceReais ?? null;
      return { module, priceReais, rangePrices };
    });
    return { memberCount, memberRange: { from, upTo }, modules: listPrices };
  }

  /**
   * This month's highest count in the Church's time zone, or a live count
   * before its first count: no month starts from last month's figure.
   */
  private async findMemberRangeCount({
    churchId,
    at,
    tx,
  }: FindMemberRangeCountInput): Promise<number> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const month = memberCountMonthOf({ at, timeZone });
    const repository = this.memberCountRepository;
    const highest = await repository.findHighest({ churchId, month, tx });
    return highest ?? (await repository.countLive({ churchId, tx }));
  }
}
