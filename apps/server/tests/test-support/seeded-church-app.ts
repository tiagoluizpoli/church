import { user } from '@church/db';
import { env } from '@church/env/server';
import { fromDate, today } from '@lunalabs/time';
import { eq, sql } from 'drizzle-orm';
import { createCompositionRoot } from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';
import { createDevelopmentReseedPhases } from '@/seeds/development/phases';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

/** People of the development seed, by what they may do in Igreja Semente. */
export const SEEDED_ADMIN = 'silvia.tavares@igreja-semente.test';
export const SEEDED_OWNER = 'helena.duarte@igreja-semente.test';
export const SEEDED_LEADER_OF_ONE = 'natalia.viana@igreja-semente.test';
export const SEEDED_VOLUNTEER = 'rafael.moura@igreja-semente.test';
export const SEEDED_PLAIN_MEMBER = 'vitoria.ribeiro@igreja-colheita.test';

export interface SeededChurch {
  churchId: ChurchId;
  otherChurchId: string;
}

/** The development seed in an emptied database. */
export async function seedDevelopmentChurch(): Promise<SeededChurch> {
  await truncateAll();
  // Fresh statistics after the clear, as the reseed's own test does.
  await testDb.execute(sql`analyze`);
  const phases = createDevelopmentReseedPhases({
    pool: testDb.$client,
    anchor: today({
      instant: fromDate({ date: new Date() }),
      timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
    }),
    objectStorage: new InMemoryObjectStorage(),
  });
  const seeded = await phases.load();
  await phases.upcoming({ seeded });
  return {
    churchId: ChurchId.from(seeded.church.id),
    otherChurchId: seeded.secondChurch.id,
  };
}

interface StartChurchAppInput {
  churchId: ChurchId;
}

/**
 * The whole app over the seeded Church. The caller is whoever the request
 * names: signing in is not under test.
 */
export async function startChurchApp({
  churchId,
}: StartChurchAppInput): Promise<FastifyTypedInstance> {
  const sessionGateway: SessionGateway = {
    lookup: async ({ headers }) => ({
      userId: UserId.from(headers.get('x-user') ?? ''),
      activeOrganizationId: churchId,
    }),
    setActiveChurch: async () => undefined,
  };
  const { controllers } = createCompositionRoot({
    objectStorage: new InMemoryObjectStorage(),
    sessionGateway,
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
  });
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  await app.register(
    (instance) => registerControllers({ app: instance, controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
  return app;
}

export async function seededUserId(email: string): Promise<string> {
  const [row] = await testDb
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  if (!row) throw new Error(`no ${email} in the seed`);
  return row.id;
}
