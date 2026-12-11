import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { harnessPath, runPath } from '@/baseline';
import { parseProbe, probeScript } from '@/capacity';
import { dropRunDatabases } from '@/databases';
import { HOSTS, type HostConfig } from '@/hosts';
import { HostOffline, type QueueHost, runQueue, type Unit } from '@/queue';

/**
 * Real hosts for the queue: plain scripts over ssh in a login shell, no
 * agents (#1562). Every path is relative to the machine's home, so a unit's
 * results land at the same `~/.cache/church-comparison/runs/<run>/units/<id>`
 * everywhere and are copied back to the same path here.
 */

/** ssh's own exit status when it can't connect or the connection drops. */
const SSH_FAILED = 255;
const PROBE_TIMEOUT_MS = 30_000;

export function shellQuote(value: string) {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** The argv that runs `script` in the host's home: here, or over ssh in its login shell. */
export function hostCommand({
  host,
  script,
}: {
  host: HostConfig;
  script: string;
}) {
  const inHome = `cd "$HOME" && ${script}`;
  if (!host.ssh) return ['bash', '-c', inHome];
  const shell = host.shell === 'zsh' ? 'zsh -lic' : 'bash -lc';
  return [
    'ssh',
    '-o',
    'BatchMode=yes',
    '-o',
    'ConnectTimeout=10',
    '-o',
    'ServerAliveInterval=15',
    host.ssh,
    `${shell} ${shellQuote(inHome)}`,
  ];
}

interface ExecInput {
  host: HostConfig;
  script: string;
  timeoutMs?: number;
}

async function exec({ host, script, timeoutMs }: ExecInput): Promise<string> {
  const child = Bun.spawn(hostCommand({ host, script }), {
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: timeoutMs,
  });
  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (status === 0) return stdout;
  const tail =
    stderr.trim().split('\n').slice(-3).join(' | ') || `exit ${status}`;
  if (host.ssh && (status === SSH_FAILED || child.signalCode)) {
    throw new HostOffline(tail);
  }
  throw new Error(tail);
}

export interface RunPlan {
  run: string;
  /** Harness commit on prototype/modules-comparison every host checks out. */
  harnessRef: string;
  baselineRef: string;
  branchRef: string;
  anchor: string;
  /** The primary clone on each host, relative to its home, by host name. */
  clones: Record<string, string>;
}

/**
 * Held on a machine, relative to its home, while a run uses it: harness units
 * take priority over worker gates, so whoever starts a gate there checks it
 * first (`test -e ~/.local/state/church-comparison/harness.lock`; README).
 */
export const HARNESS_LOCK = '.local/state/church-comparison/harness.lock';

export function lockScript({ run }: { run: string }) {
  return `mkdir -p "$(dirname ${HARNESS_LOCK})" && echo "run=${run} since=$(date -Iseconds)" > ${HARNESS_LOCK}`;
}

/** Ends the run's prepare and units still running here, stops the sides it
 * served, then drops the run's lock (never another run's). */
export function releaseScript({ plan }: { plan: RunPlan }) {
  const out = runPath({ run: plan.run });
  const stop = (side: string) =>
    `[ -f "$HOME/${out}/${side}/side.json" ] && (cd ${harnessPath()} && bun comparison/src/prepare-side.ts --stop "$HOME/${out}/${side}/side.json") || true`;
  // A cancelled queue leaves them running (ssh never forwards the signal):
  // left alone, a late prepare would serve again after the stop.
  // Bracketed so the patterns never match this script's own command line.
  const own = [
    `[p]repare-side\\.ts .*--run ${plan.run}`,
    `[r]un-unit\\.ts .*/runs/${plan.run}/`,
  ];
  return [
    ...own.map((pattern) => `pkill -f -- '${pattern}' || true`),
    stop('branch'),
    stop('baseline'),
    `if grep -q '^run=${plan.run} ' ${HARNESS_LOCK} 2>/dev/null; then rm -f ${HARNESS_LOCK}; fi`,
  ].join('\n');
}

/**
 * Puts the harness at the run's commit and prepares both sides there.
 * The side preparation is #1561's `prepare-side.ts`; `--run` lets it name
 * its template and screens databases with `databaseName` (seam addition).
 */
export function prepareScript({
  host,
  plan,
}: {
  host: HostConfig;
  plan: RunPlan;
}) {
  const clone = plan.clones[host.name] ?? 'workspaces/01-personal/church';
  const harness = harnessPath();
  const out = runPath({ run: plan.run });
  const side = (name: string, ref: string) =>
    `bun comparison/src/prepare-side.ts --side ${name} --ref ${ref} --anchor ${plan.anchor} --run ${plan.run} --out "$HOME/${out}/${name}"`;
  return [
    'set -e',
    lockScript({ run: plan.run }),
    `git -C ${clone} fetch -q origin`,
    `[ -d ${harness} ] || git -C ${clone} worktree add -q --detach "$HOME/${harness}" ${plan.harnessRef}`,
    `cd ${harness} && git checkout -q --detach ${plan.harnessRef} && bun install --frozen-lockfile >/dev/null`,
    `mkdir -p "$HOME/${out}/units"`,
    side('baseline', plan.baselineRef),
    side('branch', plan.branchRef),
  ].join('\n');
}

export function unitScript({ plan, unit }: { plan: RunPlan; unit: Unit }) {
  const out = runPath({ run: plan.run });
  return `cd ${harnessPath()} && bun comparison/src/run-unit.ts ${unit.args.map(shellQuote).join(' ')} \
--baseline "$HOME/${out}/baseline/side.json" --branch "$HOME/${out}/branch/side.json" \
--out "$HOME/${out}/units/${unit.id}"`;
}

export function sshHost({
  host,
  plan,
}: {
  host: HostConfig;
  plan: RunPlan;
}): QueueHost {
  const localUnits = path.join(homedir(), runPath({ run: plan.run }), 'units');
  return {
    config: host,
    adapter: {
      probe: async () =>
        parseProbe({
          output: await exec({
            host,
            script: probeScript({ blockers: host.blockers }),
            timeoutMs: PROBE_TIMEOUT_MS,
          }),
        }),
      prepare: async () => {
        await exec({ host, script: prepareScript({ host, plan }) });
      },
      runUnit: async (unit) => {
        await exec({ host, script: unitScript({ plan, unit }) });
        if (!host.ssh) return;
        mkdirSync(localUnits, { recursive: true });
        const source = `${host.ssh}:${runPath({ run: plan.run })}/units/${unit.id}`;
        const copy = Bun.spawn([
          'scp',
          '-rq',
          '-o',
          'BatchMode=yes',
          source,
          `${localUnits}/`,
        ]);
        // Results that never arrive are lost with their host: run the unit elsewhere.
        if ((await copy.exited) !== 0)
          throw new HostOffline(`copy back of ${unit.id} failed`);
      },
    },
  };
}

export interface DistributeInput {
  plan: RunPlan;
  /**
   * The run's units, or a function that plans them once this PC's sides are
   * prepared (the journeys lane reads the branch's worktree to choose).
   */
  units: Unit[] | (() => Promise<Unit[]>);
  serverUrl: string;
  hosts?: HostConfig[];
  journeyLimit?: number;
  log?: (line: string) => void;
}

/**
 * The queue `run.ts` calls in place of its local unit loop. The first host
 * (this PC) is prepared before the queue starts, so its side templates are
 * seeded once before other hosts serve copies of them. The run's databases
 * are dropped afterwards, also when it fails or is interrupted.
 */
export async function distributeRun(input: DistributeInput) {
  const [local, ...remote] = (input.hosts ?? HOSTS).map((host) =>
    sshHost({ host, plan: input.plan }),
  );
  if (!local) throw new Error('no hosts');
  // Servers stop (and locks go) before their databases are dropped.
  const cleanup = async () => {
    await Promise.allSettled(
      (input.hosts ?? HOSTS).map((host) =>
        exec({ host, script: releaseScript({ plan: input.plan }) }),
      ),
    );
    await dropRunDatabases({ serverUrl: input.serverUrl, run: input.plan.run });
  };
  return withCleanup({
    cleanup,
    body: async () => {
      await local.adapter.prepare();
      local.adapter.prepare = async () => {};
      const units =
        typeof input.units === 'function' ? await input.units() : input.units;
      return runQueue({
        units,
        hosts: [local, ...remote],
        journeyLimit: input.journeyLimit,
        log: input.log,
      });
    },
  });
}

/**
 * Runs `body`, then `cleanup` once, also when `body` throws or the process is
 * interrupted: SIGINT, or SIGTERM from `pr-run.ts` cancelling a run, cleans up
 * and exits 130.
 */
export async function withCleanup<T>(input: {
  cleanup: () => Promise<void>;
  body: () => Promise<T>;
}): Promise<T> {
  const interrupted = async () => {
    await input.cleanup().catch(() => {});
    process.exit(130);
  };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  try {
    return await input.body();
  } finally {
    process.off('SIGINT', interrupted);
    process.off('SIGTERM', interrupted);
    await input.cleanup();
  }
}
