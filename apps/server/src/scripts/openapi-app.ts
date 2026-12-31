import { appConfig, withAllParkedOn } from '@church/app-config';
import { createCompositionRoot } from '../main/di/composition-root';
import { registerControllers } from '../main/fastify/register-controllers';
import { createFastify } from '../main/fastify/setup';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';

/**
 * The app whose `swagger()` is the OpenAPI document: what `export:openapi`
 * writes and the authorization matrix's coverage check reads.
 */
export async function createOpenApiApp(): Promise<FastifyTypedInstance> {
  // Parked routes stay in the spec so the generated web client keeps them.
  const root = createCompositionRoot({ config: withAllParkedOn(appConfig) });

  const app = await createFastify({
    locale: {
      localeCookieName: appConfig.localeCookieName,
      defaultLocale: appConfig.defaultLocale,
    },
    errorReporter: root.errorReporter,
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
  await app.ready();
  return app;
}
