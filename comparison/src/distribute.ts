import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { HARNESSES, harnessPath, runPath } from '@/baseline';
import { parseProbe, probeScript } from '@/capacity';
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
  /** Absolute path of the checkout `run.ts` runs from: the machine the queue
   * runs on uses it as its harness, never a cache copy. */
  localHarness: string;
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

/** Touched on every use of a harness copy; pruning reads its age. */
const LAST_USED = '.last-used';

/** The harness a host runs from: the run's own checkout on the queue's
 * machine, elsewhere the copy at the run's harness commit. */
export function harnessDir({
  host,
  plan,
}: {
  host: HostConfig;
  plan: RunPlan;
}) {
  return host.ssh
    ? harnessPath({ ref: plan.harnessRef })
    : shellQuote(plan.localHarness);
}

/**
 * Removes harness copies other than `keep` that no process runs in and that
 * no run used for a day. `clone` forgets their worktrees afterwards.
 */
export function pruneHarnessesScript({
  keep,
  clone,
}: {
  keep: string;
  clone: string;
}) {
  return `for d in "$HOME"/${HARNESSES}/*/; do
  d=\${d%/}; [ "$d" = "$HOME/${harnessPath({ ref: keep })}" ] && continue
  stamp="$d/${LAST_USED}"; [ -e "$stamp" ] || stamp="$d"
  [ -n "$(find "$stamp" -maxdepth 0 -mmin +1440 2>/dev/null)" ] || continue
  busy=; for c in /proc/[0-9]*/cwd; do
    case "$(readlink "$c" 2>/dev/null)" in "$d"|"$d"/*) busy=1; break;; esac
  done
  [ -n "$busy" ] || rm -rf "$d"
done
git -C ${clone} worktree prune 2>/dev/null || true`;
}

/**
 * Prints its own pid, then lives exactly as long as whatever reads its output:
 * `run.ts` here, or over ssh its ssh client. Once that is gone, the next echo
 * fails (a closed pipe or channel) and the loop ends, so a killed run leaves
 * no live holder behind.
 */
export const HOLDER_SCRIPT = 'echo "holder=$$"; while echo; do sleep 5; done';

export interface Holder {
  pid: number;
  stop: () => void;
}

/** Starts the run's holder on a machine; its pid goes in the harness.lock there. */
export async function startHolder({
  host,
}: {
  host: HostConfig;
}): Promise<Holder> {
  const child = Bun.spawn(hostCommand({ host, script: HOLDER_SCRIPT }), {
    stdout: 'pipe',
    stderr: 'ignore',
  });
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let output = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new HostOffline(`no holder started on ${host.name}`);
    output += decoder.decode(value, { stream: true });
    const pid = /^holder=(\d+)$/m.exec(output)?.[1];
    if (pid) {
      // Keep reading, so its echoes never fill the pipe.
      void (async () => {
        while (!(await reader.read()).done) {}
      })().catch(() => {});
      return { pid: Number(pid), stop: () => child.kill() };
    }
  }
}

/**
 * Takes the machine's harness.lock (`run=<run> pid=<holder> since=<time>`)
 * unless it names another run whose holder is alive (`kill -0`): then
 * preparing fails and the queue drops the machine, so a run never takes over
 * (and sweeps) another's sides. `ln` creates the lock atomically, so of two
 * runs taking a free machine at once only one gets it; a lock whose holder is
 * gone (or of the same run) is replaced under a `.takeover` directory, and
 * only while it still reads as judged.
 */
export function lockScript({ run, holder }: { run: string; holder: number }) {
  return `lock="$HOME/${HARNESS_LOCK}"; mkdir -p "$(dirname "$lock")"
mine="$lock.$$"; echo "run=${run} pid=${holder} since=$(date -Iseconds)" > "$mine"
if ! ln "$mine" "$lock" 2>/dev/null; then
  seen=$(cat "$lock" 2>/dev/null || true)
  held=$(printf '%s' "$seen" | sed -n 's/^run=\\([^ ]*\\) .*/\\1/p')
  pid=$(printf '%s' "$seen" | sed -n 's/.* pid=\\([0-9][0-9]*\\).*/\\1/p')
  if [ "$held" != ${run} ] && [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    rm -f "$mine"; echo "busy: run $held uses this machine" >&2; exit 1
  fi
  find "$lock.takeover" -maxdepth 0 -mmin +1 -exec rmdir {} \\; 2>/dev/null || true
  if ! mkdir "$lock.takeover" 2>/dev/null; then
    rm -f "$mine"; echo "busy: another run is taking this machine" >&2; exit 1
  fi
  [ "$(cat "$lock" 2>/dev/null || true)" = "$seen" ] && rm -f "$lock"
  took=0; ln "$mine" "$lock" 2>/dev/null || took=1
  rmdir "$lock.takeover"
  if [ "$took" != 0 ]; then
    rm -f "$mine"; echo "busy: another run took this machine" >&2; exit 1
  fi
fi
rm -f "$mine"`;
}

/** Ends the run's prepare and units still running here, stops the sides it
 * served and its warm pool, drops its databases on this machine, then drops
 * the run's lock (never another run's). */
export function releaseScript({
  host,
  plan,
}: {
  host: HostConfig;
  plan: RunPlan;
}) {
  const out = runPath({ run: plan.run });
  const stop = (side: string) =>
    `[ -f "$HOME/${out}/${side}/side.json" ] && (cd ${harnessDir({ host, plan })} && bun comparison/src/prepare-side.ts --stop "$HOME/${out}/${side}/side.json") || true`;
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
    `[ -d "$HOME/${out}" ] && (cd ${harnessDir({ host, plan })} && bun comparison/src/pool.ts --release ${plan.run}) || true`,
    `if grep -q '^run=${plan.run} ' ${HARNESS_LOCK} 2>/dev/null; then rm -f ${HARNESS_LOCK}; fi`,
  ].join('\n');
}

/** Baseline and branch at one commit: the run proves the harness repeats
 * itself, so one side is prepared and plays both (#1564). */
export function proofRun({ plan }: { plan: RunPlan }) {
  return plan.baselineRef === plan.branchRef;
}

/**
 * Puts the harness at the run's commit and prepares both sides there (in a
 * proof run, the baseline alone, whose side.json also stands for the branch).
 * The side preparation is #1561's `prepare-side.ts`; `--run` lets it name
 * its template and screens databases with `databaseName` (seam addition).
 */
export function prepareScript({
  host,
  plan,
  holder,
}: {
  host: HostConfig;
  plan: RunPlan;
  /** The pid of the run's holder on this machine (`startHolder`). */
  holder: number;
}) {
  const clone = plan.clones[host.name] ?? 'workspaces/01-personal/church';
  const harness = harnessPath({ ref: plan.harnessRef });
  const out = runPath({ run: plan.run });
  const side = (name: string, ref: string) =>
    `bun comparison/src/prepare-side.ts --side ${name} --ref ${ref} --anchor ${plan.anchor} --run ${plan.run} --out "$HOME/${out}/${name}"`;
  // The queue's machine runs from its own checkout, already installed.
  const copy = [
    `[ -d ${harness} ] || git -C ${clone} worktree add -q --detach "$HOME/${harness}" ${plan.harnessRef}`,
    `touch ${harness}/${LAST_USED}`,
    pruneHarnessesScript({ keep: plan.harnessRef, clone }),
    `cd ${harness} && bun install --frozen-lockfile >/dev/null`,
  ];
  return [
    'set -e',
    lockScript({ run: plan.run, holder }),
    `git -C ${clone} fetch -q origin`,
    ...(host.ssh ? copy : [`cd ${harnessDir({ host, plan })}`]),
    `mkdir -p "$HOME/${out}/units"`,
    side('baseline', plan.baselineRef),
    proofRun({ plan })
      ? `mkdir -p "$HOME/${out}/branch" && cp "$HOME/${out}/baseline/side.json" "$HOME/${out}/branch/side.json"`
      : side('branch', plan.branchRef),
  ].join('\n');
}

export function unitScript({
  host,
  plan,
  unit,
}: {
  host: HostConfig;
  plan: RunPlan;
  unit: Unit;
}) {
  const out = runPath({ run: plan.run });
  const touch = host.ssh ? `touch ${LAST_USED} && ` : '';
  // A journey's warm pool holds as many slots as the machine runs units.
  const args =
    unit.kind === 'journey'
      ? [...unit.args, '--pool-size', String(host.slots)]
      : unit.args;
  return `cd ${harnessDir({ host, plan })} && ${touch}bun comparison/src/run-unit.ts ${args.map(shellQuote).join(' ')} \
--baseline "$HOME/${out}/baseline/side.json" --branch "$HOME/${out}/branch/side.json" \
--out "$HOME/${out}/units/${unit.id}"`;
}

export function sshHost({
  host,
  plan,
  holders = [],
}: {
  host: HostConfig;
  plan: RunPlan;
  /** Collects the holder each prepare starts; the run stops them at the end. */
  holders?: Holder[];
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
        const holder = await startHolder({ host });
        holders.push(holder);
        await exec({
          host,
          script: prepareScript({ host, plan, holder: holder.pid }),
        });
      },
      runUnit: async (unit) => {
        await exec({ host, script: unitScript({ host, plan, unit }) });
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
  hosts?: HostConfig[];
  journeyLimit?: number;
  log?: (line: string) => void;
}

/**
 * The queue `run.ts` calls in place of its local unit loop. The first host
 * (this PC) is prepared before the queue starts, so its side templates are
 * ready before the queue plans its units. Every host's sides, pool and
 * databases are released afterwards, also when it fails or is interrupted.
 */
export async function distributeRun(input: DistributeInput) {
  const holders: Holder[] = [];
  const [local, ...remote] = (input.hosts ?? HOSTS).map((host) =>
    sshHost({ host, plan: input.plan, holders }),
  );
  if (!local) throw new Error('no hosts');
  const cleanup = async () => {
    await Promise.allSettled(
      (input.hosts ?? HOSTS).map((host) =>
        exec({ host, script: releaseScript({ host, plan: input.plan }) }),
      ),
    );
    for (const holder of holders) holder.stop();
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
 * and exits 130. The handlers stay until cleanup ends, so a signal during the
 * final cleanup (or a repeated one) waits for it instead of cutting it short.
 */
export async function withCleanup<T>(input: {
  cleanup: () => Promise<void>;
  body: () => Promise<T>;
}): Promise<T> {
  let cleaning: Promise<void> | undefined;
  const cleanupOnce = () => {
    cleaning ??= input.cleanup();
    return cleaning;
  };
  const interrupted = () => {
    void cleanupOnce()
      .catch(() => {})
      .finally(() => process.exit(130));
  };
  process.on('SIGINT', interrupted);
  process.on('SIGTERM', interrupted);
  try {
    return await input.body();
  } finally {
    try {
      await cleanupOnce();
    } finally {
      process.off('SIGINT', interrupted);
      process.off('SIGTERM', interrupted);
    }
  }
}
