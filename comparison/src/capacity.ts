import type { Blocker, HostConfig } from '@/hosts';

/**
 * The capacity probe the queue runs on a machine before each unit, and the
 * rules that decide whether that machine may take the unit now.
 */

export interface Probe {
  cpu: number;
  memory: number;
  /** Names of the blockers found running. */
  busy: string[];
}

export type UnitKind = 'screens' | 'journey';

/** One shell script: load, cores, memory, then one `busy:` line per blocker running. */
export function probeScript({ blockers = [] }: { blockers?: Blocker[] }) {
  const checks = blockers.map(
    ({ name, pattern }) =>
      `pgrep -f -- '${pattern.replaceAll("'", `'\\''`)}' >/dev/null && echo 'busy:${name}'`,
  );
  return [
    'cat /proc/loadavg',
    'nproc',
    "grep -E '^(MemTotal|MemAvailable):' /proc/meminfo",
    ...checks,
    'echo busy:',
  ].join('\n');
}

export function parseProbe({ output }: { output: string }): Probe {
  const lines = output.trim().split('\n');
  const average = Number(lines[0]?.split(' ')[0]);
  const cores = Number(lines[1]);
  const total = Number(output.match(/^MemTotal:\s+(\d+)/m)?.[1]);
  const available = Number(output.match(/^MemAvailable:\s+(\d+)/m)?.[1]);
  if (![average, cores, total, available].every(Number.isFinite) || !cores) {
    throw new Error(`unreadable capacity probe: ${output.slice(0, 200)}`);
  }
  const busy = lines
    .filter((line) => line.startsWith('busy:') && line.length > 5)
    .map((line) => line.slice(5));
  return { cpu: average / cores, memory: (total - available) / total, busy };
}

export interface AdmitInput {
  host: HostConfig;
  probe: Probe;
  kind: UnitKind;
  /** Units running on this host now. */
  hostRunning: number;
  /** Journeys running against the shared Postgres now, on every host. */
  journeysRunning: number;
  journeyLimit: number;
}

export type Admission = { ok: true } | { ok: false; reason: string };

export function admit(input: AdmitInput): Admission {
  const { host, probe } = input;
  if (input.hostRunning >= host.slots) {
    return { ok: false, reason: `all ${host.slots} slots in use` };
  }
  if (input.kind === 'journey' && input.journeysRunning >= input.journeyLimit) {
    return { ok: false, reason: `journey limit ${input.journeyLimit} reached` };
  }
  if (probe.busy.length > 0) {
    return { ok: false, reason: `busy: ${probe.busy.join(', ')}` };
  }
  if (probe.cpu >= host.caps.cpu) {
    return { ok: false, reason: `CPU ${percent(probe.cpu)} at cap` };
  }
  if (probe.memory >= host.caps.memory) {
    return { ok: false, reason: `memory ${percent(probe.memory)} at cap` };
  }
  return { ok: true };
}

function percent(fraction: number) {
  return `${Math.round(fraction * 100)}%`;
}
