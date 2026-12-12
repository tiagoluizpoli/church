import { admit, type Probe, type UnitKind } from '@/capacity';
import { type HostConfig, SHARED_POSTGRES_JOURNEY_LIMIT } from '@/hosts';

/**
 * The run queue (#1562): hands each unit to the first machine that may take
 * it now, probing that machine's capacity before every unit. A machine that
 * can't be reached (or can't be prepared) is dropped for the rest of the run
 * and its unit goes back to the queue, so a run finishes on the PC alone.
 * Load is the only limit: after a start, a machine takes nothing more until
 * that unit has settled into its probe (`settleMs`), so a burst of starts
 * can't overshoot the caps before the probe sees them.
 */

export interface Unit {
  /** Unique in the run; also the unit's result directory name. */
  id: string;
  kind: UnitKind;
  /** Arguments to `run-unit.ts` after the sides and `--out`. */
  args: string[];
}

/** The machine could not be reached; its unit is not at fault. */
export class HostOffline extends Error {
  override name = 'HostOffline';
}

export interface HostAdapter {
  probe(): Promise<Probe>;
  /** Once per run, before the host's first unit: sides ready and served. */
  prepare(): Promise<void>;
  /** Runs the unit there and copies its results back here. */
  runUnit(unit: Unit): Promise<void>;
}

export interface QueueHost {
  config: HostConfig;
  adapter: HostAdapter;
}

export interface UnitResult {
  unit: string;
  host: string;
  ok: boolean;
  error?: string;
}

export interface QueueOutcome {
  results: UnitResult[];
  offline: { host: string; reason: string }[];
}

export interface RunQueueInput {
  units: Unit[];
  /** In preference order; the queue's own machine first. */
  hosts: QueueHost[];
  /** Most journeys at once on the shared Postgres (machines without Docker). */
  sharedJourneyLimit?: number;
  /** How long to wait before probing again when no host took a unit. */
  pollMs?: number;
  /** After a start, how long that machine takes nothing more. */
  settleMs?: number;
  log?: (line: string) => void;
}

const DEFAULT_POLL_MS = 15_000;
// A unit's servers and browser are up (memory shows) well within this, and
// the 1-minute load average has taken in most of its CPU.
const DEFAULT_SETTLE_MS = 60_000;

export async function runQueue(input: RunQueueInput): Promise<QueueOutcome> {
  const sharedJourneyLimit =
    input.sharedJourneyLimit ?? SHARED_POSTGRES_JOURNEY_LIMIT;
  const pollMs = input.pollMs ?? DEFAULT_POLL_MS;
  const settleMs = input.settleMs ?? DEFAULT_SETTLE_MS;
  const log = input.log ?? (() => {});
  const pending = [...input.units];
  const results: UnitResult[] = [];
  const offline = new Map<string, string>();
  const running = new Map<string, number>();
  const prepared = new Map<string, Promise<void>>();
  const inFlight = new Set<Promise<void>>();
  /** Per host: the unit started last and when it has settled. */
  const settling = new Map<string, { unit: string; until: number }>();
  let sharedJourneys = 0;

  const drop = (host: string, reason: string) => {
    if (offline.has(host)) return;
    offline.set(host, reason);
    log(`${host}: dropped (${reason})`);
  };

  const start = (host: QueueHost, unit: Unit, sharedPostgres: boolean) => {
    const name = host.config.name;
    const shared = unit.kind === 'journey' && sharedPostgres;
    running.set(name, (running.get(name) ?? 0) + 1);
    settling.set(name, { unit: unit.id, until: performance.now() + settleMs });
    if (shared) sharedJourneys += 1;
    log(`${name}: ${unit.id}`);
    if (!prepared.has(name)) prepared.set(name, host.adapter.prepare());
    const task = (async () => {
      try {
        try {
          await prepared.get(name);
        } catch (error) {
          throw new HostOffline(message(error));
        }
        await host.adapter.runUnit(unit);
        results.push({ unit: unit.id, host: name, ok: true });
      } catch (error) {
        if (error instanceof HostOffline) {
          drop(name, error.message);
          pending.unshift(unit);
        } else {
          results.push({
            unit: unit.id,
            host: name,
            ok: false,
            error: message(error),
          });
        }
      } finally {
        running.set(name, (running.get(name) ?? 1) - 1);
        if (settling.get(name)?.unit === unit.id) settling.delete(name);
        if (shared) sharedJourneys -= 1;
      }
    })();
    inFlight.add(task);
    task.finally(() => inFlight.delete(task));
  };

  while (pending.length > 0 || inFlight.size > 0) {
    let started = false;
    for (const host of input.hosts) {
      const name = host.config.name;
      if (offline.has(name)) continue;
      if (pending.length === 0) break;
      if ((settling.get(name)?.until ?? 0) > performance.now()) continue;
      let probe: Probe;
      try {
        probe = await host.adapter.probe();
      } catch (error) {
        drop(name, message(error));
        continue;
      }
      const rules = {
        host: host.config,
        probe,
        hostRunning: running.get(name) ?? 0,
        sharedJourneys,
        sharedJourneyLimit,
      };
      const index = pending.findIndex(
        ({ kind }) => admit({ ...rules, kind }).ok,
      );
      const [unit] = index < 0 ? [] : pending.splice(index, 1);
      if (!unit) {
        const refused = admit({
          ...rules,
          kind: pending[0]?.kind ?? 'screens',
        });
        if (!refused.ok) log(`${name}: waits (${refused.reason})`);
        continue;
      }
      start(host, unit, probe.sharedPostgres);
      started = true;
    }
    if (
      pending.length > 0 &&
      input.hosts.every((h) => offline.has(h.config.name))
    ) {
      throw new Error(
        `every machine is offline with ${pending.length} units left`,
      );
    }
    if (!started && (pending.length > 0 || inFlight.size > 0)) {
      await Promise.race([...inFlight, Bun.sleep(pollMs)]);
    }
  }

  return {
    results,
    offline: [...offline].map(([host, reason]) => ({ host, reason })),
  };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
