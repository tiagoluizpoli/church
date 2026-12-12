import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  HARNESS_LOCK,
  harnessDir,
  hostCommand,
  lockScript,
  prepareScript,
  proofRun,
  pruneHarnessesScript,
  type RunPlan,
  releaseScript,
  sshHost,
  unitScript,
  withCleanup,
} from '@/distribute';
import type { HostConfig } from '@/hosts';
import { HostOffline } from '@/queue';

const caps = { cpu: 0.8, memory: 0.8 };
const plan: RunPlan = {
  run: 'ab12cd34',
  harnessRef: 'h',
  localHarness: '/work/my tree',
  baselineRef: 'b',
  branchRef: 'r',
  anchor: '2026-12-10',
  clones: {},
};

const pc: HostConfig = { name: 'pc', caps, slots: 1 };
const laptop: HostConfig = {
  name: 'laptop',
  ssh: 'tiago@tiago-note',
  shell: 'zsh',
  caps,
  slots: 1,
};

/** Runs a host script the way `hostCommand` does, with `home` as $HOME. */
async function inHome(home: string, script: string) {
  const child = Bun.spawn(['bash', '-c', `cd "$HOME" && ${script}`], {
    env: { ...process.env, HOME: home },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  expect(await child.exited).toBe(0);
}

describe('harness copy', () => {
  test('a remote machine runs from the copy at the run harness commit', () => {
    expect(harnessDir({ host: laptop, plan })).toBe(
      '.cache/church-comparison/harnesses/h',
    );
    expect(
      harnessDir({ host: laptop, plan: { ...plan, harnessRef: 'k' } }),
    ).toBe('.cache/church-comparison/harnesses/k');
    const unit = { id: 'u', kind: 'screens' as const, args: [] };
    expect(unitScript({ host: laptop, plan, unit })).toStartWith(
      'cd .cache/church-comparison/harnesses/h && touch .last-used && bun ',
    );
    const prepare = prepareScript({ host: laptop, plan });
    expect(prepare).toContain(
      'worktree add -q --detach "$HOME/.cache/church-comparison/harnesses/h" h',
    );
    expect(prepare).not.toContain('checkout');
  });

  test('the machine run.ts runs on uses its own checkout, never a copy', () => {
    expect(harnessDir({ host: pc, plan })).toBe("'/work/my tree'");
    const unit = { id: 'u', kind: 'screens' as const, args: [] };
    expect(unitScript({ host: pc, plan, unit })).toStartWith(
      "cd '/work/my tree' && bun ",
    );
    const prepare = prepareScript({ host: pc, plan });
    expect(prepare).toContain("cd '/work/my tree'");
    expect(prepare).not.toContain('harnesses');
    expect(releaseScript({ host: pc, plan })).toContain(
      "cd '/work/my tree' && bun",
    );
  });

  test('prune keeps the run copy, recent and busy copies, and drops the rest', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-prune-'));
    const copies = path.join(home, '.cache/church-comparison/harnesses');
    const day = 25 * 3600;
    const copy = (ref: string, ageSeconds: number) => {
      const dir = path.join(copies, ref);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, '.last-used'), '');
      const at = Date.now() / 1000 - ageSeconds;
      utimesSync(path.join(dir, '.last-used'), at, at);
      return dir;
    };
    copy('keep', day);
    copy('recent', 60);
    copy('old', day);
    const busy = copy('busy', day);
    const running = Bun.spawn(['sleep', '60'], { cwd: busy });
    await Bun.sleep(100);

    await inHome(home, pruneHarnessesScript({ keep: 'keep', clone: home }));

    expect(existsSync(path.join(copies, 'keep'))).toBe(true);
    expect(existsSync(path.join(copies, 'recent'))).toBe(true);
    expect(existsSync(busy)).toBe(true);
    expect(existsSync(path.join(copies, 'old'))).toBe(false);
    running.kill();
    // It reads every process's cwd: seconds on a busy machine.
  }, 30_000);

  test('prune tolerates no copies yet', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-prune-'));
    await inHome(
      home,
      `set -e\n${pruneHarnessesScript({ keep: 'h', clone: home })}`,
    );
  });
});

describe('proof run', () => {
  test('one commit on both sides prepares the baseline alone, which plays both', () => {
    const proof = { ...plan, branchRef: plan.baselineRef };
    expect(proofRun({ plan: proof })).toBe(true);
    const script = prepareScript({ host: pc, plan: proof });
    expect(script).not.toContain('--side branch');
    expect(script).toContain(
      'cp "$HOME/.cache/church-comparison/runs/ab12cd34/baseline/side.json" "$HOME/.cache/church-comparison/runs/ab12cd34/branch/side.json"',
    );
  });

  test('two commits prepare both sides', () => {
    expect(proofRun({ plan })).toBe(false);
    const script = prepareScript({ host: pc, plan });
    expect(script).toContain('--side baseline --ref b');
    expect(script).toContain('--side branch --ref r');
  });
});

describe('warm pool', () => {
  test('a journey unit sizes the pool from the machine slots', () => {
    const host = { ...laptop, slots: 4 };
    const journey = {
      id: 'j',
      kind: 'journey' as const,
      args: ['--lane', 'journey', '--journey', 'a.b'],
    };
    expect(unitScript({ host, plan, unit: journey })).toContain(
      "'--journey' 'a.b' '--pool-size' '4'",
    );
    const screens = { id: 's', kind: 'screens' as const, args: [] };
    expect(unitScript({ host, plan, unit: screens })).not.toContain(
      'pool-size',
    );
  });

  test('release stops the run pool and drops its databases where it ran', () => {
    expect(releaseScript({ host: pc, plan })).toContain(
      '[ -d "$HOME/.cache/church-comparison/runs/ab12cd34" ] && (cd \'/work/my tree\' && bun comparison/src/pool.ts --release ab12cd34) || true',
    );
  });
});

describe('hostCommand', () => {
  test('runs a laptop script in a zsh login shell over ssh', () => {
    const argv = hostCommand({ host: laptop, script: "echo 'hi'" });
    expect(argv.slice(0, 1)).toEqual(['ssh']);
    expect(argv).toContain('BatchMode=yes');
    expect(argv.at(-2)).toBe('tiago@tiago-note');
    expect(argv.at(-1)).toBe(`zsh -lic 'cd "$HOME" && echo '\\''hi'\\'''`);
  });

  test('runs a local script without ssh', () => {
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
  test('a run holds the lock while it uses a machine and releases only its own', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    const lock = path.join(home, HARNESS_LOCK);

    await inHome(home, lockScript({ run: 'ab12cd34' }));
    expect(readFileSync(lock, 'utf8')).toStartWith('run=ab12cd34');

    await inHome(
      home,
      releaseScript({ host: pc, plan: { ...plan, run: 'ff00ff00' } }),
    );
    expect(existsSync(lock)).toBe(true);

    await inHome(home, releaseScript({ host: pc, plan }));
    expect(existsSync(lock)).toBe(false);
  });

  test("a run never takes a live run's lock, only an ended one's", async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    const lock = path.join(home, HARNESS_LOCK);
    await inHome(home, `set -e\n${lockScript({ run: 'ff00ff00' })}`);
    const side = Bun.spawn([
      'bash',
      '-c',
      'exec -a "node /h/.cache/church-comparison/runs/ff00ff00/branch/server.ts" sleep 60',
    ]);
    await Bun.sleep(100);

    const refused = Bun.spawn(
      ['bash', '-c', `cd "$HOME" && ${lockScript({ run: 'ab12cd34' })}`],
      { env: { ...process.env, HOME: home }, stderr: 'pipe' },
    );
    expect(await refused.exited).not.toBe(0);
    expect(await new Response(refused.stderr).text()).toContain(
      'busy: run ff00ff00',
    );
    expect(readFileSync(lock, 'utf8')).toStartWith('run=ff00ff00');

    side.kill();
    await side.exited;
    await inHome(home, lockScript({ run: 'ab12cd34' }));
    expect(readFileSync(lock, 'utf8')).toStartWith('run=ab12cd34');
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

    await inHome(home, releaseScript({ host: pc, plan }));

    expect(await prepare.exited).not.toBe(0);
    expect(await unit.exited).not.toBe(0);
    expect(other.exitCode).toBeNull();
    other.kill();
  });

  test('release stops the sides a machine served and tolerates none', async () => {
    expect(releaseScript({ host: pc, plan })).toContain(
      'prepare-side.ts --stop "$HOME/.cache/church-comparison/runs/ab12cd34/branch/side.json"',
    );
    const home = mkdtempSync(path.join(tmpdir(), 'harness-lock-'));
    await inHome(home, releaseScript({ host: pc, plan }));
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
