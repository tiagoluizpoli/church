import type { AppConfig } from '@church/app-config';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { FindListPricesInput } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

export interface BillingModuleSwitchDependencies {
  churchRepository: ChurchRepository;
  memberCountRepository: MemberCountRepository;
  moduleTrialRepository: ModuleTrialRepository;
  priceTableRepository: PriceTableRepository;
  termsRepository: TermsRepository;
  config: Pick<AppConfig, 'billing'>;
}

export type FindMemberRangeCountInput = Omit<FindListPricesInput, 'modules'>;
