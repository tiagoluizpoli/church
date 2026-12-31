import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IListPriceReader } from '@/modules/billing/domain/contracts/application/list-price-reader';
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
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface NotifyTrialEndingJobDependencies {
  /** Keeps the Church from being deleted halfway through a notice. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'keepChurch'>;
  moduleTrialRepository: ModuleTrialRepository;
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  billingAudienceRepository: BillingAudienceRepository;
  /** The Terms versions, for the effective-day notice to the Owner. */
  termsRepository: TermsRepository;
  /** Billing's own list prices, for this month's Member Range count. */
  listPriceReader: IListPriceReader;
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
