import { checkoutSharedServices } from './shared-values';

/**
 * Prints this checkout's shared services host (ADR-0018), or nothing in
 * local mode, for shell commands such as `db:start`. Values go through the
 * same parser and validation as `env:local`, so a host without a slug fails
 * here too, naming the missing value. Dependency-free.
 */

function main(): void {
  try {
    const services = checkoutSharedServices({ cwd: process.cwd() });
    if (services) console.log(services.host);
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
