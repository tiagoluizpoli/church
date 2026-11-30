import { createHash } from 'node:crypto';

/**
 * Shared mode (ADR-0018): a machine whose machine-shared values set
 * `CHURCH_SERVICES_HOST` uses that host's PostgreSQL, storage and SMTP, and
 * every name built from its worktree identity carries its `CHURCH_MACHINE`
 * slug, so the same branch on two machines never shares a database or bucket.
 * This is the one place that prefix is applied; without a host, nothing is.
 */

export const SERVICES_HOST_VARIABLE = 'CHURCH_SERVICES_HOST';
export const MACHINE_VARIABLE = 'CHURCH_MACHINE';

// No underscore or hyphen, so `<slug>_` is an unambiguous name prefix.
const MACHINE_SLUG = /^[a-z0-9]{1,16}$/;
// A DNS name with at least one dot: the full Tailscale name, never an IP or
// the short name (which on the homelab itself resolves to 127.0.1.1).
const HOST_NAME = /^(?=.*[a-z])[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// The worktree identity budget (tooling/worktree/worktree-identity.ts).
const MAX_SCOPED_LENGTH = 46;
const HASH_LENGTH = 8;
const HASH_SEPARATOR = '__';

export interface SharedServices {
  /** The services host's full DNS name. */
  host: string;
  /** This machine's slug, the prefix of every name it owns there. */
  machine: string;
}

export interface SharedServicesFromInput {
  host: string | undefined;
  machine: string | undefined;
  /** Where the values come from, named in every error. */
  source: string;
}

/** Shared mode's values; undefined (local mode) when no host is set.
 * Refuses a host without a slug, a malformed slug or a non-DNS host. */
export function sharedServicesFrom(
  input: SharedServicesFromInput,
): SharedServices | undefined {
  const { host, machine, source } = input;
  if (!host) return undefined;

  if (!HOST_NAME.test(host)) {
    throw new Error(
      `${source} sets ${SERVICES_HOST_VARIABLE} to "${host}", which is not a full host name. Use the services host's full Tailscale name (e.g. lunalabs-local.taild1f914.ts.net), then rerun.`,
    );
  }
  if (!machine) {
    throw new Error(
      `${source} sets ${SERVICES_HOST_VARIABLE} but not ${MACHINE_VARIABLE}. Add this machine's slug (e.g. ${MACHINE_VARIABLE}=laptop), then rerun.`,
    );
  }
  if (!MACHINE_SLUG.test(machine)) {
    throw new Error(
      `${source} sets ${MACHINE_VARIABLE} to "${machine}"; use 1-16 lowercase letters and digits, then rerun.`,
    );
  }

  return { host, machine };
}

/** Shared mode as declared to this process (copied into `.env.local` from
 * the machine-shared values, forwarded by Varlock). */
export function declaredSharedServices(): SharedServices | undefined {
  return sharedServicesFrom({
    host: process.env[SERVICES_HOST_VARIABLE] || undefined,
    machine: process.env[MACHINE_VARIABLE] || undefined,
    source: 'The environment',
  });
}

export interface MachineIdentityPrefixInput {
  machine: string;
}

/** What every machine-scoped identity starts with: database names start
 * `church_<prefix>`, bucket names `church-<prefix, hyphenated>`. */
export function machineIdentityPrefix(
  input: MachineIdentityPrefixInput,
): string {
  return `${input.machine}_`;
}

export interface MachineScopedWorktreeInput {
  worktree: string;
  services: SharedServices | undefined;
}

/** The identity names are built from: the worktree identity itself in local
 * mode, `<slug>_<identity>` in shared mode, hashed like a long identity when
 * that exceeds the identity budget. */
export function machineScopedWorktree(
  input: MachineScopedWorktreeInput,
): string {
  if (!input.services) return input.worktree;

  const scoped = `${machineIdentityPrefix(input.services)}${input.worktree}`;
  if (scoped.length <= MAX_SCOPED_LENGTH) return scoped;

  const hash = createHash('sha256')
    .update(scoped)
    .digest('hex')
    .slice(0, HASH_LENGTH);
  const kept = scoped
    .slice(0, MAX_SCOPED_LENGTH - HASH_SEPARATOR.length - HASH_LENGTH)
    .replace(/_+$/, '');

  return `${kept}${HASH_SEPARATOR}${hash}`;
}

export interface DeclaredScopedWorktreeInput {
  worktree: string;
}

/** `machineScopedWorktree` for this process's declared mode. */
export function declaredScopedWorktree(
  input: DeclaredScopedWorktreeInput,
): string {
  return machineScopedWorktree({
    worktree: input.worktree,
    services: declaredSharedServices(),
  });
}

const MACHINE_MARK_PREFIX = 'church-machine:';

export interface MachineMarkInput {
  machine: string;
}

/** The `COMMENT ON DATABASE` text shared-mode bootstrap marks each database
 * it creates with, so cleanup on any mode can tell a machine's databases from
 * a look-alike name. Refuses a malformed slug, so the mark is safe to inline. */
export function machineMark(input: MachineMarkInput): string {
  if (!MACHINE_SLUG.test(input.machine)) {
    throw new Error(
      `"${input.machine}" is not a machine slug; use 1-16 lowercase letters and digits.`,
    );
  }
  return `${MACHINE_MARK_PREFIX}${input.machine}`;
}

export interface MarkedMachineInput {
  comment: string | null | undefined;
}

/** The machine a database comment marks; undefined for any other comment. */
export function markedMachine(input: MarkedMachineInput): string | undefined {
  const { comment } = input;
  if (!comment?.startsWith(MACHINE_MARK_PREFIX)) return undefined;
  return comment.slice(MACHINE_MARK_PREFIX.length);
}
