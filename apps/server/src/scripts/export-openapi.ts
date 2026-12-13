import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { appConfig, withAllParkedOn } from '@church/app-config';
import { createCompositionRoot } from '../main/di/composition-root';
import { registerControllers } from '../main/fastify/register-controllers';
import { createFastify } from '../main/fastify/setup';

async function exportOpenApi(): Promise<void> {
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

  const yaml = app.swagger({ yaml: true });
  // An explicit path leaves the committed document alone (validate:openapi-unchanged).
  const [, , requestedPath] = process.argv;
  const outputPath = requestedPath
    ? resolve(requestedPath)
    : resolve(import.meta.dir, '../../auto-generated-api.yaml');

  await writeFile(outputPath, yaml, 'utf8');
  await app.close();
}

exportOpenApi().catch((error) => {
  console.error(error);
  process.exit(1);
});
