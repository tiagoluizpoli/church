/**
 * The machines a comparison run spreads over (#1562). The queue runs on the
 * coordinator PC; the others are reached over ssh in a login shell. Caps are
 * the owner's run rules: the PC takes a unit below 70% CPU and 80% memory,
 * the laptop and homelab below 80% of both.
 */

export interface Caps {
  /** 1-minute load average per core, as a fraction. */
  cpu: number;
  /** (MemTotal - MemAvailable) / MemTotal. */
  memory: number;
}

export interface Blocker {
  /** What the report and the refusal reason call it. */
  name: string;
  /** An extended regex for `pgrep -f`. Start it with a bracket class
   * (`[t]ooling`) so it never matches the probing shell's own command line. */
  pattern: string;
}

export interface HostConfig {
  name: string;
  /** ssh destination; absent for the machine the queue runs on. */
  ssh?: string;
  /** Login shell for remote commands (`zsh` runs `zsh -lic`). */
  shell?: 'bash' | 'zsh';
  caps: Caps;
  /** Most units at once here. */
  slots: number;
  /** Processes that keep this machine from taking a unit while they run. */
  blockers?: Blocker[];
  /** Where this machine keeps its harness, baseline and run directories. */
  root?: string;
}

export const DEFAULT_ROOT = '~/.cache/church-comparison';

export const DEFAULT_JOURNEY_LIMIT = 4;

const VALIDATE_GATE: Blocker = {
  name: 'validate gate',
  pattern: '[t]ooling/validation/(affected|validate)\\.ts',
};

// shortcut: guessed from Dokploy's build commands; confirm against a real
// `modules` deploy once that environment exists (#1535 item 6).
const MODULES_DEPLOY: Blocker = {
  name: 'modules deploy',
  pattern: '[d]ocker.* build.*modules|[n]ixpacks build.*modules',
};

export const HOSTS: HostConfig[] = [
  { name: 'pc', caps: { cpu: 0.7, memory: 0.8 }, slots: 2 },
  {
    name: 'laptop',
    ssh: 'tiago@tiago-note',
    shell: 'zsh',
    caps: { cpu: 0.8, memory: 0.8 },
    // Measured 2026-12-10 (#1562), 16 cores / 15.3 GiB / 2 GiB swap: 3 browsers
    // peaked at 65% memory, 48% CPU; 4 at 57% memory, 63% CPU, load 5.7;
    // swap flat at 1.63 GiB, no swap-out, both times.
    slots: 4,
  },
  {
    name: 'homelab',
    ssh: 'homelab',
    caps: { cpu: 0.8, memory: 0.8 },
    // At most one shard on the homelab, which also hosts the shared Postgres.
    slots: 1,
    blockers: [VALIDATE_GATE, MODULES_DEPLOY],
  },
];
