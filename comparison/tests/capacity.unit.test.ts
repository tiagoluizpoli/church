import { describe, expect, test } from 'bun:test';
import { admit, parseProbe } from '@/capacity';
import type { HostConfig } from '@/hosts';

const PROBE_OUTPUT = `2.80 1.20 1.00 1/1830 3871568
8
MemTotal:       16000000 kB
MemAvailable:    4000000 kB
busy:
`;

const pc: HostConfig = {
  name: 'pc',
  caps: { cpu: 0.7, memory: 0.8 },
  slots: 2,
};

const idle = { cpu: 0.1, memory: 0.1, busy: [] };

describe('parseProbe', () => {
  test('reads 1-minute load per core and used memory', () => {
    expect(parseProbe({ output: PROBE_OUTPUT })).toEqual({
      cpu: 0.35,
      memory: 0.75,
      busy: [],
    });
  });

  test('names the blocking processes it found', () => {
    const output = PROBE_OUTPUT.replace(
      'busy:',
      'busy:validate gate\nbusy:modules deploy',
    );
    expect(parseProbe({ output }).busy).toEqual([
      'validate gate',
      'modules deploy',
    ]);
  });

  test('refuses output it cannot read', () => {
    expect(() => parseProbe({ output: 'bash: nproc: not found' })).toThrow();
  });
});

describe('admit', () => {
  const free = { hostRunning: 0, journeysRunning: 0, journeyLimit: 4 };

  test('takes a unit while under both caps', () => {
    expect(admit({ host: pc, probe: idle, kind: 'screens', ...free })).toEqual({
      ok: true,
    });
  });

  test('refuses at the CPU cap', () => {
    const probe = { ...idle, cpu: 0.7 };
    expect(admit({ host: pc, probe, kind: 'screens', ...free }).ok).toBe(false);
  });

  test('refuses at the memory cap', () => {
    const probe = { ...idle, memory: 0.8 };
    expect(admit({ host: pc, probe, kind: 'screens', ...free }).ok).toBe(false);
  });

  test('a laptop at 75% CPU still takes work under its 80% cap', () => {
    const laptop = { ...pc, name: 'laptop', caps: { cpu: 0.8, memory: 0.8 } };
    const probe = { ...idle, cpu: 0.75 };
    expect(admit({ host: laptop, probe, kind: 'screens', ...free }).ok).toBe(
      true,
    );
  });

  test('refuses past the host slots', () => {
    const result = admit({
      host: { ...pc, slots: 1 },
      probe: idle,
      kind: 'screens',
      ...free,
      hostRunning: 1,
    });
    expect(result.ok).toBe(false);
  });

  test('refuses while a blocking process runs there', () => {
    const probe = { ...idle, busy: ['validate gate'] };
    const result = admit({ host: pc, probe, kind: 'screens', ...free });
    expect(result).toEqual({ ok: false, reason: 'busy: validate gate' });
  });

  test('a journey waits at the shared-Postgres limit; a screens unit does not', () => {
    const full = { ...free, journeysRunning: 4 };
    expect(admit({ host: pc, probe: idle, kind: 'journey', ...full }).ok).toBe(
      false,
    );
    expect(admit({ host: pc, probe: idle, kind: 'screens', ...full }).ok).toBe(
      true,
    );
  });
});
