import { getIntegrationDatabaseUrl } from '@church/db/integration-database-url';
import pg from 'pg';
import { expect } from 'vitest';

/** A connection of its own, outside the app's pool. */
export async function connect(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString: getIntegrationDatabaseUrl(),
  });
  await client.connect();
  return client;
}

export interface WaitForWaitersInput {
  holder: pg.Client;
  count: number;
  /** Part of the waiting statement. */
  query: string;
}

/** Waits until this many statements matching `query` wait for a lock. */
export async function waitForWaiters({
  holder,
  count,
  query,
}: WaitForWaitersInput): Promise<void> {
  await expect
    .poll(
      async () => {
        // The holder's own transaction would otherwise see one frozen snapshot.
        await holder.query('SELECT pg_stat_clear_snapshot()');
        const { rows } = await holder.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query ILIKE $1`,
          [`%${query}%`],
        );
        return rows[0].waiting;
      },
      { timeout: 10_000, interval: 20 },
    )
    .toBe(count);
}

export type LockRacer = () => Promise<unknown>;

export interface HoldChurchLockInput {
  churchId: string;
  racers: LockRacer[];
}

/**
 * Holds the Church lock until every racer waits for it, each queued behind
 * the one before, so they overlap for sure and run in the order given.
 */
export function raceOnChurchLock({
  churchId,
  racers,
}: HoldChurchLockInput): Promise<unknown[]> {
  return raceOnLock({
    lock: {
      text: 'SELECT id FROM church WHERE id = $1 FOR NO KEY UPDATE',
      values: [churchId],
    },
    waitingFor: 'from "church"%for no key update',
    racers,
  });
}

export interface RaceOnLockInput {
  /** The statement the holder runs to take the lock. */
  lock: { text: string; values: unknown[] };
  /** Part of each racer's statement that waits for it. */
  waitingFor: string;
  racers: LockRacer[];
}

/** As `raceOnChurchLock`, at any lock the racers all wait for. */
export async function raceOnLock({
  lock,
  waitingFor,
  racers,
}: RaceOnLockInput): Promise<unknown[]> {
  const holder = await connect();
  const running: Promise<unknown>[] = [];
  try {
    await holder.query('BEGIN');
    await holder.query(lock.text, lock.values);
    for (const racer of racers) {
      running.push(racer());
      await waitForWaiters({
        holder,
        count: running.length,
        query: waitingFor,
      });
    }
    await holder.query('COMMIT');
    return await Promise.all(running);
  } finally {
    await holder.end();
    // A racer that never queued must not run on into the next test.
    await Promise.allSettled(running);
  }
}
