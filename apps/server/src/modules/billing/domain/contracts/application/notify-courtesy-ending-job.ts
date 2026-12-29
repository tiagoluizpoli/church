import type { AppConfig } from '@church/app-config';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IListPriceReader } from '@/modules/billing/domain/contracts/application/list-price-reader';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { BillingProfileRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-profile.repository';
import type {
  CourtesyEndingDue,
  CourtesyRepository,
} from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface NotifyCourtesyEndingJobDependencies {
  /** Keeps the Church from being deleted halfway through a notice. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'keepChurch'>;
  courtesyRepository: Pick<
    CourtesyRepository,
    'listEndingsDue' | 'markNoticeSent'
  >;
  /** Which paid Modules are on: the notice prices each. */
  churchModuleRepository: Pick<ChurchModuleRepository, 'list'>;
  /** Billing's own list prices, for this month's Member Range count. */
  listPriceReader: IListPriceReader;
  priceTableRepository: Pick<PriceTableRepository, 'findPriceInEffect'>;
  billingProfileRepository: Pick<BillingProfileRepository, 'find'>;
  billingAudienceRepository: Pick<
    BillingAudienceRepository,
    'listBillingContacts'
  >;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  policy: Pick<AppConfig['billing'], 'courtesyNoticeIntervalMs'>;
}

export interface SendCourtesyNoticeInput {
  due: CourtesyEndingDue;
}
