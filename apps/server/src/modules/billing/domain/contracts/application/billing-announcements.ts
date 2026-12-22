import type { Instant } from '@lunalabs/time';
import type { BillingNotificationRequestSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type {
  AnnouncedChurch,
  BillingAudienceRepository,
} from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { PriceTableRepository } from '@/modules/billing/domain/contracts/infrastructure/price-table.repository';
import type { TermsRepository } from '@/modules/billing/domain/contracts/infrastructure/terms.repository';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IModuleSwitchBilling } from '@/modules/core/domain/contracts/application/module-switch-billing';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** A price the Platform Operator sets, already checked for its 30 days' notice. */
export interface AnnouncePriceInput {
  module: string;
  /** The Member Range's position, from 1. */
  memberRange: number;
  priceReais: number;
  effectiveFrom: Instant;
  announcedAt: Instant;
}

/** A Terms version the Platform Operator announces, already checked for its 30 days. */
export interface AnnounceTermsInput {
  version: string;
  effectiveFrom: Instant;
  announcedAt: Instant;
}

/** How many Churches were told, or that a version by that name exists already. */
export type AnnounceTermsOutcome =
  | { kind: 'announced'; churches: number }
  | { kind: 'version-taken' };

/** The Platform Operator's billing commands (spec #1550, section 7). */
export interface IBillingAnnouncements {
  /**
   * Adds the price to the Price Table and, in the same transaction, tells
   * every Church with the Module on in that Member Range: one Notification
   * each, to its Owner and Finance. Answers how many Churches were told.
   */
  announcePrice(input: AnnouncePriceInput): Promise<number>;
  /**
   * Adds the version and, in the same transaction, tells the Owner of every
   * Church: the Terms govern any later turn-on.
   */
  announceTerms(input: AnnounceTermsInput): Promise<AnnounceTermsOutcome>;
}

export interface BillingAnnouncementsDependencies {
  priceTableRepository: PriceTableRepository;
  termsRepository: TermsRepository;
  billingAudienceRepository: BillingAudienceRepository;
  /** Billing's own list prices: each Church's Member Range and what it pays now. */
  listPrices: Pick<IModuleSwitchBilling, 'findListPrices'>;
  notifications: IChurchNotifications<BillingNotificationRequestSchemas>;
  unitOfWork: UnitOfWork;
}

export interface TellPriceInput extends AnnouncePriceInput {
  church: AnnouncedChurch;
  tx: TransactionContext;
}
