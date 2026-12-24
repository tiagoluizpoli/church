import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createOpenApiApp } from './openapi-app';

async function exportOpenApi(): Promise<void> {
  const app = await createOpenApiApp();

  const yaml = app.swagger({ yaml: true });
  const outputPath = resolve(import.meta.dir, '../../auto-generated-api.yaml');

  await writeFile(outputPath, yaml, 'utf8');
  await app.close();
}

exportOpenApi().catch((error) => {
  console.error(error);
  process.exit(1);
});
