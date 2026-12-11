import {
  linkSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { now } from '@church/time';
import { ROOT } from '@/baseline';
import { HARNESS_LOCK } from '@/distribute';

/**
 * One comparison run at a time on this PC: runs share the remote harness
 * checkout, the baseline worktree and each machine's harness.lock, so a second
 * `run.ts` (also through pr-run.ts / watch-pr.ts) waits here, queued, until
 * the first one ends. Not harness.lock: gates watch that one.
 */
export const RUN_LOCK = path.join(
  homedir(),
  '.local/state/church-comparison/run.lock',
);

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export interface Holder {
  run: string;
  pid: number;
}

export function readHolder(file: string): Holder | undefined {
  try {
    const match = /^run=(\S+) pid=(\d+)/.exec(readFileSync(file, 'utf8'));
    return match
      ? { run: match[1] as string, pid: Number(match[2]) }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Takes the lock now, or returns who holds it. A dead holder's lock is taken over. */
export function tryRunLock(input: {
  run: string;
  file?: string;
}): Holder | undefined {
  const file = input.file ?? RUN_LOCK;
  mkdirSync(path.dirname(file), { recursive: true });
  // Written aside, then linked in: the lock never exists without its holder.
  const pending = `${file}.${process.pid}`;
  writeFileSync(
    pending,
    `run=${input.run} pid=${process.pid} since=${now()}\n`,
  );
  try {
    for (;;) {
      try {
        linkSync(pending, file);
        return undefined;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      const holder = readHolder(file);
      if (holder && alive(holder.pid)) return holder;
      // shortcut: two waiters taking over the same dead lock at the same instant can
      // both win; move to flock(2) if runs are ever queued by more than one watcher.
      try {
        unlinkSync(file);
      } catch {
        // Another waiter took it over first.
      }
    }
  } finally {
    unlinkSync(pending);
  }
}

/** Removes the lock if this run holds it. */
export function releaseRunLock(input: { run: string; file?: string }) {
  const file = input.file ?? RUN_LOCK;
  const holder = readHolder(file);
  if (holder?.run === input.run && holder.pid === process.pid) unlinkSync(file);
}

/**
 * Waits, logging once per holder, until this run holds the lock; it is
 * released when the process exits (run.ts always ends in process.exit).
 */
export async function acquireRunLock(input: {
  run: string;
  file?: string;
  pollMs?: number;
  log?: (line: string) => void;
}) {
  let waitingFor: string | undefined;
  for (;;) {
    const holder = tryRunLock(input);
    if (!holder) break;
    const key = `${holder.run} ${holder.pid}`;
    if (key !== waitingFor) {
      waitingFor = key;
      input.log?.(
        `queued behind run ${holder.run} (pid ${holder.pid}); waiting`,
      );
    }
    await Bun.sleep(input.pollMs ?? 15_000);
  }
  process.once('exit', () => releaseRunLock(input));
}

/**
 * Whether the run that owns `runs/<run>/` is still alive on this machine: its
 * harness.lock names it (written when the machine is prepared, removed when
 * the run ends; the next run's lock replaces a killed run's).
 */
export function runAlive(input: { run: string; home?: string }): boolean {
  try {
    const lock = readFileSync(
      path.join(input.home ?? homedir(), HARNESS_LOCK),
      'utf8',
    );
    return lock.startsWith(`run=${input.run} `);
  } catch {
    return false;
  }
}

/** The run that owns a worktree under `~/.cache/church-comparison/runs/`. */
export function owningRun(input: { worktree: string; home?: string }) {
  const runs = path.join(input.home ?? homedir(), ROOT, 'runs');
  if (!input.worktree.startsWith(`${runs}/`)) return undefined;
  return input.worktree.slice(runs.length + 1).split('/')[0];
}
