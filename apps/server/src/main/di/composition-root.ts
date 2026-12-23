import { appConfig } from '@church/app-config';
import { db } from '@church/db';
import { env } from '@church/env/server';
import { PruneSentOutboxJob } from '@lunalabs/notifications';
import { type TimedJob, TimedWorkRunner } from '@lunalabs/timed-work';
import { buildAuth } from './build-auth';
import { buildControllers } from './build-controllers';
import { buildManagers } from './build-managers';
import { buildRepositories } from './build-repositories';
import { buildServices } from './build-services';
import type { CompositionRoot } from './composition-root.types';
import type { CompositionRootDependencies } from './dependencies.types';
import { buildServerConfig } from './server-config';
import { CountMembersJob } from '@/modules/billing/application/count-members-job';
import { NotifyTrialEndingJob } from '@/modules/billing/application/notify-trial-ending-job';
import { ApplyModuleTurnOffsJob } from '@/modules/core/application/apply-module-turn-offs-job';
import { ClearExpiredLogNamesJob } from '@/modules/core/application/clear-expired-log-names-job';
import { CompleteOwnershipTransfersJob } from '@/modules/core/application/complete-ownership-transfers-job';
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

  const repositories = buildRepositories({ config, database, overrides });
  const services = buildServices({ overrides });
  const auth = buildAuth({ database, repositories, overrides });
  const managers = buildManagers({
    config,
    overrides,
    repositories,
    services,
    auth,
  });
  const controllers = buildControllers({
    config,
    managers,
    services,
    auth,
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
    billingAudienceRepository,
    priceTableRepository,
    termsRepository,
    unitOfWork,
  } = repositories;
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
    new CountMembersJob({
      memberCountRepository,
      churchModuleRepository,
      billingAudienceRepository,
      priceTableRepository,
      notifications: managers.billingNotifications,
      unitOfWork,
      policy: config.billing,
    }),
    new NotifyTrialEndingJob({
      moduleTrialRepository,
      billingAudienceRepository,
      termsRepository,
      listPrices: managers.moduleSwitchBilling,
      priceTableRepository,
      notifications: managers.billingNotifications,
      unitOfWork,
      policy: config.billing,
    }),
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
    sessionGateway: services.sessionGateway,
    operatorAccountDeletion: managers.accountDeletionManager,
    locale: {
      localeCookieName: config.localeCookieName,
      defaultLocale: config.defaultLocale,
    },
  };
}
