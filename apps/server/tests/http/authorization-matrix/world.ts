import { appConfig } from '@church/app-config';
import { db } from '@church/db';
import { env } from '@church/env/server';
import { fromDate, today } from '@lunalabs/time';
import { sql } from 'drizzle-orm';
import type pg from 'pg';
import { type PersonaSessions, signInPersonas } from './personas';
import { createCompositionRoot } from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { buildServerConfig } from '@/main/di/server-config';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';
import { createDevelopmentReseedPhases } from '@/seeds/development/phases';
import type { DevelopmentRecipeResult } from '@/seeds/recipes/development';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

const relaxedLimit = {
  ...appConfig.redemptionRateLimit.perPerson,
  maxRequests: 1_000,
};

/**
 * Each redemption row calls one Invitation once per persona and run (on, off,
 * locked), past the per-Invitation limit within its window. The matrix tests
 * who may call, not throttling (redemption-public-decline covers 429).
 */
const MATRIX_REDEMPTION_LIMIT = {
  perPerson: relaxedLimit,
  perIp: relaxedLimit,
};

/** What every row group runs against: one seeded graph, one app. */
export interface MatrixWorld {
  app: FastifyTypedInstance;
  seeded: DevelopmentRecipeResult;
  personas: PersonaSessions;
  /** The pool behind the app's `db`, which each case pins and rolls back. */
  appPool: pg.Pool;
}

const WEB_SHELL_HTML = '<!doctype html><html><head></head><body></body></html>';

/**
 * Loads the graph `bun run db:reseed:dev` loads, anchored on today in the
 * development Church's Timezone as that command defaults to, then builds
 * the production composition root over it (object storage, email and the
 * web shell faked, as in every HTTP test) and signs every persona in.
 */
export async function buildMatrixWorld(): Promise<MatrixWorld> {
  await truncateAll();
  // Fresh statistics after the clear, as the reseed's own test does.
  await testDb.execute(sql`analyze`);
  const objectStorage = new InMemoryObjectStorage();
  const phases = createDevelopmentReseedPhases({
    pool: testDb.$client,
    anchor: today({
      instant: fromDate({ date: new Date() }),
      timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
    }),
    objectStorage,
  });
  const seeded = await phases.load();
  await phases.upcoming({ seeded });

  const root = createCompositionRoot({
    config: buildServerConfig({
      config: { ...appConfig, redemptionRateLimit: MATRIX_REDEMPTION_LIMIT },
      undoWindowSeconds: env.UNDO_WINDOW_SECONDS,
    }),
    objectStorage,
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    webShell: {
      publicOrigin: env.CORS_ORIGIN,
      readIndexHtml: async () => WEB_SHELL_HTML,
    },
  });
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  await app.register(
    (instance) =>
      registerControllers({ app: instance, controllers: root.controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();

  const personas = await signInPersonas({
    app,
    primaryChurchId: seeded.church.id,
    secondChurchId: seeded.secondChurch.id,
  });
  return { app, seeded, personas, appPool: db.$client };
}
