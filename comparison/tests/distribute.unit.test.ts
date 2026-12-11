import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  HARNESS_LOCK,
  hostCommand,
  lockScript,
  type RunPlan,
  releaseScript,
  sshHost,
  withCleanup,
} from '@/distribute';
import type { HostConfig } from '@/hosts';
import { HostOffline } from '@/queue';

const caps = { cpu: 0.8, memory: 0.8 };
const plan: RunPlan = {
  run: 'ab12cd34',
  harnessRef: 'h',
  baselineRef: 'b',
  branchRef: 'r',
  anchor: '2026-12-10',
  clones: {},
};

describe('hostCommand', () => {
  test('runs a laptop script in a zsh login shell over ssh', () => {
    const laptop: HostConfig = {
      name: 'laptop',
      ssh: 'tiago@tiago-note',
      shell: 'zsh',
      caps,
      slots: 1,
    };
    const argv = hostCommand({ host: laptop, script: "echo 'hi'" });
    expect(argv.slice(0, 1)).toEqual(['ssh']);
    expect(argv).toContain('BatchMode=yes');
    expect(argv.at(-2)).toBe('tiago@tiago-note');
    expect(argv.at(-1)).toBe(`zsh -lic 'cd "$HOME" && echo '\\''hi'\\'''`);
  });

  test('runs a local script without ssh', () => {
    const pc: HostConfig = { name: 'pc', caps, slots: 1 };
    expect(hostCommand({ host: pc, script: 'true' })).toEqual([
      'bash',
      '-c',
      'cd "$HOME" && true',
    ]);
  });
});

describe('sshHost', () => {
  test('probes this machine', async () => {
    const probe = await sshHost({
      host: { name: 'pc', caps, slots: 1 },
      plan,
    }).adapter.probe();
    expect(probe.memory).toBeGreaterThan(0);
    expect(probe.memory).toBeLessThan(1);
  });

  test('an unreachable machine is offline, not a failed unit', async () => {
    const host: HostConfig = {
      name: 'gone',
      ssh: 'nobody@comparison-host.invalid',
      caps,
      slots: 1,
    };
    await expect(
      sshHost({ host, plan }).adapter.probe(),
    ).rejects.toBeInstanceOf(HostOffline);
  });
});

describe('harness lock', () => {
  /** Runs a host script the way `hostCommand` does, with `home` as $HOME. */
  async function inHome(home: string, script: string) {
    const child = Bun.spawn(['bash', '-c', `cd "$HOME" && ${script}`], {
      env: { ...process.env, HOME: home },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(await child.exited).toBe(0);
  }

  test('a run holds the lock while it uses a machine and releases only its own', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    const lock = path.join(home, HARNESS_LOCK);

    await inHome(home, lockScript({ run: 'ab12cd34' }));
    expect(readFileSync(lock, 'utf8')).toStartWith('run=ab12cd34');

    await inHome(home, releaseScript({ plan: { ...plan, run: 'ff00ff00' } }));
    expect(existsSync(lock)).toBe(true);

    await inHome(home, releaseScript({ plan }));
    expect(existsSync(lock)).toBe(false);
  });

  test("release ends the run's own prepare and units there, never another run's", async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    const stand = (command: string) =>
      Bun.spawn(['bash', '-c', `exec -a "${command}" sleep 60`]);
    const prepare = stand(
      'bun comparison/src/prepare-side.ts --side branch --ref r --anchor 2026-12-10 --run ab12cd34 --out x',
    );
    const unit = stand(
      'bun comparison/src/run-unit.ts --lane screens --out /h/.cache/church-comparison/runs/ab12cd34/units/u',
    );
    const other = stand(
      'bun comparison/src/run-unit.ts --lane screens --out /h/.cache/church-comparison/runs/ff00ff00/units/u',
    );
    await Bun.sleep(100);

    await inHome(home, releaseScript({ plan }));

    expect(await prepare.exited).not.toBe(0);
    expect(await unit.exited).not.toBe(0);
    expect(other.exitCode).toBeNull();
    other.kill();
  });

  test('release stops the sides a machine served and tolerates none', async () => {
    expect(releaseScript({ plan })).toContain(
      'prepare-side.ts --stop "$HOME/.cache/church-comparison/runs/ab12cd34/branch/side.json"',
    );
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    await inHome(home, releaseScript({ plan }));
  });
});

describe('withCleanup', () => {
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    test(`a ${signal} mid-run releases the run before the process exits`, async () => {
      const marker = path.join(
        mkdtempSync(path.join(tmpdir(), 'interrupted-')),
        'log',
      );
      const child = Bun.spawn(
        [
          'bun',
          path.join(import.meta.dir, 'interrupted-run.fixture.ts'),
          marker,
        ],
        { cwd: path.join(import.meta.dir, '..') },
      );
      while (!existsSync(marker)) await Bun.sleep(20);
      child.kill(signal);

      expect(await child.exited).toBe(130);
      expect(readFileSync(marker, 'utf8')).toBe('running\nreleased\n');
    });
  }

  test('a run that ends releases once and returns its result', async () => {
    let released = 0;
    const result = await withCleanup({
      cleanup: async () => {
        released += 1;
      },
      body: async () => 'done',
    });
    expect(result).toBe('done');
    expect(released).toBe(1);
  });
});
