import { describe, expect, test } from 'bun:test';
import { selectHosts } from '@/hosts';

describe('selectHosts', () => {
  test('refuses a selection without the machine run.ts runs on', () => {
    for (const names of [['homelab'], ['laptop', 'homelab'], ['nowhere']]) {
      expect(() => selectHosts(names)).toThrow(
        'start it on that machine with --hosts pc',
      );
    }
  });

  test('keeps that machine first', () => {
    expect(selectHosts(['homelab', 'pc']).map((host) => host.name)).toEqual([
      'pc',
      'homelab',
    ]);
    expect(selectHosts()).toHaveLength(3);
  });
});
