import type { AppConfig } from '@church/app-config';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillIssuer } from '@/modules/billing/domain/contracts/application/bill-issuer';
import type { IBillingStanding } from '@/modules/billing/domain/contracts/application/billing-standing';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { MemberCountRepository } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { ModuleTrialRepository } from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  FindListPricesInput,
  ModuleSwitchBillingInput,
} from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';

export interface BillingModuleSwitchDependencies {
  /** Asks Billing's permissions for `maySeeBilling`. */
  authorityManager: IAuthorityManager<BillingPermissionQuestion>;
  churchRepository: ChurchRepository;
  memberCountRepository: MemberCountRepository;
  moduleTrialRepository: ModuleTrialRepository;
  /** The Church's Courtesy periods and Trials, read together. */
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  priceTableRepository: PriceTableRepository;
  termsRepository: TermsRepository;
  billingAudienceRepository: BillingAudienceRepository;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  /** Answers "before this Church's Modules change". */
  billIssuer: IBillIssuer;
  /** Answers "is any Bill overdue" for the turn-on refusal (#1552). */
  billingStanding: IBillingStanding;
  /** Whether another Module already locked, so a Lock sends its bells once. */
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  config: Pick<AppConfig, 'billing'>;
}

export type FindMemberRangeCountInput = Omit<FindListPricesInput, 'modules'>;

/** Who a Billing bell about the Church's Modules goes to. */
export interface SwitchAudience {
  billingContacts: UserId[];
  /** Every other Owner or Admin: told without amounts. */
  managers: UserId[];
  churchTimezone: string;
}

export type SwitchAudienceOfInput = Pick<
  ModuleSwitchBillingInput,
  'churchId' | 'tx'
>;
