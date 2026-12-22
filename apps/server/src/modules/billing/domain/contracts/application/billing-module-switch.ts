import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';

export interface BillingModuleSwitchDependencies {
  memberCountRepository: MemberCountRepository;
  priceTableRepository: PriceTableRepository;
}
