import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The machines `hosts:check` checks, from the ignored `church-hosts.json` in
 * the clone's git common directory, beside `church-shared.env`. Nothing in
 * the repository names a machine; `church-hosts.example.json` beside this
 * file documents the shape.
 */

export const HOSTS_FILE = 'church-hosts.json';
export const LOCAL_NAME = 'this machine';

export type ServicesMode = 'local' | 'tunnel';

/** Facts shared by this machine and the machines reached over ssh. */
interface MachineFacts {
  name: string;
  services: ServicesMode;
  /** The tunnelled PostgreSQL port, in tunnel mode. */
  tunnelPostgresPort?: number;
  workerCap: number;
}

export interface LocalMachine extends MachineFacts {
  kind: 'local';
  /** This clone's primary checkout. */
  clonePath: string;
}

export interface RemoteMachine extends MachineFacts {
  kind: 'remote';
  /** An ssh destination (`user@host`, or a `Host` from the ssh config). */
  ssh: string;
  /** Absolute, or `~/` for the remote user's home. */
  clonePath: string;
}

export type Machine = LocalMachine | RemoteMachine;

export class HostsConfigError extends Error {}

interface RefuseInput {
  field: string;
  problem: string;
}

function refuse({ field, problem }: RefuseInput): never {
  throw new HostsConfigError(`${field} ${problem}`);
}

interface FieldInput {
  entry: Record<string, unknown>;
  path: string;
  key: string;
}

function text({ entry, path, key }: FieldInput): string {
  const value = entry[key];
  if (typeof value !== 'string' || value.trim() === '') {
    refuse({ field: `${path}.${key}`, problem: 'must be a non-empty string' });
  }
  return value;
}

function positiveInteger({ entry, path, key }: FieldInput): number {
  const value = entry[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    refuse({ field: `${path}.${key}`, problem: 'must be a positive integer' });
  }
  return value;
}

interface ObjectInput {
  value: unknown;
  path: string;
}

function object({ value, path }: ObjectInput): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    refuse({ field: path, problem: 'must be an object' });
  }
  return value as Record<string, unknown>;
}

interface KeysInput {
  entry: Record<string, unknown>;
  path: string;
  allowed: string[];
}

function onlyKnownKeys({ entry, path, allowed }: KeysInput): void {
  const unknown = Object.keys(entry).find((key) => !allowed.includes(key));
  if (unknown !== undefined) {
    refuse({ field: `${path}.${unknown}`, problem: 'is not a known field' });
  }
}

interface FactsInput {
  entry: Record<string, unknown>;
  path: string;
  name: string;
}

function facts({ entry, path, name }: FactsInput): MachineFacts {
  const services = entry.services;
  if (services !== 'local' && services !== 'tunnel') {
    refuse({
      field: `${path}.services`,
      problem: 'must be "local" or "tunnel"',
    });
  }
  const workerCap = positiveInteger({ entry, path, key: 'workerCap' });
  if (services === 'local') {
    if (entry.tunnelPostgresPort !== undefined) {
      refuse({
        field: `${path}.tunnelPostgresPort`,
        problem: 'is only allowed with "services": "tunnel"',
      });
    }
    return { name, services, workerCap };
  }
  const port = positiveInteger({ entry, path, key: 'tunnelPostgresPort' });
  if (port > 65535) {
    refuse({
      field: `${path}.tunnelPostgresPort`,
      problem: 'must be a port number',
    });
  }
  return { name, services, tunnelPostgresPort: port, workerCap };
}

const LOCAL_KEYS = ['name', 'services', 'tunnelPostgresPort', 'workerCap'];
const REMOTE_KEYS = [...LOCAL_KEYS, 'ssh', 'clonePath'];

interface ParseInput {
  content: unknown;
  /** This clone's primary checkout, checked as this machine. */
  localClonePath: string;
}

export function parseHosts({ content, localClonePath }: ParseInput): Machine[] {
  const root = object({ value: content, path: 'hosts file' });
  onlyKnownKeys({
    entry: root,
    path: 'hosts file',
    allowed: ['local', 'machines'],
  });

  let local: LocalMachine = {
    kind: 'local',
    name: LOCAL_NAME,
    clonePath: localClonePath,
    services: 'local',
    workerCap: 1,
  };
  if (root.local !== undefined) {
    const entry = object({ value: root.local, path: 'local' });
    onlyKnownKeys({ entry, path: 'local', allowed: LOCAL_KEYS });
    const name = text({ entry, path: 'local', key: 'name' });
    local = {
      kind: 'local',
      clonePath: localClonePath,
      ...facts({ entry, path: 'local', name }),
    };
  }

  const list = root.machines ?? [];
  if (!Array.isArray(list))
    refuse({ field: 'machines', problem: 'must be an array' });
  const names = new Set([local.name]);
  const remotes = list.map((value, index): RemoteMachine => {
    const path = `machines[${index}]`;
    const entry = object({ value, path });
    onlyKnownKeys({ entry, path, allowed: REMOTE_KEYS });
    const name = text({ entry, path, key: 'name' });
    if (names.has(name)) {
      refuse({ field: `${path}.name`, problem: `repeats the name "${name}"` });
    }
    names.add(name);
    const ssh = text({ entry, path, key: 'ssh' });
    if (ssh.startsWith('-') || /\s/.test(ssh)) {
      refuse({ field: `${path}.ssh`, problem: 'must be one ssh destination' });
    }
    const clonePath = text({ entry, path, key: 'clonePath' });
    if (!clonePath.startsWith('/') && !clonePath.startsWith('~/')) {
      refuse({
        field: `${path}.clonePath`,
        problem: 'must be absolute or start with ~/',
      });
    }
    return { kind: 'remote', ssh, clonePath, ...facts({ entry, path, name }) };
  });
  return [local, ...remotes];
}

interface ReadInput {
  commonDir: string;
  localClonePath: string;
}

export interface HostsRead {
  path: string;
  /** False when there is no hosts file: only this machine is checked. */
  found: boolean;
  machines: Machine[];
}

/** Reads and validates the hosts file; throws HostsConfigError naming the field. */
export function readHosts({ commonDir, localClonePath }: ReadInput): HostsRead {
  const path = join(commonDir, HOSTS_FILE);
  if (!existsSync(path)) {
    return {
      path,
      found: false,
      machines: parseHosts({ content: {}, localClonePath }),
    };
  }
  let content: unknown;
  try {
    content = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new HostsConfigError(`is not valid JSON: ${reason}`);
  }
  return {
    path,
    found: true,
    machines: parseHosts({ content, localClonePath }),
  };
}
