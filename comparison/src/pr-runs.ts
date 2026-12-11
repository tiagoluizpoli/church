import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { now } from '@church/time';

/**
 * Which run is checking each PR (#1565), recorded under
 * `~/.local/state/church-comparison/pr-runs/<pr>.json`. A newer head commit
 * cancels the running run for its PR; the same commit is never run twice at once.
 */

export const STATE_DIR = path.join(
  homedir(),
  '.local/state/church-comparison/pr-runs',
);

export type Outcome = 'pass' | 'fail' | 'error' | 'cancelled';

export interface RunRecord {
  pr: number;
  commit: string;
  /** The pr-run process; SIGTERM makes it stop its harness run and clean up. */
  pid: number;
  startedAt: string;
  finishedAt?: string;
  outcome?: Outcome;
}

export interface Processes {
  isAlive: (pid: number) => boolean;
  signal: (pid: number, signal: 'SIGTERM' | 'SIGKILL') => void;
  sleep: (ms: number) => Promise<void>;
}

export const systemProcesses: Processes = {
  isAlive: (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  },
  signal: (pid, signal) => {
    try {
      process.kill(pid, signal);
    } catch {
      // Already gone.
    }
  },
  sleep: (ms) => Bun.sleep(ms),
};

/** How long a cancelled run gets to stop its servers and drop its databases. */
const GRACE_MS = 120_000;
const POLL_MS = 500;

const fileOf = (dir: string, pr: number) => path.join(dir, `${pr}.json`);

export function readRecord(input: {
  dir?: string;
  pr: number;
}): RunRecord | undefined {
  const file = fileOf(input.dir ?? STATE_DIR, input.pr);
  return existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as RunRecord)
    : undefined;
}

function writeRecord(dir: string, record: RunRecord) {
  mkdirSync(dir, { recursive: true });
  const file = fileOf(dir, record.pr);
  writeFileSync(`${file}.tmp`, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

/** The record of a run that is still going, if any. */
export function runningRecord(input: {
  dir?: string;
  pr: number;
  processes?: Processes;
}): RunRecord | undefined {
  const record = readRecord(input);
  const processes = input.processes ?? systemProcesses;
  return record && !record.finishedAt && processes.isAlive(record.pid)
    ? record
    : undefined;
}

async function stop(record: RunRecord, processes: Processes, graceMs: number) {
  processes.signal(record.pid, 'SIGTERM');
  for (let waited = 0; waited < graceMs; waited += POLL_MS) {
    if (!processes.isAlive(record.pid)) return;
    await processes.sleep(POLL_MS);
  }
  if (processes.isAlive(record.pid)) processes.signal(record.pid, 'SIGKILL');
}

interface ClaimInput {
  dir?: string;
  pr: number;
  commit: string;
  pid: number;
  processes?: Processes;
  graceMs?: number;
}

export type Claim =
  | { claimed: true; cancelled?: RunRecord }
  | { claimed: false; running: RunRecord };

/**
 * Makes `pid` the PR's run for `commit`: cancels a running run for another
 * commit first, and refuses when this commit is already running.
 */
export async function claimRun(input: ClaimInput): Promise<Claim> {
  const dir = input.dir ?? STATE_DIR;
  const processes = input.processes ?? systemProcesses;
  const running = runningRecord({ dir, pr: input.pr, processes });
  if (running && running.pid !== input.pid && running.commit === input.commit) {
    return { claimed: false, running };
  }
  if (running && running.pid !== input.pid) {
    await stop(running, processes, input.graceMs ?? GRACE_MS);
  }
  writeRecord(dir, {
    pr: input.pr,
    commit: input.commit,
    pid: input.pid,
    startedAt: now(),
  });
  return running && running.pid !== input.pid
    ? { claimed: true, cancelled: running }
    : { claimed: true };
}

/** Records how the run ended, unless a newer run has taken the PR. */
export function finishRun(input: {
  dir?: string;
  pr: number;
  pid: number;
  outcome: Outcome;
}) {
  const dir = input.dir ?? STATE_DIR;
  const record = readRecord({ dir, pr: input.pr });
  if (!record || record.pid !== input.pid) return;
  writeRecord(dir, {
    ...record,
    finishedAt: now(),
    outcome: input.outcome,
  });
}

/** Stops the PR's running run, if any (a new push before its gate passed). */
export async function cancelRun(input: {
  dir?: string;
  pr: number;
  processes?: Processes;
  graceMs?: number;
}): Promise<RunRecord | undefined> {
  const processes = input.processes ?? systemProcesses;
  const running = runningRecord({ ...input, processes });
  if (!running) return undefined;
  await stop(running, processes, input.graceMs ?? GRACE_MS);
  return running;
}
