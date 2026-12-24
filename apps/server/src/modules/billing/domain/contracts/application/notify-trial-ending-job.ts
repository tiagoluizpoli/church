import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type {
  AnnouncedChurch,
  BillingAudienceRepository,
} from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type {
  ModuleTrialRepository,
  TrialNoticeState,
} from '@/modules/billing/domain/contracts/infrastructure/module-trial.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type {
  AnnouncedTermsVersion,
  TermsRepository,
} from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface NotifyTrialEndingJobDependencies {
  moduleTrialRepository: ModuleTrialRepository;
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  billingAudienceRepository: BillingAudienceRepository;
  /** The Terms versions, for the effective-day notice to the Owner. */
  termsRepository: TermsRepository;
  /** Billing's own list prices, for this month's Member Range count. */
  listPrices: Pick<IModuleSwitchBilling, 'findListPrices'>;
  /** The price a Module becomes after its Trial, on its first Bill's issue date. */
  priceTableRepository: PriceTableRepository;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  policy: Pick<
    AppConfig['billing'],
    'trialNoticeDays' | 'trialNoticeIntervalMs'
  >;
}

export interface SendTrialNoticeInput {
  trial: TrialNoticeState;
  daysBefore: number;
}

export interface SendTermsNoticesInput {
  at: Instant;
  /** Each Church's failure, collected so one never blocks another's notice. */
  failures: unknown[];
}

export interface SendTermsNoticeInput {
  church: AnnouncedChurch;
  terms: AnnouncedTermsVersion;
  at: Instant;
}
