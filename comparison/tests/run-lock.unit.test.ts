import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { HARNESS_LOCK } from '@/distribute';
import {
  acquireRunLock,
  owningRun,
  readHolder,
  releaseRunLock,
  runAlive,
  takeOver,
  tryRunLock,
} from '@/run-lock';

const RACERS = 8;

const lockFile = () =>
  path.join(mkdtempSync(path.join(tmpdir(), 'run-lock-')), 'run.lock');

describe('run lock', () => {
  test('a second run waits, queued, until the first run ends', async () => {
    const file = lockFile();
    const first = Bun.spawn(['sleep', '60']);
    writeFileSync(file, `run=first000 pid=${first.pid} since=x\n`);
    const log: string[] = [];
    let acquired = false;
    const second = acquireRunLock({
      run: 'second00',
      file,
      pollMs: 20,
      log: (line) => log.push(line),
    }).then(() => {
      acquired = true;
    });
    await Bun.sleep(150);
    expect(acquired).toBe(false);
    expect(log).toEqual([
      `queued behind run first000 (pid ${first.pid}); waiting`,
    ]);

    first.kill();
    await first.exited;
    await second;
    expect(readHolder(file)).toEqual({ run: 'second00', pid: process.pid });
    releaseRunLock({ run: 'second00', file });
    expect(existsSync(file)).toBe(false);
  });

  test("a dead run's lock is taken over at once", () => {
    const file = lockFile();
    const dead = Bun.spawnSync(['true']).pid;
    writeFileSync(file, `run=dead0000 pid=${dead} since=x\n`);
    expect(tryRunLock({ run: 'next0000', file })).toBeUndefined();
    expect(readHolder(file)?.run).toBe('next0000');
  });

  test("of runs taking over a dead run's lock at once, exactly one wins", async () => {
    const file = lockFile();
    const dead = Bun.spawnSync(['true']).pid;
    writeFileSync(file, `run=dead0000 pid=${dead} since=x\n`);
    const racers = Array.from({ length: RACERS }, (_, at) =>
      Bun.spawn(
        [
          'bun',
          path.join(import.meta.dir, 'run-lock-racer.fixture.ts'),
          file,
          `run${at}`,
        ],
        { cwd: path.join(import.meta.dir, '..'), stdout: 'pipe' },
      ),
    );
    const outcomes = await Promise.all(
      racers.map(async (racer) =>
        (await new Response(racer.stdout).text()).trim(),
      ),
    );
    expect(outcomes.filter((outcome) => outcome === 'won')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome === 'lost')).toHaveLength(
      RACERS - 1,
    );
  }, 30_000);

  test('a takeover keeps a lock taken since it was judged dead', () => {
    const file = lockFile();
    const seen = 'run=dead0000 pid=1 since=x\n';
    writeFileSync(file, `run=live0000 pid=${process.pid} since=y\n`);
    takeOver({ file, seen });
    expect(readHolder(file)?.run).toBe('live0000');
    expect(existsSync(`${file}.takeover`)).toBe(false);
  });

  test('a takeover waits out another waiter, unless its guard is old', () => {
    const file = lockFile();
    const seen = 'run=dead0000 pid=1 since=x\n';
    writeFileSync(file, seen);
    mkdirSync(`${file}.takeover`);
    takeOver({ file, seen });
    expect(existsSync(file)).toBe(true);

    const old = Date.now() / 1000 - 60;
    utimesSync(`${file}.takeover`, old, old);
    takeOver({ file, seen });
    expect(existsSync(file)).toBe(false);
    expect(existsSync(`${file}.takeover`)).toBe(false);
  });

  test('a run releases only its own lock', () => {
    const file = lockFile();
    expect(tryRunLock({ run: 'mine0000', file })).toBeUndefined();
    expect(tryRunLock({ run: 'other000', file })).toEqual({
      run: 'mine0000',
      pid: process.pid,
    });
    releaseRunLock({ run: 'other000', file });
    expect(existsSync(file)).toBe(true);
    releaseRunLock({ run: 'mine0000', file });
    expect(existsSync(file)).toBe(false);
  });
});

describe('stale branch worktrees', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'run-alive-'));
  const runs = path.join(home, '.cache/church-comparison/runs');

  test('belong to the run named in their path', () => {
    expect(owningRun({ worktree: `${runs}/ab12cd34/branch`, home })).toBe(
      'ab12cd34',
    );
    expect(
      owningRun({ worktree: path.join(home, 'church'), home }),
    ).toBeUndefined();
  });

  test("are kept while the machine's harness.lock names their run", () => {
    expect(runAlive({ run: 'ab12cd34', home })).toBe(false);
    mkdirSync(path.dirname(path.join(home, HARNESS_LOCK)), { recursive: true });
    writeFileSync(path.join(home, HARNESS_LOCK), 'run=ab12cd34 since=x\n');
    expect(runAlive({ run: 'ab12cd34', home })).toBe(true);
    expect(runAlive({ run: 'ab12cd3', home })).toBe(false);
    expect(runAlive({ run: 'ff00ff00', home })).toBe(false);
  });
});
