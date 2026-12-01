import { createHash } from 'node:crypto';

/**
 * Shared mode (ADR-0018): a machine whose machine-shared values set
 * `CHURCH_SHARED_DATABASE_URL` uses the database server, storage and SMTP
 * those values name, and every name built from its worktree identity carries
 * its `CHURCH_MACHINE` slug, so the same branch on two machines never shares
 * a database or bucket. This is the one place that prefix is applied;
 * without a shared database URL, nothing is.
 */

export const MACHINE_VARIABLE = 'CHURCH_MACHINE';
/** The switch: shared mode is on when this is set. */
export const SHARED_DATABASE_URL_VARIABLE = 'CHURCH_SHARED_DATABASE_URL';
const S3_ENDPOINT_VARIABLE = 'CHURCH_SHARED_S3_ENDPOINT';
const S3_ACCESS_KEY_ID_VARIABLE = 'CHURCH_SHARED_S3_ACCESS_KEY_ID';
const S3_SECRET_ACCESS_KEY_VARIABLE = 'CHURCH_SHARED_S3_SECRET_ACCESS_KEY';
const SMTP_HOST_VARIABLE = 'CHURCH_SHARED_SMTP_HOST';
const SMTP_PORT_VARIABLE = 'CHURCH_SHARED_SMTP_PORT';

/** Every value shared mode reads, the switch first. */
export const SHARED_SERVICE_VARIABLES = [
  SHARED_DATABASE_URL_VARIABLE,
  MACHINE_VARIABLE,
  S3_ENDPOINT_VARIABLE,
  S3_ACCESS_KEY_ID_VARIABLE,
  S3_SECRET_ACCESS_KEY_VARIABLE,
  SMTP_HOST_VARIABLE,
  SMTP_PORT_VARIABLE,
] as const;

export type SharedServiceVariable = (typeof SHARED_SERVICE_VARIABLES)[number];

// No underscore or hyphen, so `<slug>_` is an unambiguous name prefix.
const MACHINE_SLUG = /^[a-z0-9]{1,16}$/;
const DATABASE_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const STORAGE_PROTOCOLS = new Set(['http:', 'https:']);
const MAX_PORT = 65_535;
// The worktree identity budget (tooling/worktree/worktree-identity.ts).
const MAX_SCOPED_LENGTH = 46;
const HASH_LENGTH = 8;
const HASH_SEPARATOR = '__';

/** The machine whose prefix scopes names: all prefixing and cleanup need. */
export interface MachineScope {
  /** This machine's slug, the prefix of every name it owns there. */
  machine: string;
}

export interface SharedStorage {
  /** `http(s)://host[:port]`, no trailing slash. */
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface SharedSmtp {
  host: string;
  port: number;
}

export interface SharedServices extends MachineScope {
  /** The PostgreSQL server (user, password, host, port), no database name. */
  databaseServerUrl: string;
  storage: SharedStorage;
  smtp: SharedSmtp;
}

export interface SharedServicesFromInput {
  /** The shared-mode values as written; empty counts as unset. */
  values: Partial<Record<SharedServiceVariable, string>>;
  /** Where the values come from, named in every error. */
  source: string;
}

interface ValueProblemInput {
  source: string;
  variable: string;
  /** What the value must be. Never the value: it may hold a secret. */
  expected: string;
}

function invalidValue(input: ValueProblemInput): Error {
  return new Error(
    `${input.source} sets ${input.variable} to a value that is not ${input.expected}. Fix it, then rerun.`,
  );
}

interface UrlInput {
  value: string;
}

function parsedUrl(input: UrlInput): URL | undefined {
  try {
    return new URL(input.value);
  } catch {
    return undefined;
  }
}

function hasNoPath(url: URL): boolean {
  return (url.pathname === '' || url.pathname === '/') && !url.search;
}

interface SourcedValueInput {
  value: string;
  source: string;
}

function databaseServerUrlFrom(input: SourcedValueInput): string {
  const url = parsedUrl(input);
  if (
    !url ||
    !DATABASE_PROTOCOLS.has(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !hasNoPath(url)
  ) {
    throw invalidValue({
      source: input.source,
      variable: SHARED_DATABASE_URL_VARIABLE,
      expected:
        'a PostgreSQL server URL without a database name (postgresql://<user>:<password>@<host>:<port>)',
    });
  }
  return input.value.replace(/\/$/, '');
}

function storageEndpointFrom(input: SourcedValueInput): string {
  const url = parsedUrl(input);
  if (!url || !STORAGE_PROTOCOLS.has(url.protocol) || !hasNoPath(url)) {
    throw invalidValue({
      source: input.source,
      variable: S3_ENDPOINT_VARIABLE,
      expected: 'an http(s) endpoint without a path (https://<host>[:<port>])',
    });
  }
  return url.origin;
}

function smtpPortFrom(input: SourcedValueInput): number {
  const port = Number(input.value);
  if (!Number.isInteger(port) || port < 1 || port > MAX_PORT) {
    throw invalidValue({
      source: input.source,
      variable: SMTP_PORT_VARIABLE,
      expected: 'a port (1-65535)',
    });
  }
  return port;
}

export interface MachineSlugInput {
  machine: string;
  source: string;
}

/** Refuses a malformed slug, naming where it came from. */
export function assertMachineSlug(input: MachineSlugInput): void {
  if (!MACHINE_SLUG.test(input.machine)) {
    throw new Error(
      `${input.source} sets ${MACHINE_VARIABLE} to "${input.machine}"; use 1-16 lowercase letters and digits, then rerun.`,
    );
  }
}

/** Shared mode's values; undefined (local mode) when no shared database URL
 * is set. Every other value is then required, and a missing or malformed one
 * fails, naming it (never echoing a secret). */
export function sharedServicesFrom(
  input: SharedServicesFromInput,
): SharedServices | undefined {
  const { source } = input;
  const value = (variable: SharedServiceVariable): string =>
    input.values[variable] ?? '';
  const databaseUrl = value(SHARED_DATABASE_URL_VARIABLE);
  if (!databaseUrl) return undefined;

  const missing = SHARED_SERVICE_VARIABLES.filter(
    (variable) => !value(variable),
  );
  if (missing.length > 0) {
    throw new Error(
      `${source} sets ${SHARED_DATABASE_URL_VARIABLE} but not ${missing.join(', ')}. Shared mode needs every one of them (docs/agents/tooling.md, "Shared services"); add ${missing.length === 1 ? 'it' : 'them'}, then rerun.`,
    );
  }

  const machine = value(MACHINE_VARIABLE);
  assertMachineSlug({ machine, source });

  return {
    machine,
    databaseServerUrl: databaseServerUrlFrom({ value: databaseUrl, source }),
    storage: {
      endpoint: storageEndpointFrom({
        value: value(S3_ENDPOINT_VARIABLE),
        source,
      }),
      accessKeyId: value(S3_ACCESS_KEY_ID_VARIABLE),
      secretAccessKey: value(S3_SECRET_ACCESS_KEY_VARIABLE),
    },
    smtp: {
      host: value(SMTP_HOST_VARIABLE),
      port: smtpPortFrom({ value: value(SMTP_PORT_VARIABLE), source }),
    },
  };
}

/** Shared mode as declared to this process (copied into `.env.local` from
 * the machine-shared values, forwarded by Varlock). */
export function declaredSharedServices(): SharedServices | undefined {
  const values = Object.fromEntries(
    SHARED_SERVICE_VARIABLES.map((variable) => [
      variable,
      process.env[variable],
    ]),
  );
  return sharedServicesFrom({ values, source: 'The environment' });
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
  services: MachineScope | undefined;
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
