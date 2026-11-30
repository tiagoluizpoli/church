import { spawnSync } from 'node:child_process';
import { connect } from 'node:net';
import { SERVICES_HOST_VARIABLE } from '../../packages/db/src/machine-scope';
import { DATABASE_PORT } from './database-targets';
import {
  readSharedValues,
  sharedServices,
  sharedValuesPath,
} from './shared-values';
import { LOCAL_STORAGE_PORT } from './storage-targets';

/**
 * `worktree:bootstrap`'s first step in shared mode (ADR-0018): fails fast,
 * naming the host and how to switch to local, when the services host's
 * PostgreSQL or storage port does not answer. Nothing falls back on its own.
 * Dependency-free, since it runs before dependencies are installed.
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

function commonDir(): string {
  return spawnSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { encoding: 'utf8' },
  ).stdout.trim();
}

async function main(): Promise<void> {
  const dir = commonDir();
  const services = sharedServices({
    shared: readSharedValues({ commonDir: dir }),
  });
  if (!services) return;

  const unreachable: string[] = [];
  for (const { service, port } of SERVICE_PORTS) {
    if (!(await answers({ host: services.host, port }))) {
      unreachable.push(`${service} (${port})`);
    }
  }
  if (unreachable.length === 0) {
    console.log(`✓ shared services answer on ${services.host}`);
    return;
  }

  console.error(
    [
      `✖ The shared services host ${services.host} does not answer on ${unreachable.join(' and ')}.`,
      'Nothing was generated and nothing falls back to local services.',
      `To work with local services instead, remove ${SERVICES_HOST_VARIABLE} from ${sharedValuesPath({ commonDir: dir })}, then run \`bun run db:start\`, \`bun run env:local\` and \`bun run db:bootstrap\` in this worktree.`,
    ].join('\n'),
  );
  process.exit(1);
}

if (import.meta.main) {
  await main();
}
