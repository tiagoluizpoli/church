import { connect } from 'node:net';
import { SERVICES_HOST_VARIABLE } from '../../packages/db/src/machine-scope';
import { DATABASE_PORT } from './database-targets';
import {
  checkoutCommonDir,
  checkoutSharedServices,
  sharedValuesPath,
} from './shared-values';
import { LOCAL_STORAGE_PORT } from './storage-targets';

/**
 * `worktree:bootstrap`'s first step in shared mode (ADR-0018): fails fast,
 * naming the host and how to switch to local, when the services host's
 * PostgreSQL or storage port does not answer. Nothing falls back on its own.
 * Integration and E2E runs reuse the same check (run-managed.ts,
 * e2e-local-lifecycle.ts) before they touch PostgreSQL. Dependency-free,
 * since it runs before dependencies are installed.
 */

const CONNECT_TIMEOUT_MS = 3000;

const SERVICE_PORTS = [
  { service: 'PostgreSQL', port: DATABASE_PORT },
  { service: 'storage', port: LOCAL_STORAGE_PORT },
];

interface PortInput {
  host: string;
  port: number;
}

/** Whether a TCP connection to the port opens within the timeout. */
function answers(input: PortInput): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: input.host, port: input.port });
    const settle = (reachable: boolean) => {
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(CONNECT_TIMEOUT_MS, () => settle(false));
    socket.once('connect', () => settle(true));
    socket.once('error', () => settle(false));
  });
}

export interface SharedServicesOutageInput {
  cwd: string;
  /** What the stopped command left undone, e.g. `Nothing was generated`. */
  consequence: string;
}

/** The outage message when this checkout is in shared mode and its services
 * host does not answer; undefined in local mode or when it answers. */
export async function sharedServicesOutage(
  input: SharedServicesOutageInput,
): Promise<string | undefined> {
  const { cwd, consequence } = input;
  const services = checkoutSharedServices({ cwd });
  if (!services) return undefined;

  const unreachable: string[] = [];
  for (const { service, port } of SERVICE_PORTS) {
    if (!(await answers({ host: services.host, port }))) {
      unreachable.push(`${service} (${port})`);
    }
  }
  if (unreachable.length === 0) return undefined;

  const commonDir = checkoutCommonDir({ cwd });
  const valuesPath = sharedValuesPath({ commonDir });
  return [
    `✖ The shared services host ${services.host} does not answer on ${unreachable.join(' and ')}.`,
    `${consequence} and nothing falls back to local services.`,
    `To work with local services instead, remove ${SERVICES_HOST_VARIABLE} from ${valuesPath}, then run \`bun run db:start\`, \`bun run env:local\` and \`bun run db:bootstrap\` in this worktree.`,
  ].join('\n');
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  const outage = await sharedServicesOutage({
    cwd,
    consequence: 'Nothing was generated',
  });
  if (outage) {
    console.error(outage);
    process.exit(1);
  }

  const services = checkoutSharedServices({ cwd });
  if (services) console.log(`✓ shared services answer on ${services.host}`);
}

if (import.meta.main) {
  await main();
}
