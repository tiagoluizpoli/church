import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type {
  FindListPricesInput,
  IModuleSwitchBilling,
} from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

/** A Church's member count, its Member Range and each Module's list price. */
export type IListPriceReader = Pick<IModuleSwitchBilling, 'findListPrices'>;

export interface ListPriceReaderDependencies {
  /** For the Church's time zone: a month is counted in its own days. */
  churchRepository: Pick<ChurchRepository, 'getById'>;
  memberCountRepository: Pick<
    MemberCountRepository,
    'findHighest' | 'countLive'
  >;
  priceTableRepository: Pick<PriceTableRepository, 'findPriceInEffect'>;
}

export type FindMemberRangeCountInput = Omit<FindListPricesInput, 'modules'>;
