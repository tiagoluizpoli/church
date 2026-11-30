import { getIntegrationDatabaseUrl } from './integration-database-url';
import { declaredSharedServices } from './machine-scope';
import { provisionDatabases } from './provision-databases';

export async function setupTestDatabase(): Promise<void> {
  const databaseUrl = getIntegrationDatabaseUrl();
  const services = declaredSharedServices();
  await provisionDatabases({
    databaseUrls: [databaseUrl],
    machine: services?.machine,
  });
}

if (import.meta.main) {
  setupTestDatabase()
    .then(() => {
      console.log('Test database is ready.');
    })
    .catch((error) => {
      console.error('Failed to set up test database.');
      console.error(error);
      process.exitCode = 1;
    });
}
