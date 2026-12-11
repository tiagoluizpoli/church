import type { Machine } from './hosts-config';
import { type Runner, type RunResult, SSH_FAILED, shellQuote } from './runner';

/**
 * The read-only probes of `hosts:check`. Each gets the machine and its
 * runner and returns pass, warn or fail, with the fix for anything that
 * isn't a pass. A probe never fetches, pulls, writes or starts anything:
 * git runs with `--no-optional-locks`, and `develop-modules` is compared with what
 * `git ls-remote` says origin holds.
 */

export type ProbeStatus = 'pass' | 'warn' | 'fail';

export interface ProbeResult {
  status: ProbeStatus;
  message: string;
  fix?: string;
  /** The later probes need what this one found missing. */
  stop?: boolean;
}

export interface ProbeContext {
  machine: Machine;
  runner: Runner;
  /** The `name` in this repository's root package.json. */
  packageName: string;
  /** The Bun version this repository pins (`packageManager` in package.json). */
  bunPin: string;
  /** The ports docker-compose.yml publishes on the host, and its project name. */
  compose: ComposeFacts;
}

export interface DevPort {
  port: number;
  /** The Compose service that publishes it. */
  service: string;
}

export interface ComposeFacts {
  project: string;
  ports: DevPort[];
}

export interface Probe {
  check: string;
  /** False when the check means nothing for this machine; it is left out. */
  applies?(context: ProbeContext): boolean;
  run(context: ProbeContext): Promise<ProbeResult>;
}

class TimedOut extends Error {}

/** The clone path as a shell word, keeping a leading `~/` to the user's home. */
function cloneWord({ machine }: ProbeContext): string {
  const path = machine.clonePath;
  return path.startsWith('~/')
    ? `"$HOME"/${shellQuote(path.slice(2))}`
    : shellQuote(path);
}

interface ScriptInput {
  context: ProbeContext;
  script: string;
}

async function runScript({ context, script }: ScriptInput): Promise<RunResult> {
  const result = await context.runner.run(script);
  if (result.timedOut) throw new TimedOut();
  return result;
}

interface GitInput {
  context: ProbeContext;
  args: string[];
}

/** git in the clone, without optional locks and without prompting. */
function gitInClone({ context, args }: GitInput): Promise<RunResult> {
  const words = args.map(shellQuote).join(' ');
  return runScript({
    context,
    script: `cd ${cloneWord(context)} && GIT_TERMINAL_PROMPT=0 git --no-optional-locks ${words}`,
  });
}

interface ErrorInput {
  result: RunResult;
}

function lastLine({ result }: ErrorInput): string {
  const lines = result.stderr.trim().split('\n');
  return lines[lines.length - 1]?.trim() || `exit status ${result.status}`;
}

const reachable: Probe = {
  check: 'reachable',
  async run(context) {
    if (!context.runner.remote) {
      return { status: 'pass', message: 'checked here, without ssh' };
    }
    const result = await runScript({ context, script: 'exit 0' });
    if (result.status === 0)
      return { status: 'pass', message: 'connected over ssh' };
    const fix =
      result.status === SSH_FAILED
        ? 'check the ssh target, its name resolution and the key it accepts'
        : 'make a non-interactive login shell (bash -lc) start cleanly there';
    return { status: 'fail', message: lastLine({ result }), fix, stop: true };
  },
};

const CLONE_STATE = `
cd "$1" 2>/dev/null || { echo missing; exit 0; }
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo not-git; exit 0; }
echo clone
cat package.json 2>/dev/null
`;

const clone: Probe = {
  check: 'clone',
  async run(context) {
    const path = context.machine.clonePath;
    const fix = `clone the repository at ${path}, or correct clonePath in the hosts file`;
    const script = `set -- ${cloneWord(context)}\n${CLONE_STATE}`;
    const result = await runScript({ context, script });
    const [state = '', ...rest] = result.stdout.split('\n');
    if (result.status !== 0) {
      return { status: 'fail', message: lastLine({ result }), fix, stop: true };
    }
    if (state === 'missing') {
      return {
        status: 'fail',
        message: `${path} does not exist`,
        fix,
        stop: true,
      };
    }
    if (state === 'not-git') {
      return {
        status: 'fail',
        message: `${path} is not a git clone`,
        fix,
        stop: true,
      };
    }
    let name: unknown;
    try {
      name = (JSON.parse(rest.join('\n')) as { name?: unknown }).name;
    } catch {
      name = undefined;
    }
    if (name !== context.packageName) {
      return {
        status: 'fail',
        message: `${path} is not a ${context.packageName} clone`,
        fix,
        stop: true,
      };
    }
    return {
      status: 'pass',
      message: `${path} is a ${context.packageName} clone`,
    };
  },
};

// The branch workers start from: develop-modules during the modules effort,
// changed back to develop at the landing (#1534).
const BRANCH = 'develop-modules';
const DEVELOP = `refs/heads/${BRANCH}`;
const PULL = `run git pull on ${BRANCH} in the clone`;

interface ShaInput {
  context: ProbeContext;
  ref: string;
}

async function revParse({
  context,
  ref,
}: ShaInput): Promise<string | undefined> {
  const result = await gitInClone({
    context,
    args: ['rev-parse', '-q', '--verify', ref],
  });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

interface AncestorInput {
  context: ProbeContext;
  ancestor: string;
  descendant: string;
}

async function isAncestor({
  context,
  ancestor,
  descendant,
}: AncestorInput): Promise<boolean> {
  const result = await gitInClone({
    context,
    args: ['merge-base', '--is-ancestor', ancestor, descendant],
  });
  return result.status === 0;
}

interface CountInput {
  context: ProbeContext;
  range: string;
}

async function countCommits({ context, range }: CountInput): Promise<string> {
  const result = await gitInClone({
    context,
    args: ['rev-list', '--count', range],
  });
  return result.stdout.trim();
}

interface PluralInput {
  count: string;
  noun: string;
}

function plural({ count, noun }: PluralInput): string {
  return `${count} ${noun}${count === '1' ? '' : 's'}`;
}

const develop: Probe = {
  check: BRANCH,
  async run(context) {
    const local = await revParse({ context, ref: DEVELOP });
    if (local === undefined) {
      return {
        status: 'fail',
        message: `the clone has no ${BRANCH} branch`,
        fix: `create it from origin: git switch ${BRANCH}`,
      };
    }
    const listed = await gitInClone({
      context,
      args: ['ls-remote', 'origin', DEVELOP],
    });
    const upstream = listed.stdout.split(/\s/)[0];
    if (listed.status !== 0 || !upstream) {
      return {
        status: 'warn',
        message: `could not read ${BRANCH} on origin: ${lastLine({ result: listed })}`,
        fix: `check the clone's access to origin (git ls-remote origin ${BRANCH})`,
      };
    }
    if (local === upstream)
      return { status: 'pass', message: `matches origin/${BRANCH}` };

    const known = await gitInClone({
      context,
      args: ['cat-file', '-e', `${upstream}^{commit}`],
    });
    if (known.status !== 0) {
      return {
        status: 'warn',
        message: `${BRANCH} is behind origin/${BRANCH}, which has commits not fetched yet`,
        fix: PULL,
      };
    }
    if (await isAncestor({ context, ancestor: local, descendant: upstream })) {
      const count = await countCommits({
        context,
        range: `${local}..${upstream}`,
      });
      return {
        status: 'warn',
        message: `${BRANCH} is ${plural({ count, noun: 'commit' })} behind origin/${BRANCH}`,
        fix: PULL,
      };
    }
    if (await isAncestor({ context, ancestor: upstream, descendant: local })) {
      const count = await countCommits({
        context,
        range: `${upstream}..${local}`,
      });
      return {
        status: 'warn',
        message: `${BRANCH} is ${plural({ count, noun: 'commit' })} ahead of origin/${BRANCH}`,
        fix: `push those commits, or reset ${BRANCH} to origin/${BRANCH}`,
      };
    }
    return {
      status: 'warn',
      message: `${BRANCH} has diverged from origin/${BRANCH}`,
      fix: `reconcile ${BRANCH} with origin/${BRANCH} before workers branch from it`,
    };
  },
};

const workingTree: Probe = {
  check: 'working tree',
  async run(context) {
    const result = await gitInClone({
      context,
      args: ['status', '--porcelain'],
    });
    if (result.status !== 0) {
      return {
        status: 'warn',
        message: `git status failed: ${lastLine({ result })}`,
        fix: 'run git status in the clone and repair it',
      };
    }
    const changes = result.stdout.split('\n').filter((line) => line !== '');
    if (changes.length === 0) return { status: 'pass', message: 'clean' };
    const count = String(changes.length);
    return {
      status: 'warn',
      message: `${plural({ count, noun: 'uncommitted change' })}`,
      fix: `commit or stash them in ${context.machine.clonePath}`,
    };
  },
};

/** Exit status of a shell command that isn't on PATH. */
const NOT_FOUND = 127;
const NOT_ON_PATH = "not on the login shell's PATH";

interface ToolInput {
  context: ProbeContext;
  command: string;
}

/** A tool in the clone, so mise's per-directory versions apply, with its output on one stream. */
function toolInClone({ context, command }: ToolInput): Promise<RunResult> {
  return runScript({
    context,
    script: `cd ${cloneWord(context)} && ${command} 2>&1`,
  });
}

function lastOutputLine({ result }: ErrorInput): string {
  const lines = result.stdout.trim().split('\n');
  return lines[lines.length - 1]?.trim() || `exit status ${result.status}`;
}

const bun: Probe = {
  check: 'bun',
  async run(context) {
    const fix = `run mise install in ${context.machine.clonePath}`;
    const result = await toolInClone({ context, command: 'bun --version' });
    if (result.status === NOT_FOUND) {
      return { status: 'fail', message: NOT_ON_PATH, fix };
    }
    const version = result.stdout.trim();
    if (result.status !== 0) {
      return { status: 'fail', message: lastOutputLine({ result }), fix };
    }
    if (version !== context.bunPin) {
      return {
        status: 'fail',
        message: `${version}, but the repository pins ${context.bunPin}`,
        fix,
      };
    }
    return {
      status: 'pass',
      message: `${version} matches the repository's pin`,
    };
  },
};

const mise: Probe = {
  check: 'mise',
  async run(context) {
    const result = await toolInClone({ context, command: 'mise --version' });
    if (result.status !== 0) {
      return {
        status: 'fail',
        message:
          result.status === NOT_FOUND
            ? NOT_ON_PATH
            : lastOutputLine({ result }),
        fix: "install mise and activate it in the login shell's profile (mise activate bash, or its shims on PATH)",
      };
    }
    const [version = ''] = lastOutputLine({ result }).split(/\s/);
    return { status: 'pass', message: `${version} is available` };
  },
};

const gh: Probe = {
  check: 'gh',
  async run(context) {
    const result = await toolInClone({ context, command: 'gh auth status' });
    if (result.status === NOT_FOUND) {
      return {
        status: 'fail',
        message: NOT_ON_PATH,
        fix: 'install the GitHub CLI there, then run gh auth login',
      };
    }
    if (result.status !== 0) {
      return {
        status: 'fail',
        message: lastOutputLine({ result }),
        fix: 'run gh auth login there',
      };
    }
    return { status: 'pass', message: 'logged in' };
  },
};

// develop-modules during the modules effort, changed back to develop at the landing (#1534).
const DEFAULT_BRANCH = BRANCH;

// `wt config state default-branch get` caches what it detects in the git
// config, so the probe reads that config entry itself.
const worktrunk: Probe = {
  check: 'worktrunk',
  async run(context) {
    const fix = `wt config state default-branch set ${DEFAULT_BRANCH}, in ${context.machine.clonePath}`;
    const result = await gitInClone({
      context,
      args: ['config', '--get', 'worktrunk.default-branch'],
    });
    const branch = result.stdout.trim();
    if (result.status !== 0 || branch === '') {
      return {
        status: 'fail',
        message: 'no default branch is set, so worktrunk would detect one',
        fix,
      };
    }
    if (branch !== DEFAULT_BRANCH) {
      return {
        status: 'fail',
        message: `default branch is ${branch}, not ${DEFAULT_BRANCH}`,
        fix,
      };
    }
    return { status: 'pass', message: `default branch is ${DEFAULT_BRANCH}` };
  },
};

/** A machine without Docker uses the shared services instead (ADR-0018). */
const NO_DOCKER =
  'without Docker, switch the machine to shared services (docs/agents/tooling.md, Shared services)';

// `docker info` reads the daemon's state; nothing is started.
async function dockerUsable(context: ProbeContext): Promise<ProbeResult> {
  const result = await toolInClone({
    context,
    command: "docker info --format '{{.ServerVersion}}'",
  });
  if (result.status === NOT_FOUND) {
    return {
      status: 'fail',
      message: "local mode, but docker is not on the login shell's PATH",
      fix: `install Docker there; ${NO_DOCKER}`,
    };
  }
  if (result.status !== 0) {
    return {
      status: 'fail',
      message: `local mode, but Docker is not usable: ${lastOutputLine({ result })}`,
      fix: `start Docker and let this user reach its socket; ${NO_DOCKER}`,
    };
  }
  const version = lastOutputLine({ result });
  return {
    status: 'pass',
    message: `local mode, and Docker ${version} is usable`,
  };
}

const SHARED_ANSWER = '✓ shared services answer on ';

// The clone's own shared-mode check: it reads church-shared.env and connects
// to the host's PostgreSQL and storage ports, nothing else.
async function sharedServicesAnswer(
  context: ProbeContext,
): Promise<ProbeResult> {
  const result = await toolInClone({
    context,
    command: 'bun tooling/worktree/shared-services-check.ts',
  });
  const answer = result.stdout
    .split('\n')
    .find((text) => text.startsWith(SHARED_ANSWER));
  if (result.status === 0 && answer !== undefined) {
    return {
      status: 'pass',
      message: `shared mode, and shared services answer on ${answer.slice(SHARED_ANSWER.length)}`,
    };
  }
  if (result.status === 0) {
    return {
      status: 'fail',
      message:
        'shared mode, but church-shared.env sets no CHURCH_SHARED_DATABASE_URL',
      fix: 'name the shared services there (docs/agents/tooling.md, Shared services)',
    };
  }
  const outage = result.stdout
    .split('\n')
    .find((text) => text.startsWith('✖ '));
  return {
    status: 'fail',
    message: `shared mode, but ${outage?.slice(2) ?? lastOutputLine({ result })}`,
    fix: 'wait for the shared services to answer, or correct church-shared.env',
  };
}

const services: Probe = {
  check: 'services',
  run(context) {
    if (context.machine.services === 'shared') {
      return sharedServicesAnswer(context);
    }
    return dockerUsable(context);
  },
};

interface PublishedInput {
  context: ProbeContext;
}

/** The host ports the repository's own Compose containers publish here. */
async function publishedByCompose({
  context,
}: PublishedInput): Promise<Set<number>> {
  const label = shellQuote(
    `label=com.docker.compose.project=${context.compose.project}`,
  );
  const result = await runScript({
    context,
    script: `docker ps --filter ${label} --format '{{.Ports}}' 2>/dev/null`,
  });
  const ports = new Set<number>();
  if (result.status !== 0) return ports;
  for (const [, port] of result.stdout.matchAll(/:(\d+)->/g)) {
    ports.add(Number(port));
  }
  return ports;
}

/** The TCP ports something listens on, from `ss -Hltn`'s local addresses. */
function listeningPorts({ result }: ErrorInput): Set<number> {
  const ports = new Set<number>();
  for (const line of result.stdout.split('\n')) {
    const local = line.trim().split(/\s+/)[3];
    const port = local?.slice(local.lastIndexOf(':') + 1);
    if (port !== undefined && /^\d+$/.test(port)) ports.add(Number(port));
  }
  return ports;
}

// Only local mode starts the repository's containers (db:start), so only
// there can another stack's listener keep them from binding a port.
const devPorts: Probe = {
  check: 'dev ports',
  applies: ({ machine }) => machine.services === 'local',
  async run(context) {
    const result = await runScript({ context, script: 'ss -Hltn 2>&1' });
    if (result.status !== 0) {
      return {
        status: 'warn',
        message:
          result.status === NOT_FOUND
            ? "ss is not on the login shell's PATH, so the dev ports were not checked"
            : `ss -Hltn failed: ${lastOutputLine({ result })}`,
        fix: 'install iproute2 there',
      };
    }
    const listening = listeningPorts({ result });
    const ours = await publishedByCompose({ context });
    const held = context.compose.ports.filter(
      ({ port }) => listening.has(port) && !ours.has(port),
    );
    if (held.length === 0) {
      return { status: 'pass', message: 'none is held by another stack' };
    }
    const named = held.map(({ port, service }) => `${port} (${service})`);
    const ports = held.map(({ port }) => port).join(', ');
    return {
      status: 'warn',
      message: `${named.join(', ')} held by another stack`,
      fix: `stop what holds ${ports} (ss -ltnp names it), or db:start's containers can't bind there`,
    };
  },
};

/** The owner's run rules: a worker may start below this load... */
const START_LIMIT_PERCENT = 70;
/** ...and no machine goes above this one. */
const CEILING_PERCENT = 80;
const LOAD_TOOLS = ['nproc', 'free', 'uptime'];

// One call reads cores, memory and the load averages; LC_ALL=C keeps the
// decimal point. A missing tool is named instead.
const LOAD_SCRIPT = `
for tool in ${LOAD_TOOLS.join(' ')}; do
  command -v "$tool" >/dev/null || { echo "missing $tool"; exit 0; }
done
nproc
LC_ALL=C free -b
LC_ALL=C uptime
`;

interface Load {
  cpuPercent: number;
  memoryPercent: number;
}

interface LoadOutputInput {
  output: string;
}

/** CPU: the 1-minute load average per core. Memory: total less available. */
function parseLoad({ output }: LoadOutputInput): Load | undefined {
  const [coresLine = ''] = output.split('\n');
  const cores = Number(coresLine.trim());
  const memory = output.match(/^Mem:\s+(\d+)(?:\s+\d+){4}\s+(\d+)/m);
  const average = output.match(/load averages?: (\d+\.\d+)/);
  if (!(cores > 0) || memory === null || average === null) return undefined;
  const [, total, available] = memory.map(Number);
  if (total === undefined || available === undefined || !(total > 0)) {
    return undefined;
  }
  return {
    cpuPercent: (Number(average[1]) / cores) * 100,
    memoryPercent: ((total - available) / total) * 100,
  };
}

const load: Probe = {
  check: 'load',
  async run(context) {
    const result = await runScript({ context, script: LOAD_SCRIPT });
    const output = result.stdout.trim();
    const { workerCap } = context.machine;
    if (output.startsWith('missing ')) {
      const tool = output.slice('missing '.length);
      return {
        status: 'fail',
        message: `${tool} is not on the login shell's PATH, so the load is unknown`,
        fix: 'install procps there',
      };
    }
    const measured = parseLoad({ output });
    if (result.status !== 0 || measured === undefined) {
      return {
        status: 'fail',
        message: `could not read the load: ${lastLine({ result })}`,
        fix: 'check that nproc, free -b and uptime answer there',
      };
    }
    const { cpuPercent, memoryPercent } = measured;
    const highest = Math.max(cpuPercent, memoryPercent);
    const cpu = Math.round(cpuPercent);
    const memory = Math.round(memoryPercent);
    const summary = `CPU ${cpu}%, memory ${memory}%, worker cap ${workerCap}`;
    if (highest >= CEILING_PERCENT) {
      return {
        status: 'fail',
        message: `${summary}: at or above the ${CEILING_PERCENT}% ceiling`,
        fix: `move or stop work there until the load drops below ${CEILING_PERCENT}%`,
      };
    }
    if (highest >= START_LIMIT_PERCENT) {
      return {
        status: 'warn',
        message: `${summary}: can't start a worker at or above ${START_LIMIT_PERCENT}%`,
        fix: `wait for the load to drop below ${START_LIMIT_PERCENT}% before placing a worker there`,
      };
    }
    return { status: 'pass', message: `${summary}: can start a worker` };
  },
};

export const PROBES: Probe[] = [
  reachable,
  clone,
  develop,
  workingTree,
  bun,
  mise,
  gh,
  worktrunk,
  services,
  devPorts,
  load,
];

export interface ProbeLine extends ProbeResult {
  check: string;
}

interface ProbeAllInput {
  context: ProbeContext;
  timeoutSeconds: number;
}

/** Runs the probes in order, stopping after one that marks itself `stop`. */
export async function runProbes({
  context,
  timeoutSeconds,
}: ProbeAllInput): Promise<ProbeLine[]> {
  const lines: ProbeLine[] = [];
  for (const probe of PROBES) {
    if (probe.applies?.(context) === false) continue;
    try {
      const result = await probe.run(context);
      lines.push({ check: probe.check, ...result });
      if (result.stop) break;
    } catch (error) {
      if (!(error instanceof TimedOut)) throw error;
      lines.push({
        check: probe.check,
        status: 'fail',
        message: `no answer within ${timeoutSeconds}s`,
        fix: 'check that the machine is up and not overloaded',
      });
      break;
    }
  }
  return lines;
}
