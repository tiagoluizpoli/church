import type { AppConfig } from '@church/app-config';
import type { CalendarDay, Instant } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { CourtesyRepository } from '@/modules/billing/domain/contracts/infrastructure/courtesy.repository';
import type {
  ChurchCountState,
  MemberCountRepository,
  SavedCount,
} from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface CountMembersJobDependencies {
  /** Keeps the Church from being deleted halfway through a notice. */
  churchAccessRepository: Pick<ChurchAccessRepository, 'keepChurch'>;
  memberCountRepository: MemberCountRepository;
  courtesyRepository: Pick<CourtesyRepository, 'findFacts'>;
  /** Which paid Modules are on: a Range notice goes only with one. */
  churchModuleRepository: Pick<ChurchModuleRepository, 'listOn'>;
  billingAudienceRepository: BillingAudienceRepository;
  priceTableRepository: PriceTableRepository;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
  policy: Pick<
    AppConfig['billing'],
    'memberCountIntervalMs' | 'rangeApproachingRatio'
  >;
}

export interface SendRangeNoticesInput {
  state: ChurchCountState;
  /** The month counted: its 1st, in the Church's time zone. */
  month: CalendarDay;
  saved: SavedCount;
  tx: TransactionContext;
}

export interface PriceModulesInput {
  modules: readonly string[];
  /** The Member Range's position, from 1. */
  memberRange: number;
  at: Instant;
  tx: TransactionContext;
}

/** A paid Module's monthly price in whole reais; null with none in effect. */
export interface ModulePriceAt {
  module: string;
  priceReais: number | null;
}
