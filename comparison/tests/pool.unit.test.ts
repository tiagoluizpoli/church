import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import { claimSlot } from '@/pool';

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
