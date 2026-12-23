import { appConfig } from '@church/app-config';
import { BillingAnnouncements } from '@/modules/billing/application/billing-announcements';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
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
  });
  const priceTableRepository = new DrizzlePriceTableRepository({ db });
  const termsRepository = new DrizzleTermsRepository({ db });
  const billingAudienceRepository = new DrizzleBillingAudienceRepository({
    db,
  });
  return new BillingAnnouncements({
    priceTableRepository,
    termsRepository,
    billingAudienceRepository,
    listPrices: new BillingModuleSwitch({
      churchRepository: new DrizzleChurchRepository({ db }),
      memberCountRepository: new DrizzleMemberCountRepository({ db }),
      moduleTrialRepository: new DrizzleModuleTrialRepository({ db }),
      priceTableRepository,
      termsRepository,
      billingAudienceRepository,
      notifications,
      config: appConfig,
    }),
    notifications,
    operatorActions: new DrizzleOperatorActionRepository(),
    unitOfWork: new DrizzleUnitOfWork({ db }),
  });
}
