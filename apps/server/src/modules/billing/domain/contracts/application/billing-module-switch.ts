import type { AppConfig } from '@church/app-config';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillIssuer } from '@/modules/billing/domain/contracts/application/bill-issuer';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { FindListPricesInput } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';

export interface BillingModuleSwitchDependencies {
  /** Asks Billing's permissions for `maySeeBilling`. */
  authorityManager: IAuthorityManager<BillingPermissionQuestion>;
  churchRepository: ChurchRepository;
  memberCountRepository: MemberCountRepository;
  moduleTrialRepository: ModuleTrialRepository;
  priceTableRepository: PriceTableRepository;
  termsRepository: TermsRepository;
  billingAudienceRepository: BillingAudienceRepository;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  /** Answers "before this Church's Modules change". */
  billIssuer: IBillIssuer;
  /** Answers "is any Bill overdue" for the turn-on refusal (#1552). */
  billingStanding: IBillingStanding;
  config: Pick<AppConfig, 'billing'>;
}

export type FindMemberRangeCountInput = Omit<FindListPricesInput, 'modules'>;
