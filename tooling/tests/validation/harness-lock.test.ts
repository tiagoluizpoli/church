import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { waitForHarnessLock } from '../../validation/harness-lock';

let root: string;
let lockPath: string;
let harnessDir: string;
let procDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'harness-lock-'));
  lockPath = join(root, 'state', 'harness.lock');
  harnessDir = join(root, 'cache', 'church-comparison');
  procDir = join(root, 'proc');
  mkdirSync(join(root, 'state'), { recursive: true });
  mkdirSync(join(harnessDir, 'baseline', 'apps', 'server'), {
    recursive: true,
  });
  mkdirSync(procDir);
});
afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

/** Linux never hands out a pid this high, so a fake entry is never our own. */
const PID_MAX_LIMIT = 4_194_304;

/** A stand-in /proc entry: its command line and working directory. */
const fakeProcess = ({
  argv,
  cwd,
  pid,
}: {
  argv: string[];
  cwd: string;
  pid: number;
}) => {
  const entry = join(procDir, String(PID_MAX_LIMIT + pid));
  mkdirSync(entry);
  writeFileSync(join(entry, 'cmdline'), `${argv.join('\0')}\0`);
  symlinkSync(cwd, join(entry, 'cwd'));
};

const lockHeld = () =>
  writeFileSync(lockPath, 'run=504a3c99 since=2026-12-11T00:00:00-03:00\n');

const wait = (
  overrides: Partial<Parameters<typeof waitForHarnessLock>[0]> = {},
) =>
  waitForHarnessLock({
    harnessDir,
    lockPath,
    pollMs: 20,
    procDir,
    timeoutMs: 2_000,
    ...overrides,
  });

describe('harness lock', () => {
  it('goes ahead at once when no harness run holds this machine', async () => {
    const lines: string[] = [];
    const result = await wait({ onWait: (line) => lines.push(line) });
    expect(result.waitedMs).toBeLessThan(200);
    expect(lines).toEqual([]);
  });

  it('ignores a lock no harness process is left for', async () => {
    lockHeld();
    fakeProcess({ argv: ['bun', 'run', 'dev'], cwd: root, pid: 4242 });
    fakeProcess({
      argv: ['zsh', '-c', `ls ${harnessDir}; grep comparison/src/run.ts x`],
      cwd: root,
      pid: 4247,
    });
    const lines: string[] = [];
    const result = await wait({ onWait: (line) => lines.push(line) });
    expect(result.waitedMs).toBeLessThan(200);
    expect(lines).toEqual([
      `Ignoring the stale comparison harness lock ${lockPath} (run=504a3c99): no harness process runs here.`,
    ]);
  });

  it('waits while a harness side serves from its worktree, then goes ahead once the lock is gone', async () => {
    lockHeld();
    fakeProcess({
      argv: ['node', '--import', 'tsx/esm', 'src/main/server.ts'],
      cwd: join(harnessDir, 'baseline', 'apps', 'server'),
      pid: 4243,
    });
    const lines: string[] = [];
    const pending = wait({ onWait: (line) => lines.push(line) });
    await Bun.sleep(150);
    rmSync(lockPath);
    const result = await pending;
    expect(result.waitedMs).toBeGreaterThanOrEqual(150);
    expect(lines[0]).toBe(
      `⏳ Waiting for the comparison harness: run=504a3c99 holds this machine (${lockPath}); harness units take priority over gates.`,
    );
  });

  it('counts a harness script started from anywhere, but not the PR watcher', async () => {
    lockHeld();
    fakeProcess({
      argv: ['bun', 'comparison/src/watch-pr.ts', '--pr', '7'],
      cwd: harnessDir,
      pid: 4244,
    });
    const lines: string[] = [];
    await wait({ onWait: (line) => lines.push(line) });
    expect(lines[0]).toStartWith('Ignoring the stale');

    fakeProcess({
      argv: ['bun', 'comparison/src/run.ts', '--ref', 'abc'],
      cwd: root,
      pid: 4245,
    });
    const pending = wait({ onWait: (line) => lines.push(line) });
    await Bun.sleep(100);
    rmSync(lockPath);
    expect((await pending).waitedMs).toBeGreaterThanOrEqual(100);
  });

  it('gives up after the timeout with the holder named', async () => {
    lockHeld();
    fakeProcess({
      argv: ['bun', 'comparison/src/run-unit.ts', '--lane', 'screens'],
      cwd: join(harnessDir, 'baseline'),
      pid: 4246,
    });
    await expect(wait({ onWait: () => {}, timeoutMs: 100 })).rejects.toThrow(
      `Gave up waiting for the comparison harness (run=504a3c99, ${lockPath})`,
    );
  });
});
