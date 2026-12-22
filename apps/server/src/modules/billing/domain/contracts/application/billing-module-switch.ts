import type { AppConfig } from '@church/app-config';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { FindListPricesInput } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

export interface BillingModuleSwitchDependencies {
  churchRepository: ChurchRepository;
  memberCountRepository: MemberCountRepository;
  moduleTrialRepository: ModuleTrialRepository;
  priceTableRepository: PriceTableRepository;
  termsRepository: TermsRepository;
  billingAudienceRepository: BillingAudienceRepository;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  config: Pick<AppConfig, 'billing'>;
}

export type FindMemberRangeCountInput = Omit<FindListPricesInput, 'modules'>;
