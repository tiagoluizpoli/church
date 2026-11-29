import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  HOSTS_FILE,
  HostsConfigError,
  type Machine,
  readHosts,
} from './hosts-config';
import { type ComposeFacts, type ProbeLine, runProbes } from './probes';
import { createRunner } from './runner';

/**
 * `bun run hosts:check [name]` (#1289): checks this machine, without ssh,
 * and every machine in the ignored hosts file, over ssh in a login shell,
 * in parallel and with a deadline for each. It prints one line per check and
 * each machine's verdict, and exits 1 when any machine is not ready. Every
 * probe is read-only.
 */

const USAGE = 'usage: bun run hosts:check [name]';
const REPO_ROOT = resolve(import.meta.dir, '../..');
const TIMEOUT_VARIABLE = 'CHURCH_HOSTS_CHECK_TIMEOUT_SECONDS';
const DEFAULT_TIMEOUT_SECONDS = 60;
const EXAMPLE = 'tooling/hosts/church-hosts.example.json';

type Verdict = 'ready' | 'ready with warnings' | 'not ready';
const VERDICTS: Verdict[] = ['ready', 'ready with warnings', 'not ready'];

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

interface GitInput {
  args: string[];
}

function git({ args }: GitInput): string {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail({ message: `git ${args.join(' ')} failed: ${result.stderr.trim()}` });
  }
  return result.stdout;
}

/** The git common directory, and the primary checkout this machine is checked by. */
function localClone(): { commonDir: string; clonePath: string } {
  const commonDir = git({
    args: ['rev-parse', '--path-format=absolute', '--git-common-dir'],
  }).trim();
  const first =
    git({ args: ['worktree', 'list', '--porcelain'] }).split('\n')[0] ?? '';
  return { commonDir, clonePath: first.replace(/^worktree /, '') };
}

function timeoutSeconds(): number {
  const raw = process.env[TIMEOUT_VARIABLE];
  if (raw === undefined) return DEFAULT_TIMEOUT_SECONDS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    fail({
      message: `${TIMEOUT_VARIABLE} must be a positive number of seconds`,
    });
  }
  return value;
}

const COMPOSE_FILE = 'docker-compose.yml';
// `"8025:8025"`: a host port published on every interface.
const PUBLISHED_PORT = /^(\d+):\d+(\/tcp)?$/;

interface ComposeService {
  ports?: unknown[];
  profiles?: unknown[];
}

/**
 * The host ports docker-compose.yml publishes for the services db:start
 * starts: those without a profile.
 */
function composeFacts(): ComposeFacts {
  const text = readFileSync(resolve(REPO_ROOT, COMPOSE_FILE), 'utf8');
  const { name, services } = Bun.YAML.parse(text) as {
    name: string;
    services: Record<string, ComposeService>;
  };
  const ports = Object.entries(services).flatMap(
    ([service, { ports, profiles }]) => {
      if (profiles !== undefined) return [];
      return (ports ?? []).flatMap((entry) => {
        const match =
          typeof entry === 'string' ? entry.match(PUBLISHED_PORT) : null;
        return match ? [{ port: Number(match[1]), service }] : [];
      });
    },
  );
  return { project: name, ports };
}

interface VerdictInput {
  lines: ProbeLine[];
}

function verdictOf({ lines }: VerdictInput): Verdict {
  if (lines.some(({ status }) => status === 'fail')) return 'not ready';
  if (lines.some(({ status }) => status === 'warn'))
    return 'ready with warnings';
  return 'ready';
}

interface ReportInput {
  machine: Machine;
  lines: ProbeLine[];
  verdict: Verdict;
}

function report({ machine, lines, verdict }: ReportInput): string[] {
  const where = machine.kind === 'local' ? 'here' : machine.ssh;
  const output = [`${machine.name} (${where})`];
  for (const { status, check, message, fix } of lines) {
    const suffix = fix === undefined ? '' : `; fix: ${fix}`;
    output.push(`  ${status.padEnd(4)}  ${check}: ${message}${suffix}`);
  }
  output.push(`  verdict: ${verdict}`);
  return output;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length > 1 || args[0]?.startsWith('-')) fail({ message: USAGE });
  const [only] = args;

  const { commonDir, clonePath } = localClone();
  const { name: packageName, packageManager } = JSON.parse(
    readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8'),
  ) as { name: string; packageManager?: string };
  const bunPin = packageManager?.match(/^bun@(.+)$/)?.[1];
  if (bunPin === undefined) {
    fail({ message: 'package.json has no packageManager "bun@<version>" pin' });
  }
  let hosts: ReturnType<typeof readHosts>;
  try {
    hosts = readHosts({ commonDir, localClonePath: clonePath });
  } catch (error) {
    if (!(error instanceof HostsConfigError)) throw error;
    fail({
      message: `${resolve(commonDir, HOSTS_FILE)}: ${error.message}`,
    });
  }

  let machines = hosts.machines;
  if (only !== undefined) {
    machines = machines.filter(({ name }) => name === only);
    if (machines.length === 0) {
      const known = hosts.machines.map(({ name }) => name).join(', ');
      fail({ message: `no machine named "${only}"; known: ${known}` });
    }
  }
  if (!hosts.found) {
    console.log(
      `no hosts file at ${hosts.path}; checking this machine only (see ${EXAMPLE})`,
    );
  }

  const compose = composeFacts();
  const seconds = timeoutSeconds();
  const results = await Promise.all(
    machines.map(async (machine) => {
      const runner = createRunner({
        machine,
        deadline: performance.now() + seconds * 1000,
      });
      const lines = await runProbes({
        context: { machine, runner, packageName, bunPin, compose },
        timeoutSeconds: seconds,
      });
      return { machine, lines, verdict: verdictOf({ lines }) };
    }),
  );

  for (const result of results) console.log(report(result).join('\n'));
  console.log('');
  for (const verdict of VERDICTS) {
    const names = results
      .filter((result) => result.verdict === verdict)
      .map(({ machine }) => machine.name);
    if (names.length > 0) console.log(`${verdict}: ${names.join(', ')}`);
  }
  if (results.some(({ verdict }) => verdict === 'not ready'))
    process.exitCode = 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail({ message });
});
