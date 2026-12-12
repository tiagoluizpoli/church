import { describe, expect, test } from 'bun:test';
import type { Probe } from '@/capacity';
import type { HostConfig } from '@/hosts';
import { HostOffline, type QueueHost, runQueue, type Unit } from '@/queue';

const idle: Probe = {
  cpu: 0.1,
  memory: 0.1,
  cores: 16,
  sharedPostgres: false,
  busy: [],
};

interface StubInput {
  name: string;
  probe?: () => Probe;
  /** Fails the unit's run with this error. */
  fail?: (unit: Unit) => Error | undefined;
  log: string[];
}

/** A host whose unit runner records what ran there and resolves on the next tick. */
function stubHost(input: StubInput): QueueHost & { running: () => number } {
  let running = 0;
  const config: HostConfig = {
    name: input.name,
    caps: { cpu: 0.7, memory: 0.8 },
  };
  return {
    config,
    running: () => running,
    adapter: {
      probe: async () => (input.probe ?? (() => idle))(),
      prepare: async () => {
        input.log.push(`${input.name} prepare`);
      },
      runUnit: async (unit) => {
        running += 1;
        await Bun.sleep(5);
        running -= 1;
        const error = input.fail?.(unit);
        if (error) throw error;
        input.log.push(`${input.name} ${unit.id}`);
      },
    },
  };
}

function units(count: number, kind: Unit['kind'] = 'screens'): Unit[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `u${index}`,
    kind,
    args: [],
  }));
}

const offline = () => {
  throw new HostOffline('ssh: connect to host tiago-note: No route to host');
};

describe('runQueue', () => {
  test('a run completes on the PC alone when the others are offline', async () => {
    const log: string[] = [];
    const hosts = [
      stubHost({ name: 'pc', log }),
      stubHost({ name: 'laptop', probe: offline, log }),
      stubHost({ name: 'homelab', probe: offline, log }),
    ];
    const outcome = await runQueue({
      units: units(5),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    expect(outcome.results.map((result) => result.host)).toEqual(
      Array(5).fill('pc'),
    );
    expect(outcome.results.every((result) => result.ok)).toBe(true);
    expect(outcome.offline.map((host) => host.host)).toEqual([
      'laptop',
      'homelab',
    ]);
  });

  test('spreads units over every online host and prepares each once', async () => {
    const log: string[] = [];
    const hosts = [
      stubHost({ name: 'pc', log }),
      stubHost({ name: 'laptop', log }),
    ];
    const outcome = await runQueue({
      units: units(6),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    const used = new Set(outcome.results.map((result) => result.host));
    expect(used).toEqual(new Set(['pc', 'laptop']));
    expect(log.filter((line) => line.endsWith('prepare')).sort()).toEqual([
      'laptop prepare',
      'pc prepare',
    ]);
  });

  test('a unit lost with its host goes to another host', async () => {
    const log: string[] = [];
    const hosts = [
      stubHost({
        name: 'laptop',
        log,
        fail: () => new HostOffline('Connection reset by peer'),
      }),
      stubHost({ name: 'pc', log }),
    ];
    const outcome = await runQueue({
      units: units(2),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    expect(outcome.results.map((result) => [result.unit, result.host])).toEqual(
      expect.arrayContaining([
        ['u0', 'pc'],
        ['u1', 'pc'],
      ]),
    );
    expect(outcome.results).toHaveLength(2);
    expect(outcome.offline.map((host) => host.host)).toEqual(['laptop']);
  });

  test('a unit that fails on its own is reported, not retried', async () => {
    const log: string[] = [];
    const hosts = [
      stubHost({
        name: 'pc',
        log,
        fail: (unit) => (unit.id === 'u1' ? new Error('exit 1') : undefined),
      }),
    ];
    const outcome = await runQueue({
      units: units(2),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    expect(outcome.results.find((result) => result.unit === 'u1')).toEqual({
      unit: 'u1',
      host: 'pc',
      ok: false,
      error: 'exit 1',
    });
  });

  test('a host over its cap waits and takes work once it drops', async () => {
    const log: string[] = [];
    let probes = 0;
    const hosts = [
      stubHost({
        name: 'pc',
        log,
        probe: () => {
          probes += 1;
          return probes < 3 ? { ...idle, cpu: 0.9 } : idle;
        },
      }),
    ];
    const outcome = await runQueue({
      units: units(1),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    expect(probes).toBeGreaterThanOrEqual(3);
    expect(outcome.results[0]?.ok).toBe(true);
  });

  /** Runs `count` journeys over `hosts`; the most running at once anywhere. */
  async function peakJourneys(input: {
    hosts: ReturnType<typeof stubHost>[];
    count: number;
    settleMs?: number;
  }) {
    let peak = 0;
    const watch = setInterval(() => {
      const now = input.hosts.reduce((sum, host) => sum + host.running(), 0);
      peak = Math.max(peak, now);
    }, 1);
    const outcome = await runQueue({
      units: units(input.count, 'journey'),
      hosts: input.hosts,
      sharedJourneyLimit: 2,
      pollMs: 1,
      settleMs: input.settleMs ?? 0,
    });
    clearInterval(watch);
    expect(outcome.results).toHaveLength(input.count);
    return peak;
  }

  test('journeys on local Postgres have no global limit, only load', async () => {
    const log: string[] = [];
    const hosts = ['pc', 'laptop', 'homelab'].map((name) =>
      stubHost({ name, log }),
    );
    expect(await peakJourneys({ hosts, count: 12 })).toBeGreaterThan(2);
  });

  test('journeys on the shared Postgres keep its limit, across hosts', async () => {
    const log: string[] = [];
    const shared = () => ({ ...idle, sharedPostgres: true });
    const hosts = ['pc', 'laptop', 'homelab'].map((name) =>
      stubHost({ name, log, probe: shared }),
    );
    const peak = await peakJourneys({ hosts, count: 12 });
    expect(peak).toBeLessThanOrEqual(2);
    expect(peak).toBeGreaterThan(0);
  });

  test('a host takes nothing more until its last start has settled', async () => {
    const log: string[] = [];
    const hosts = [stubHost({ name: 'pc', log })];
    expect(await peakJourneys({ hosts, count: 3, settleMs: 60_000 })).toBe(1);
  });

  test('a host whose preparation fails takes no units', async () => {
    const log: string[] = [];
    const broken = stubHost({ name: 'laptop', log });
    broken.adapter.prepare = async () => {
      throw new Error('bun install failed');
    };
    const hosts = [broken, stubHost({ name: 'pc', log })];
    const outcome = await runQueue({
      units: units(3),
      hosts,
      pollMs: 1,
      settleMs: 0,
    });

    expect(outcome.results.every((result) => result.host === 'pc')).toBe(true);
    expect(outcome.offline).toEqual([
      { host: 'laptop', reason: 'bun install failed' },
    ]);
  });
});
