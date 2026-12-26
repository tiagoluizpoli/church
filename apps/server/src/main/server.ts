import { db } from '@church/db';
import { env } from '@church/env/server';
import type { IOutboxPoller } from '@lunalabs/notifications';
import { sql } from 'drizzle-orm';
import { createCompositionRoot } from './di/composition-root';
import { ElapsedCyclePoller } from './elapsed-cycle-poller';
import { registerErrorReportTunnel } from './fastify/error-report-tunnel';
import { registerPaymentWebhook } from './fastify/payment-webhook';
import { registerReadiness } from './fastify/readiness';
import { registerControllers } from './fastify/register-controllers';
import { createFastify } from './fastify/setup';
import { createOutboxPoller } from './outbox-poller';
import { createShutdown, logUnhandledRejection } from './shutdown';
import type { LogEntry } from './shutdown.types';
import { createTimedWorkPoller } from './timed-work-poller';
import type { IElapsedCyclePoller } from '@/modules/core/domain/contracts/application/elapsed-cycle-poller';
import { serializeError } from '@/modules/core/infrastructure/privacy/privacy';
import { initErrorReporting } from '@/modules/core/infrastructure/services/sentry-error-reporter';

async function start(): Promise<void> {
  const reportingDsn = initErrorReporting({
    dsn: env.SENTRY_DSN,
    enabled: env.ERROR_REPORTING_ENABLED,
    environment: env.CHURCH_ENVIRONMENT,
    revision: env.APP_REVISION,
  });
  const root = createCompositionRoot();

  const app = await createFastify({
    locale: root.locale,
    errorReporter: root.errorReporter,
    sessionGateway: root.sessionGateway,
  });

  await app.register(
    async (instance) => {
      await registerControllers({
        app: instance,
        controllers: root.controllers,
      });
    },
    { prefix: '/api/v1' },
  );

  registerErrorReportTunnel({
    app,
    dsn: reportingDsn,
    environment: env.CHURCH_ENVIRONMENT,
    settings: root.errorReportTunnel,
  });

  registerPaymentWebhook({ app, webhook: root.paymentWebhook });

  registerReadiness({
    app,
    revision: env.APP_REVISION,
    checkDatabase: () => db.execute(sql`select 1`),
  });

  // The app logger's err serializer scrubs the error (ADR-0014).
  const log = ({ message, error }: LogEntry) =>
    error === undefined
      ? app.log.info(message)
      : app.log.error({ err: error }, message);

  // Before any job, delivery or request reads whether billing is on (#1912).
  await root.billingSwitch.recordStart();

  const outboxPoller: IOutboxPoller = createOutboxPoller({
    app,
    drainer: root.outboxDrainer,
    intervalMs: env.OUTBOX_POLL_INTERVAL_MS,
    batchSize: env.OUTBOX_DRAIN_BATCH_SIZE,
  });
  outboxPoller.start();
  const elapsedCyclePoller: IElapsedCyclePoller = new ElapsedCyclePoller({
    resolver: root.elapsedCycleResolver,
    intervalMs: env.ELAPSED_CYCLE_POLL_INTERVAL_MS,
    logError: (message) => app.log.error(message),
  });
  elapsedCyclePoller.start();
  const timedWorkPoller = createTimedWorkPoller({
    app,
    timedWork: root.timedWork,
  });
  timedWorkPoller.start();

  const shutdown = createShutdown({
    closeApp: () => app.close(),
    stopPoller: async () => {
      await Promise.all([
        outboxPoller.stop(),
        elapsedCyclePoller.stop(),
        timedWorkPoller.stop(),
      ]);
    },
    closeDatabase: () => db.$client.end(),
    exit: (code) => process.exit(code),
    log,
  });
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => void shutdown(signal));
  }
  process.on('unhandledRejection', (reason) =>
    logUnhandledRejection({ reason, log }),
  );

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
}

start().catch((err) => {
  // No app logger yet: scrub like its err serializer does (ADR-0014).
  console.error('[server] startup failed:', serializeError(err));
  process.exit(1);
});
