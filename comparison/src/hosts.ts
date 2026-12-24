/**
 * The machines a comparison run spreads over (#1562). The queue runs on the
 * coordinator PC; the others are reached over ssh in a login shell. Caps are
 * the owner's run rules: the PC takes a unit below 70% CPU and 80% memory,
 * the laptop and homelab below 80% of both. Load is the only work limit: no
 * machine has a fixed number of units (see `admit` in capacity.ts).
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
  /** Processes that keep this machine from taking a unit while they run. */
  blockers?: Blocker[];
  /** Where this machine keeps its harness, baseline and run directories. */
  root?: string;
}

export const DEFAULT_ROOT = '~/.cache/church-comparison';

/** Most journeys at once on the homelab's shared Postgres, across machines:
 * only machines without Docker fall back to it (databases.ts). */
export const SHARED_POSTGRES_JOURNEY_LIMIT = 4;

/**
 * Most units at once on a machine of `cores`: a guard against probe lag (the
 * 1-minute load average trails a burst of starts), never the work limit.
 */
export function safetyCeiling({ cores }: { cores: number }) {
  return Math.max(1, Math.floor(cores / 2));
}

const VALIDATE_GATE: Blocker = {
  name: 'validate gate',
  pattern: '[t]ooling/validation/(affected|validate)\\.ts',
};

/** The homelab's Dokploy compose of the `modules` environment (church-modules). */
export const MODULES_COMPOSE = 'compose-synthesize-haptic-capacitor-29it3i';

// Confirmed 2026-12-12 on the homelab (Dokploy v0.30.7, church-modules'
// deployment logs and Dokploy's own code): a deploy runs, in the Dokploy
// container, `env -i PATH="$PATH" docker compose -p <app> --env-file .env
// -f docker-compose.yml up -d --build --remove-orphans`, pulling prebuilt
// images (it builds none). The host's pgrep sees that docker CLI and the
// compose plugin it starts (`docker-compose compose -p <app> … up …`).
export const MODULES_DEPLOY: Blocker = {
  name: 'modules deploy',
  pattern: `[d]ocker.*compose -p ${MODULES_COMPOSE} .*up( |$)`,
};

export const HOSTS: HostConfig[] = [
  { name: 'pc', caps: { cpu: 0.7, memory: 0.8 } },
  {
    name: 'laptop',
    ssh: 'tiago@tiago-note',
    shell: 'zsh',
    caps: { cpu: 0.8, memory: 0.8 },
  },
  {
    name: 'homelab',
    ssh: 'homelab',
    caps: { cpu: 0.8, memory: 0.8 },
    blockers: [VALIDATE_GATE, MODULES_DEPLOY],
  },
];

/**
 * The machines `--hosts` names (all without it). The one `run.ts` runs on has
 * no `ssh` and must be among them: the report reads both sides from its disk.
 */
export function selectHosts(names?: string[]) {
  const hosts = names
    ? HOSTS.filter((host) => names.includes(host.name))
    : HOSTS;
  if (!hosts.some((host) => !host.ssh)) {
    throw new Error(
      `--hosts ${names?.join(',')} leaves out the machine run.ts runs on; to run on one machine, start it on that machine with --hosts pc`,
    );
  }
  return hosts;
}
