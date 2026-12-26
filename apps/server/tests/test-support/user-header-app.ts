import { env } from '@church/env/server';
import { createCompositionRoot } from '@/main/di/composition-root';
import type { CompositionRoot } from '@/main/di/composition-root.types';
import type { CompositionRootDependencies } from '@/main/di/dependencies.types';
import { emailTemplates } from '@/main/di/email-templates';
import { registerPaymentWebhook } from '@/main/fastify/payment-webhook';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

const USER_HEADER = 'x-test-user';
const CHURCH_HEADER = 'x-test-church';

export interface UserHeaderCall {
  /** User id of the signed-in caller. */
  as: string;
  /** Their Active Church. */
  church: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Below `/api/v1`. */
  path: string;
  payload?: object;
}

/** The fields a test reads of a log line. */
export interface UserHeaderLogLine {
  level: number;
  msg?: string;
}

export interface UserHeaderApp {
  app: FastifyTypedInstance;
  root: CompositionRoot;
  /** What the app's outbox would have emailed. */
  emailSender: CaptureEmailSender;
  /** Every line the server's logger wrote, as JSON; a test may empty it. */
  logLines: UserHeaderLogLine[];
  call(
    input: UserHeaderCall,
  ): Promise<Awaited<ReturnType<FastifyTypedInstance['inject']>>>;
}

/**
 * The whole app as the composition root wires it, where each request names its
 * own signed-in User and Active Church: signing in is not under test.
 */
export async function startUserHeaderApp(
  overrides: Partial<CompositionRootDependencies> = {},
): Promise<UserHeaderApp> {
  const emailSender = new CaptureEmailSender({
    appName: 'Church',
    templates: emailTemplates,
  });
  const root = createCompositionRoot({
    objectStorage: new InMemoryObjectStorage(),
    sessionGateway: {
      lookup: async ({ headers }) => ({
        userId: UserId.from(headers.get(USER_HEADER) ?? ''),
        activeOrganizationId: ChurchId.from(headers.get(CHURCH_HEADER) ?? ''),
      }),
      setActiveChurch: async () => undefined,
    },
    emailSender,
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
    ...overrides,
  });
  const logLines: UserHeaderLogLine[] = [];
  const app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
    logStream: { write: (line: string) => logLines.push(JSON.parse(line)) },
  });
  await app.register(
    (instance) =>
      registerControllers({ app: instance, controllers: root.controllers }),
    { prefix: '/api/v1' },
  );
  registerPaymentWebhook({ app, webhook: root.paymentWebhook });
  await app.ready();
  return {
    app,
    root,
    emailSender,
    logLines,
    call: async ({ as, church, method, path, payload }) =>
      app.inject({
        method,
        url: `/api/v1${path}`,
        headers: {
          [USER_HEADER]: as,
          [CHURCH_HEADER]: church,
          // Redemption forwards a cookie and refuses a request without one.
          cookie: 'session=test',
        },
        ...(payload ? { payload } : {}),
      }),
  };
}
