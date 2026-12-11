import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  cancelRun,
  claimRun,
  finishRun,
  type Processes,
  readRecord,
} from '@/pr-runs';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

/** Processes that live until signalled; `stubborn` ones ignore SIGTERM. */
function fakeProcesses(alive: number[], stubborn: number[] = []) {
  const living = new Set(alive);
  const signals: string[] = [];
  const processes: Processes = {
    isAlive: (pid) => living.has(pid),
    signal: (pid, signal) => {
      signals.push(`${signal} ${pid}`);
      if (signal === 'SIGKILL' || !stubborn.includes(pid)) living.delete(pid);
    },
    sleep: async () => {},
  };
  return { processes, signals };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'pr-runs-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('claimRun', () => {
  test('the first run for a PR claims it and is recorded', async () => {
    const { processes } = fakeProcesses([100]);
    const result = await claimRun({
      dir,
      pr: 7,
      commit: NEW,
      pid: 100,
      processes,
    });
    expect(result).toEqual({ claimed: true });
    expect(readRecord({ dir, pr: 7 })).toMatchObject({
      pr: 7,
      commit: NEW,
      pid: 100,
    });
  });

  test('a newer head commit cancels the running run and takes its place', async () => {
    const { processes, signals } = fakeProcesses([100, 200]);
    await claimRun({ dir, pr: 7, commit: OLD, pid: 100, processes });
    const result = await claimRun({
      dir,
      pr: 7,
      commit: NEW,
      pid: 200,
      processes,
    });
    expect(result.claimed).toBe(true);
    expect(result.claimed && result.cancelled?.commit).toBe(OLD);
    expect(signals).toEqual(['SIGTERM 100']);
    expect(readRecord({ dir, pr: 7 })).toMatchObject({ commit: NEW, pid: 200 });
  });

  test('a run that ignores SIGTERM is killed once the grace time is over', async () => {
    const { processes, signals } = fakeProcesses([100, 200], [100]);
    await claimRun({ dir, pr: 7, commit: OLD, pid: 100, processes });
    await claimRun({
      dir,
      pr: 7,
      commit: NEW,
      pid: 200,
      processes,
      graceMs: 50,
    });
    expect(signals).toEqual(['SIGTERM 100', 'SIGKILL 100']);
  });

  test('a second start for the commit already running is refused, not restarted', async () => {
    const { processes, signals } = fakeProcesses([100, 200]);
    await claimRun({ dir, pr: 7, commit: NEW, pid: 100, processes });
    const result = await claimRun({
      dir,
      pr: 7,
      commit: NEW,
      pid: 200,
      processes,
    });
    expect(result.claimed).toBe(false);
    expect(signals).toEqual([]);
    expect(readRecord({ dir, pr: 7 })?.pid).toBe(100);
  });

  test('a dead or finished run is replaced without a signal', async () => {
    const { processes, signals } = fakeProcesses([200]);
    await claimRun({ dir, pr: 7, commit: NEW, pid: 100, processes });
    expect(
      (await claimRun({ dir, pr: 7, commit: NEW, pid: 200, processes }))
        .claimed,
    ).toBe(true);
    finishRun({ dir, pr: 7, pid: 200, outcome: 'pass' });
    expect(
      (await claimRun({ dir, pr: 7, commit: NEW, pid: 300, processes }))
        .claimed,
    ).toBe(true);
    expect(signals).toEqual([]);
  });

  test('runs for different PRs never cancel each other', async () => {
    const { processes, signals } = fakeProcesses([100, 200]);
    await claimRun({ dir, pr: 7, commit: OLD, pid: 100, processes });
    await claimRun({ dir, pr: 8, commit: NEW, pid: 200, processes });
    expect(signals).toEqual([]);
  });
});

describe('finishRun', () => {
  test('records the outcome of its own run only', async () => {
    const { processes } = fakeProcesses([100, 200]);
    await claimRun({ dir, pr: 7, commit: OLD, pid: 100, processes });
    await claimRun({ dir, pr: 7, commit: NEW, pid: 200, processes });
    finishRun({ dir, pr: 7, pid: 100, outcome: 'cancelled' });
    expect(readRecord({ dir, pr: 7 })).toMatchObject({ pid: 200 });
    expect(readRecord({ dir, pr: 7 })?.outcome).toBeUndefined();
    finishRun({ dir, pr: 7, pid: 200, outcome: 'fail' });
    expect(readRecord({ dir, pr: 7 })).toMatchObject({
      commit: NEW,
      outcome: 'fail',
    });
  });
});

describe('cancelRun', () => {
  test('stops the running run of a PR and says which commit it was checking', async () => {
    const { processes, signals } = fakeProcesses([100]);
    await claimRun({ dir, pr: 7, commit: OLD, pid: 100, processes });
    expect((await cancelRun({ dir, pr: 7, processes }))?.commit).toBe(OLD);
    expect(signals).toEqual(['SIGTERM 100']);
    expect(await cancelRun({ dir, pr: 7, processes })).toBeUndefined();
  });
});
