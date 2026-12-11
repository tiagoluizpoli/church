import { admit, type Probe, type UnitKind } from '@/capacity';
import { DEFAULT_JOURNEY_LIMIT, type HostConfig } from '@/hosts';

/**
 * The run queue (#1562): hands each unit to the first machine that may take
 * it now, probing that machine's capacity before every unit. A machine that
 * can't be reached (or can't be prepared) is dropped for the rest of the run
 * and its unit goes back to the queue, so a run finishes on the PC alone.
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
  journeyLimit?: number;
  /** How long to wait before probing again when no host took a unit. */
  pollMs?: number;
  log?: (line: string) => void;
}

const DEFAULT_POLL_MS = 15_000;

export async function runQueue(input: RunQueueInput): Promise<QueueOutcome> {
  const journeyLimit = input.journeyLimit ?? DEFAULT_JOURNEY_LIMIT;
  const pollMs = input.pollMs ?? DEFAULT_POLL_MS;
  const log = input.log ?? (() => {});
  const pending = [...input.units];
  const results: UnitResult[] = [];
  const offline = new Map<string, string>();
  const running = new Map<string, number>();
  const prepared = new Map<string, Promise<void>>();
  const inFlight = new Set<Promise<void>>();
  let journeysRunning = 0;

  const drop = (host: string, reason: string) => {
    if (offline.has(host)) return;
    offline.set(host, reason);
    log(`${host}: dropped (${reason})`);
  };

  const start = (host: QueueHost, unit: Unit) => {
    const name = host.config.name;
    running.set(name, (running.get(name) ?? 0) + 1);
    if (unit.kind === 'journey') journeysRunning += 1;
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
        if (unit.kind === 'journey') journeysRunning -= 1;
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
      const hostRunning = running.get(name) ?? 0;
      if (hostRunning >= host.config.slots) continue;
      const index = pending.findIndex(
        (unit) => unit.kind !== 'journey' || journeysRunning < journeyLimit,
      );
      const unit = pending[index];
      if (!unit) break;
      let probe: Probe;
      try {
        probe = await host.adapter.probe();
      } catch (error) {
        drop(name, message(error));
        continue;
      }
      const admission = admit({
        host: host.config,
        probe,
        kind: unit.kind,
        hostRunning,
        journeysRunning,
        journeyLimit,
      });
      if (!admission.ok) {
        log(`${name}: waits (${admission.reason})`);
        continue;
      }
      pending.splice(index, 1);
      start(host, unit);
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
