import { describe, expect, test } from 'bun:test';
import { hostCommand, type RunPlan, sshHost } from '@/distribute';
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
