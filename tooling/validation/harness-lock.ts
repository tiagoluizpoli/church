import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Modules effort only (#1562): harness units take priority over worker gates.
 * The comparison harness (prototype/modules-comparison) holds this lock on
 * every machine a run uses. Remove this module at the landing (#1534).
 */
export const HARNESS_LOCK_PATH = join(
  homedir(),
  '.local',
  'state',
  'church-comparison',
  'harness.lock',
);
/** The harness's worktrees and runs: its sides serve from here. */
export const HARNESS_DIR = join(homedir(), '.cache', 'church-comparison');

/** An argument that is the script itself, so a shell merely naming it never counts. */
const HARNESS_SCRIPT =
  /(^|\/)comparison\/src\/(run|pr-run|prepare-side|run-unit)\.ts$/;
const STATUS_EVERY_MS = 30_000;

export class HarnessWaitTimeoutError extends Error {}

/** Where to look for the harness: overridable so tests use their own lock and /proc. */
export interface HarnessProbe {
  harnessDir?: string;
  lockPath?: string;
  pollMs?: number;
  procDir?: string;
}

export interface WaitForHarnessLockInput extends HarnessProbe {
  onWait?: (line: string) => void;
  timeoutMs: number;
}

export interface HarnessWait {
  waitedMs: number;
}

interface ReadRunInput {
  lockPath: string;
}

interface HarnessRunsHereInput {
  harnessDir: string;
  procDir: string;
}

function readRun({ lockPath }: ReadRunInput): string | null {
  try {
    return readFileSync(lockPath, 'utf8').split(' ')[0]?.trim() || 'run=?';
  } catch {
    return null;
  }
}

/** A harness process on this machine, other than the PR watcher (always on). */
function harnessRunsHere({
  harnessDir,
  procDir,
}: HarnessRunsHereInput): boolean {
  let pids: string[];
  try {
    pids = readdirSync(procDir).filter((name) => /^\d+$/.test(name));
  } catch {
    return true; // no /proc to look in: honour the lock
  }
  return pids.some((pid) => {
    if (pid === String(process.pid)) return false;
    try {
      const argv = readFileSync(join(procDir, pid, 'cmdline'), 'utf8').split(
        '\0',
      );
      if (argv.some((arg) => arg.endsWith('comparison/src/watch-pr.ts')))
        return false;
      if (argv.some((arg) => HARNESS_SCRIPT.test(arg))) return true;
      return readlinkSync(join(procDir, pid, 'cwd')).startsWith(
        `${harnessDir}/`,
      );
    } catch {
      return false; // exited meanwhile, or another user's process
    }
  });
}

/**
 * Waits while a live harness run holds this machine. A lock with no harness
 * process left here is stale (a killed run) and ignored.
 */
export async function waitForHarnessLock({
  harnessDir = HARNESS_DIR,
  lockPath = HARNESS_LOCK_PATH,
  onWait = (line) => console.log(line),
  pollMs = 5_000,
  procDir = '/proc',
  timeoutMs,
}: WaitForHarnessLockInput): Promise<HarnessWait> {
  const started = performance.now();
  let lastStatus: number | null = null;
  for (;;) {
    const run = readRun({ lockPath });
    const waitedMs = performance.now() - started;
    if (!run) return { waitedMs };
    if (!harnessRunsHere({ harnessDir, procDir })) {
      onWait(
        `Ignoring the stale comparison harness lock ${lockPath} (${run}): no harness process runs here.`,
      );
      return { waitedMs };
    }
    if (waitedMs >= timeoutMs) {
      throw new HarnessWaitTimeoutError(
        `Gave up waiting for the comparison harness (${run}, ${lockPath}) after ${Math.round(waitedMs / 1000)}s.`,
      );
    }
    if (lastStatus === null || waitedMs - lastStatus >= STATUS_EVERY_MS) {
      lastStatus = waitedMs;
      onWait(
        `⏳ Waiting for the comparison harness: ${run} holds this machine (${lockPath}); harness units take priority over gates.`,
      );
    }
    await Bun.sleep(pollMs);
  }
}
