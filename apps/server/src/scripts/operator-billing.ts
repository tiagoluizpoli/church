import { appConfig } from '@church/app-config';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import { BillingAnnouncements } from '@/modules/billing/application/billing-announcements';
import { BillingCourtesy } from '@/modules/billing/application/billing-courtesy';
import { BillingStatusReader } from '@/modules/billing/application/billing-status-reader';
import { ListPriceReader } from '@/modules/billing/application/list-price-reader';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import type { IBillingCourtesy } from '@/modules/billing/domain/contracts/application/billing-courtesy';
import type { IBillingStatusReader } from '@/modules/billing/domain/contracts/application/billing-status-reader';
import { DrizzleBillRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill.repository';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleBillingStatusRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-status.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';

export interface BuildOperatorBillingInput {
  db: AnyDrizzleDb;
  /** Stamps each queued Notification with its Church's logo and accent. */
  churchIdentity: ChurchIdentitySnapshotter;
}

/**
 * The operator script's Billing, wired as the composition root wires the
 * server's: its Notifications go through the same outbox, which the server's
 * drainer delivers.
 */
export function buildOperatorBilling({
  db,
  churchIdentity,
}: BuildOperatorBillingInput): IBillingAnnouncements {
  const notifications = new ChurchNotifications({
    outboxRepository: new DrizzleOutboxRepository({ db }),
    churchIdentity,
    schemas: billingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const priceTableRepository = new DrizzlePriceTableRepository({ db });
  return new BillingAnnouncements({
    priceTableRepository,
    termsRepository: new DrizzleTermsRepository({ db }),
    billingAudienceRepository: new DrizzleBillingAudienceRepository({ db }),
    listPriceReader: new ListPriceReader({
      churchRepository: new DrizzleChurchRepository({ db }),
      memberCountRepository: new DrizzleMemberCountRepository({ db }),
      priceTableRepository,
    }),
    notifications,
    operatorActions: new DrizzleOperatorActionRepository(),
    unitOfWork: new DrizzleUnitOfWork({ db }),
  });
}

export interface BuildOperatorCourtesyInput {
  db: AnyDrizzleDb;
}

/** The Courtesy commands: they queue nothing, so they need no Notifications. */
export function buildOperatorCourtesy({
  db,
}: BuildOperatorCourtesyInput): IBillingCourtesy {
  return new BillingCourtesy({
    churchRepository: new DrizzleChurchRepository({ db }),
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    courtesyRepository: new DrizzleCourtesyRepository({ db }),
    billRepository: new DrizzleBillRepository({ db }),
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    operatorActions: new DrizzleOperatorActionRepository(),
    unitOfWork: new DrizzleUnitOfWork({ db }),
  });
}

export interface BuildOperatorBillingStatusInput {
  db: AnyDrizzleDb;
}

/** `billing-status`: it only reads. */
export function buildOperatorBillingStatus({
  db,
}: BuildOperatorBillingStatusInput): IBillingStatusReader {
  return new BillingStatusReader({
    billingStatusRepository: new DrizzleBillingStatusRepository({ db }),
    platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
      db,
    }),
    unitOfWork: new DrizzleUnitOfWork({ db }),
    switchableModules: SWITCHABLE_MODULES,
    policy: appConfig.billing,
  });
}
