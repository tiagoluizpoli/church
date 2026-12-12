import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { claimSlot, poolPorts, startOnFreePort } from '@/pool';

describe('warm pool slots', () => {
  test('each journey claims its own slot, up to the pool size', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pool-'));
    const first = claimSlot({ dir, size: 2 });
    const second = claimSlot({ dir, size: 2 });
    expect([first.slot, second.slot]).toEqual([1, 2]);
    expect(() => claimSlot({ dir, size: 2 })).toThrow(
      'all 2 pool slots in use',
    );

    first.release();
    expect(claimSlot({ dir, size: 2 }).slot).toBe(1);
  });

  test('a killed journey’s slot is free again', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pool-'));
    const gone = Bun.spawn(['true']);
    await gone.exited;
    writeFileSync(
      path.join(dir, 'slot-1.claim'),
      `run=slot-1 pid=${gone.pid} since=x\n`,
    );
    expect(claimSlot({ dir, size: 1 }).slot).toBe(1);
  });
});

/** A pid no process has: above Linux's pid_max. */
const DEAD_PID = 4_194_305;

describe('warm pool ports', () => {
  test("a live member's port is taken, a dead one's is not", () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pool-ports-'));
    const member = (name: string, pid: number, port: number) =>
      writeFileSync(path.join(dir, name), JSON.stringify({ pid, port }));
    member('slot-1-baseline.json', process.pid, 41001);
    member('slot-2-baseline.json', DEAD_PID, 41002);
    expect([...poolPorts({ dir })]).toEqual([41001]);
  });

  test('two slots starting at once never get the same port', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pool-ports-'));
    // The OS calls 41001 free twice in a row, as it can between a bind's release and its use.
    const offers = [41001, 41001, 41001, 41002];
    const probe = async () => offers.shift() ?? 0;
    const start = (slot: number) =>
      startOnFreePort({
        dir,
        file: path.join(dir, `slot-${slot}-baseline.json`),
        start: () => process.pid,
        probe,
      });
    const ports = await Promise.all([start(1), start(2)]);
    expect(ports.toSorted()).toEqual([41001, 41002]);
    const written = JSON.parse(
      readFileSync(path.join(dir, 'slot-2-baseline.json'), 'utf8'),
    );
    expect(written).toEqual({ pid: process.pid, port: ports[1] });
  });
});
