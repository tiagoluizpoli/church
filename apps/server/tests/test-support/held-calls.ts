import { vi } from 'vitest';
import { connect } from '@/tests/test-support/church-lock-holder';

const WAIT_LIMIT_MS = 5_000;
const POLL_MS = 20;

export interface WatchCallInput<Owner extends object> {
  prototype: Owner;
  method: keyof Owner;
  /** Written to `events` each time a counted call returns. */
  label: string;
  events: string[];
  /**
   * Holds the first counted call, inside its caller's transaction, until the
   * test releases it: before the call runs, or after it returned.
   */
  hold?: 'before' | 'after';
  /** Which calls count; every call when left out. */
  counts?: (input: never) => boolean;
}

export interface WatchedCall {
  /** Settles once the held call is held. */
  reached: Promise<void>;
  release(): void;
}

const restores: Array<() => void> = [];

/**
 * Watches a method on its prototype, so every instance the app built is
 * watched, and records each counted call in `events`, in the order they return.
 */
export function watchCall<Owner extends object>({
  prototype,
  method,
  label,
  events,
  hold,
  counts = () => true,
}: WatchCallInput<Owner>): WatchedCall {
  const original = prototype[method] as (input: never) => Promise<unknown>;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reach = () => {};
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  let isWaitingToHold = hold !== undefined;
  const watched = async function (this: Owner, input: never) {
    const isCounted = counts(input);
    const isHeld = isWaitingToHold && isCounted;
    if (isHeld) isWaitingToHold = false;
    if (isHeld && hold === 'before') {
      reach();
      await released;
    }
    const result = await original.call(this, input);
    if (isCounted) events.push(label);
    if (isHeld && hold === 'after') {
      reach();
      await released;
    }
    return result;
  };
  const spy = vi
    .spyOn(prototype, method as never)
    .mockImplementation(watched as never);
  restores.push(() => {
    release();
    spy.mockRestore();
  });
  return { reached, release };
}

/** Releases and restores every watched call; run it in `afterEach`. */
export function restoreWatchedCalls(): void {
  for (const restore of restores.splice(0)) restore();
}

/** True once the call is held; false when its caller finished without reaching it. */
export async function isHeldBefore(
  call: WatchedCall,
  running: Promise<unknown>,
): Promise<boolean> {
  return await Promise.race([
    call.reached.then(() => true),
    running.then(
      () => false,
      () => false,
    ),
  ]);
}

/**
 * Waits until a statement of this worker's database waits for a lock, or
 * `running` has settled: with its protection removed, the other side does not
 * wait, and the test then fails on the rows, not here. Throws when neither
 * happens in time: the race did not run as written.
 */
export async function untilWaitingOrDone(
  running: Promise<unknown>,
): Promise<void> {
  let isSettled = false;
  running.then(
    () => {
      isSettled = true;
    },
    () => {
      isSettled = true;
    },
  );
  // Its own connection: both sides of a race may hold the test pool's two.
  const watcher = await connect();
  try {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    while (!isSettled && Date.now() < deadline) {
      const { rows } = await watcher.query<{ waiting: number }>(`
        select count(*)::int as waiting from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`);
      if ((rows[0]?.waiting ?? 0) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    await watcher.end();
  }
  if (!isSettled) {
    throw new Error(
      `after ${WAIT_LIMIT_MS} ms the other side neither waits for a lock nor is done`,
    );
  }
}
