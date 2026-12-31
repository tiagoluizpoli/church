import { millisecondsBetween, now } from '@lunalabs/time';
import type { LimitedRunInput } from '../domain/contracts/application/limited-run';

/**
 * Reads batch after batch until the rows or the time run out, at least one row
 * a run. Answers the row it stopped at, for the job's next run to go on after:
 * rows that keep failing at the front never hide those behind them. Undefined
 * once it reached the end, so the next run starts from the front again. The
 * job keeps that row in memory: a restart only starts from the front.
 */
export async function runWithinLimit<Row>({
  limitMs,
  after,
  list,
  handle,
}: LimitedRunInput<Row>): Promise<Row | undefined> {
  const startedAt = now();
  let batch = await list(after);
  while (batch.length > 0) {
    for (const row of batch) {
      await handle(row);
      const elapsedMs = millisecondsBetween({ start: startedAt, end: now() });
      if (elapsedMs >= limitMs) return row;
    }
    batch = await list(batch.at(-1));
  }
  return undefined;
}
