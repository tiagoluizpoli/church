import { connect } from 'node:net';
import {
  SHARED_DATABASE_URL_VARIABLE,
  type SharedServices,
} from '../../packages/db/src/machine-scope';
import { sharedDatabaseAddress } from './database-targets';
import {
  checkoutCommonDir,
  checkoutSharedServices,
  sharedValuesPath,
} from './shared-values';

/**
 * `worktree:bootstrap`'s first step in shared mode (ADR-0018): fails fast,
 * naming what failed and how to switch to local, when the configured
 * database server's host:port or the storage endpoint's (443/80 by scheme
 * unless given) does not answer. Nothing falls back on its own.
 * Integration and E2E runs reuse the same check (run-managed.ts,
 * e2e-local-lifecycle.ts) before they touch PostgreSQL. Dependency-free,
 * since it runs before dependencies are installed.
 */

const CONNECT_TIMEOUT_MS = 3000;

const DEFAULT_SCHEME_PORTS: Record<string, number> = {
  'https:': 443,
  'http:': 80,
};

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

interface Probe extends PortInput {
  service: string;
}

interface ServicesInput {
  services: SharedServices;
}

/** The database server and the storage endpoint, each at its own host:port. */
function probes(input: ServicesInput): Probe[] {
  const { services } = input;
  const database = sharedDatabaseAddress({ services });
  const storage = new URL(services.storage.endpoint);
  const storagePort =
    Number(storage.port) || (DEFAULT_SCHEME_PORTS[storage.protocol] ?? 0);

  return [
    { service: 'PostgreSQL', ...database },
    { service: 'storage', host: storage.hostname, port: storagePort },
  ];
}

export interface SharedServicesOutageInput {
  cwd: string;
  /** What the stopped command left undone, e.g. `Nothing was generated`. */
  consequence: string;
}

/** The outage message when this checkout is in shared mode and its database
 * server or storage does not answer; undefined in local mode or when both
 * answer. */
export async function sharedServicesOutage(
  input: SharedServicesOutageInput,
): Promise<string | undefined> {
  const { cwd, consequence } = input;
  const services = checkoutSharedServices({ cwd });
  if (!services) return undefined;

  const unreachable: string[] = [];
  for (const { service, host, port } of probes({ services })) {
    if (!(await answers({ host, port }))) {
      unreachable.push(`${service} at ${host}:${port}`);
    }
  }
  if (unreachable.length === 0) return undefined;

  const commonDir = checkoutCommonDir({ cwd });
  const valuesPath = sharedValuesPath({ commonDir });
  return [
    `✖ The shared services do not answer: ${unreachable.join(' and ')}.`,
    `${consequence} and nothing falls back to local services.`,
    `To work with local services instead, remove ${SHARED_DATABASE_URL_VARIABLE} from ${valuesPath}, then run \`bun run db:start\`, \`bun run env:local\` and \`bun run db:bootstrap\` in this worktree.`,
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
  if (services) {
    const answered = probes({ services }).map(
      ({ host, port }) => `${host}:${port}`,
    );
    console.log(`✓ shared services answer on ${answered.join(' and ')}`);
  }
}

if (import.meta.main) {
  await main();
}
