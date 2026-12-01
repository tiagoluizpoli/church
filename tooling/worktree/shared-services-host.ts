import { sharedDatabaseAddress } from './database-targets';
import { checkoutSharedServices } from './shared-values';

/**
 * Prints this checkout's shared database server as `host:port` (ADR-0018),
 * or nothing in local mode, for shell commands such as `db:start`. Values go
 * through the same parser and validation as `env:local`, so a missing shared
 * value fails here too, naming it. Never prints credentials. Dependency-free.
 */

function main(): void {
  try {
    const services = checkoutSharedServices({ cwd: process.cwd() });
    if (services) {
      const { host, port } = sharedDatabaseAddress({ services });
      console.log(`${host}:${port}`);
    }
  } catch (error) {
    console.error(
      `✖ ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}

if (import.meta.main) {
  main();
}
