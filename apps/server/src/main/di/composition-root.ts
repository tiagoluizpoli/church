import { appConfig } from '@church/app-config';
import { db } from '@church/db';
import { env } from '@church/env/server';
import { PruneSentOutboxJob } from '@lunalabs/notifications';
import { type TimedJob, TimedWorkRunner } from '@lunalabs/timed-work';
import {
  buildInvoiceProvider,
  buildPaymentProvider,
  selectBillingProvider,
} from './billing-provider';
import { buildAuth } from './build-auth';
import { buildBillingInvoices } from './build-billing-invoices';
import { buildBillingPayments } from './build-billing-payments';
import { buildControllers } from './build-controllers';
import { buildManagers } from './build-managers';
import { buildRepositories } from './build-repositories';
import { buildServices } from './build-services';
import type { CompositionRoot } from './composition-root.types';
import type { CompositionRootDependencies } from './dependencies.types';
import { buildRetentionDeletionShares } from './retention-deletion-shares';
import { buildServerConfig } from './server-config';
import { BillWaiver } from '@/modules/billing/application/bill-waiver';
import { BillingSwitchRecorder } from '@/modules/billing/application/billing-switch-recorder';
import { CountMembersJob } from '@/modules/billing/application/count-members-job';
import { InvoiceSettingsReader } from '@/modules/billing/application/invoice-settings-reader';
import { IssueBillsJob } from '@/modules/billing/application/issue-bills-job';
import { NotifyCourtesyEndingJob } from '@/modules/billing/application/notify-courtesy-ending-job';
import { NotifyTrialEndingJob } from '@/modules/billing/application/notify-trial-ending-job';
import { OpenLocksWhileOffJob } from '@/modules/billing/application/open-locks-while-off-job';
import { ApplyModuleTurnOffsJob } from '@/modules/core/application/apply-module-turn-offs-job';
import { ClearExpiredLogNamesJob } from '@/modules/core/application/clear-expired-log-names-job';
import { CompleteOwnershipTransfersJob } from '@/modules/core/application/complete-ownership-transfers-job';
import { RetainOffModuleDataJob } from '@/modules/core/application/retain-off-module-data-job';
import { DrizzleExpiredLogNameRepository } from '@/modules/core/infrastructure/repositories/drizzle-expired-log-name.repository';
import { DrizzleSchedulingExpiredLogNameRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-scheduling-expired-log-name.repository';

export type { CompositionRootDependencies } from './dependencies.types';

export function createCompositionRoot(
  overrides: Partial<CompositionRootDependencies> = {},
): CompositionRoot {
  const config =
    overrides.config ??
    buildServerConfig({
      config: appConfig,
      undoWindowSeconds: env.UNDO_WINDOW_SECONDS,
    });
  const database = overrides.db ?? db;
  // Checked before anything else is built: a wrong BILLING_PROVIDER stops startup.
  const billingProvider = selectBillingProvider({
    setting: env.BILLING_PROVIDER,
    environment: env.CHURCH_ENVIRONMENT,
    asaas: {
      apiKey: env.ASAAS_API_KEY,
      webhookToken: env.ASAAS_WEBHOOK_TOKEN,
    },
  });
  const paymentProvider =
    overrides.paymentProvider !== undefined
      ? overrides.paymentProvider
      : buildPaymentProvider({ choice: billingProvider, database });
  // No payments, no invoices: billing is switched off whole.
  const selectedInvoiceProvider = paymentProvider
    ? buildInvoiceProvider({ choice: billingProvider, database })
    : null;
  const invoiceProvider =
    overrides.invoiceProvider !== undefined
      ? overrides.invoiceProvider
      : selectedInvoiceProvider;

  const repositories = buildRepositories({ config, database, overrides });
  const services = buildServices({ overrides });
  const auth = buildAuth({ database, repositories, overrides });
  // No provider, no Bills: `off` issues nothing and settles no month.
  const issuesBills = paymentProvider !== null;
  const invoiceSettings = new InvoiceSettingsReader({
    provider: invoiceProvider?.provider ?? null,
    platformSettingsRepository: repositories.platformSettingsRepository,
  });
  const managers = buildManagers({
    config,
    overrides,
    repositories,
    services,
    auth,
    paymentProvider,
    invoiceProvider,
    invoiceSettings,
  });
  const billingPayments =
    paymentProvider &&
    buildBillingPayments({
      config,
      paymentProvider,
      invoiceProvider,
      invoiceSettings,
      repositories,
      services,
      notifications: managers.billingNotifications,
      billSettler: managers.billSettler,
      moduleLockCommands: managers.churchModuleManager,
      // Built before the app: the line goes to stderr, as the auth mailer's.
      logError: (message) => console.error(message),
    });
  const controllers = buildControllers({
    config,
    managers,
    services,
    auth,
    billingPayments,
  });

  // Every job Timed work runs: adding one is one entry here. These are Core's
  // a Supporting Module's and Billing's, so none skips a Church by which Modules it has on.
  const {
    outboxRepository,
    timedJobRepository,
    ownershipTransferRepository,
    churchModuleRepository,
    memberCountRepository,
    moduleTrialRepository,
    courtesyRepository,
    billingProfileRepository,
    billingAudienceRepository,
    priceTableRepository,
    termsRepository,
    billRepository,
    churchAccessRepository,
    platformSettingsRepository,
    cycleRepository,
    schedulingRetentionRepository,
    unitOfWork,
  } = repositories;
  const billingInvoices =
    invoiceProvider &&
    buildBillingInvoices({
      config,
      invoiceProvider,
      invoiceSettings,
      repositories,
      services,
      logError: (message) => console.error(message),
    });
  const openLocksWhileOff = issuesBills
    ? null
    : new OpenLocksWhileOffJob({
        churchModuleRepository,
        billSettler: managers.billSettler,
        unitOfWork,
        policy: config.moduleTurnOff,
      });
  const timedJobs: TimedJob[] = [
    new PruneSentOutboxJob({ outboxRepository, policy: config.outbox }),
    new CompleteOwnershipTransfersJob({
      ownershipTransferRepository,
      ownershipTransferManager: managers.ownershipTransferManager,
      policy: config.ownershipTransfer,
    }),
    new ApplyModuleTurnOffsJob({
      churchModuleRepository,
      churchModuleManager: managers.churchModuleManager,
      policy: config.moduleTurnOff,
    }),
    new RetainOffModuleDataJob({
      churchModuleRepository,
      churchAccessRepository,
      cycleRepository,
      platformSettingsRepository,
      billing: managers.moduleSwitchBilling,
      shares: buildRetentionDeletionShares({
        schedulingRetentionRepository,
        outboxRepository,
      }),
      unitOfWork,
      policy: config.moduleRetention,
      logInfo: (message) => console.info(message),
      logError: (message) => console.error(message),
    }),
    new CountMembersJob({
      churchAccessRepository,
      memberCountRepository,
      courtesyRepository,
      churchModuleRepository,
      billingAudienceRepository,
      priceTableRepository,
      notifications: managers.billingNotifications,
      unitOfWork,
      policy: config.billing,
    }),
    new NotifyTrialEndingJob({
      churchAccessRepository,
      moduleTrialRepository,
      courtesyRepository,
      billingAudienceRepository,
      termsRepository,
      listPriceReader: managers.listPriceReader,
      priceTableRepository,
      notifications: managers.billingNotifications,
      unitOfWork,
      policy: config.billing,
    }),
    // Its notice names the first Bill after the Courtesy: untrue while billing is off (#1912).
    ...(issuesBills
      ? [
          new NotifyCourtesyEndingJob({
            churchAccessRepository,
            courtesyRepository,
            churchModuleRepository,
            listPriceReader: managers.listPriceReader,
            priceTableRepository,
            billingProfileRepository,
            billingAudienceRepository,
            notifications: managers.billingNotifications,
            unitOfWork,
            policy: config.billing,
          }),
        ]
      : []),
    new IssueBillsJob({
      billRepository,
      churchAccessRepository,
      billIssuer: managers.billIssuer,
      moduleLockCommands: managers.churchModuleManager,
      unitOfWork,
      issuesBills,
      policy: config.billing,
    }),
    ...(billingPayments?.jobs ?? []),
    ...(billingInvoices?.jobs ?? []),
    ...(openLocksWhileOff ? [openLocksWhileOff] : []),
    new ClearExpiredLogNamesJob({
      logs: [
        new DrizzleExpiredLogNameRepository({ db: database }),
        new DrizzleSchedulingExpiredLogNameRepository({ db: database }),
      ],
      policy: config.logNames,
    }),
  ];
  const { pollIntervalMs, runLimitMs, backoffCapMinutes, reportAfterFailures } =
    config.timedWork;

  return {
    controllers,
    outboxDrainer: managers.outboxDrainer,
    elapsedCycleResolver: managers.elapsedCycleResolver,
    timedWork: {
      runner: new TimedWorkRunner({
        jobs: timedJobs,
        repository: timedJobRepository,
        runLimitMs,
        backoffCapMinutes,
        reportAfterFailures,
        errorReporter: services.errorReporter,
      }),
      pollIntervalMs,
    },
    errorReportTunnel: config.errorReportTunnel,
    errorReporter: services.errorReporter,
    paymentProvider,
    invoiceProvider,
    invoiceSettings,
    billingSwitch: new BillingSwitchRecorder({
      platformSettingsRepository,
      openLocks: openLocksWhileOff,
      errorReporter: services.errorReporter,
    }),
    paymentWebhook: billingPayments && {
      recorder: billingPayments.paymentHintRecorder,
      settings: config.billing.paymentWebhook,
    },
    churchDeletionBilling: managers.churchDeletionBilling,
    sessionGateway: services.sessionGateway,
    operatorAccountDeletion: managers.accountDeletionManager,
    ownerReassigner: managers.ownershipTransferManager,
    billWaiver: new BillWaiver({
      churchRepository: repositories.churchRepository,
      billRepository,
      chargeRepository: repositories.chargeRepository,
      churchAccessRepository,
      churchModuleRepository,
      paymentApplier: billingPayments?.paymentApplier ?? null,
      provider: paymentProvider?.provider ?? 'off',
      paymentProvider: paymentProvider ?? null,
      operatorActions: repositories.operatorActionRepository,
      billingAudienceRepository,
      notifications: managers.billingNotifications,
      billSettler: managers.billSettler,
      billingStanding: managers.billingStanding,
      unitOfWork,
      logError: (message) => console.error(message),
    }),
    locale: {
      localeCookieName: config.localeCookieName,
      defaultLocale: config.defaultLocale,
    },
  };
}
