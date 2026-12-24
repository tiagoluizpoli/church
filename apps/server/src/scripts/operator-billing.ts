import { appConfig } from '@church/app-config';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import { BillIssuer } from '@/modules/billing/application/bill-issuer';
import { BillingAnnouncements } from '@/modules/billing/application/billing-announcements';
import { BillingCourtesy } from '@/modules/billing/application/billing-courtesy';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { BillingStanding } from '@/modules/billing/application/billing-standing';
import { BillingStatusReader } from '@/modules/billing/application/billing-status-reader';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import type { IBillingAnnouncements } from '@/modules/billing/domain/contracts/application/billing-announcements';
import type { IBillingCourtesy } from '@/modules/billing/domain/contracts/application/billing-courtesy';
import type { IBillingStatusReader } from '@/modules/billing/domain/contracts/application/billing-status-reader';
import { DrizzleBillRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill.repository';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleBillingProfileRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-profile.repository';
import { DrizzleBillingStatusRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-status.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleGraceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-grace.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import type { ChurchIdentitySnapshotter } from '@/modules/core/domain/contracts/application/church-identity-snapshotter';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleSchedulingScopeResolver } from '@/modules/core/infrastructure/auth/drizzle-scheduling-scope-resolver';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleOperatorActionRepository } from '@/modules/core/infrastructure/repositories/drizzle-operator-action.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleRuntimeConfigurationRepository } from '@/modules/core/infrastructure/repositories/drizzle-runtime-configuration.repository';
import { SentryErrorReporter } from '@/modules/core/infrastructure/services/sentry-error-reporter';
import { SchedulingMinistryReview } from '@/modules/scheduling/infrastructure/repositories/ministry-needs-review.sql';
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
  const termsRepository = new DrizzleTermsRepository({ db });
  const billingAudienceRepository = new DrizzleBillingAudienceRepository({
    db,
  });
  const churchRepository = new DrizzleChurchRepository({ db });
  const memberCountRepository = new DrizzleMemberCountRepository({ db });
  const moduleTrialRepository = new DrizzleModuleTrialRepository({ db });
  const courtesyRepository = new DrizzleCourtesyRepository({ db });
  // Announcing prices changes no Church's Modules, so nothing here asks the
  // issue-first question: this script issues no Bill.
  const billIssuer = new BillIssuer({
    churchRepository,
    churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    courtesyRepository,
    memberCountRepository,
    priceTableRepository,
    billingProfileRepository: new DrizzleBillingProfileRepository({ db }),
    billRepository: new DrizzleBillRepository({ db }),
    errorReporter: new SentryErrorReporter(),
    switchableModules: SWITCHABLE_MODULES,
    issuesBills: false,
    // Never read: with issuesBills false this issuer issues no Bill.
    minimumChargeCents: 0,
  });
  return new BillingAnnouncements({
    priceTableRepository,
    termsRepository,
    billingAudienceRepository,
    listPrices: new BillingModuleSwitch({
      authorityManager: new DbAuthorityManager({
        actorRepository: new DrizzleAuthorityActorResolver({ db }),
        scopeRepository: new DrizzleSchedulingScopeResolver({ db }),
        ministryRepository: new DrizzleMinistryRepository({
          db,
          reviewAnswers: [new SchedulingMinistryReview({ db })],
        }),
        permissionCatalog,
      }),
      churchRepository,
      memberCountRepository,
      moduleTrialRepository,
      courtesyRepository,
      priceTableRepository,
      termsRepository,
      billingAudienceRepository,
      notifications,
      billIssuer,
      billingStanding: new BillingStanding({
        graceRepository: new DrizzleGraceRepository({ db }),
        platformSettingsRepository: new DrizzleRuntimeConfigurationRepository({
          db,
        }),
        churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      }),
      // Never read: this switch only lists prices.
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
      config: appConfig,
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
