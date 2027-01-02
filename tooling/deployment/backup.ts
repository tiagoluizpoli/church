import { parseArgs } from 'node:util';
// Not the @lunalabs/time index: only its dependency-free files, as other tooling does.
import { millisecondsBetween } from '../../libs/time/src/arithmetic';
import { type Instant, parseInstant } from '../../libs/time/src/brands';
import { now as currentInstant } from '../../libs/time/src/now';
import { DAY_MS } from '../../libs/time/src/utc-calendar';

/**
 * Operator command over Dokploy's native PostgreSQL backups (#880).
 *
 *   create --environment=<env> --database=<db>  run the environment's
 *     pre-deployment/reset backup and exit 0 only once Dokploy confirms it.
 *   check  --environment=<env> --database=<db>  verify the environment's backup
 *     configuration (production also needs its daily scheduled backup), that
 *     the scheduled pool holds its five backups and that the pre-deployment
 *     pool holds none past its 30 days.
 *
 * Retention is Dokploy's Keep latest, set to five on every pool: after each
 * successful backup Dokploy deletes all but the newest five, and a failed
 * backup deletes its own partial upload. A pre-deployment or reset backup
 * also goes after 30 days (W7, spec #1545): the destination bucket's
 * lifecycle rule expires it, and `check` refuses one that is still there a
 * day later. Each pool gets its own Dokploy backup with prefix
 * `<environment>/<pool>`, which this command verifies before anything runs.
 * See docs/operations/backups.md.
 */

// modules: develop-modules' deploy target until the #1534 landing removes it.
// pilot: Igreja da Restauração's public test site on the VPS.
const ENVIRONMENTS = [
  'development',
  'staging',
  'production',
  'modules',
  'pilot',
] as const;
type Environment = (typeof ENVIRONMENTS)[number];

type Pool = 'pre-deployment' | 'scheduled';

const RETAINED_BACKUPS_PER_POOL = 5;
/** W7: a pre-deployment or reset backup is removed once it is this old. */
const PRE_DEPLOYMENT_MAX_AGE_DAYS = 30;
/** A bucket lifecycle rule runs about once a day, so an expired backup may last a day more. */
const LIFECYCLE_GRACE_DAYS = 1;
/** Dokploy names a backup by its start: `2026-11-01T03:00:00.000Z.sql.gz`, or with dashes. */
const BACKUP_FILE_NAME =
  /^(\d{4}-\d{2}-\d{2})T(\d{2})[-:](\d{2})[-:](\d{2})[-.](\d{3})Z\.sql\.gz$/;
const MINIMUM_DOKPLOY_VERSION = [0, 30, 0];
const DAILY_CRON = /^\d{1,2} \d{1,2} \* \* \*$/;
// Dokploy runs the backup inside the request, so allow a long dump.
const BACKUP_REQUEST_TIMEOUT_MS = 30 * 60 * 1000;
const READ_REQUEST_TIMEOUT_MS = 30 * 1000;
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;

class BackupFailure extends Error {}

interface DokployBackup {
  backupId: string;
  database: string;
  prefix: string;
  schedule: string;
  enabled: boolean | null;
  keepLatestCount: number | null;
  databaseType: string;
  backupType: string;
  destinationId: string;
  postgres: DokployPostgres | null;
}

interface DokployPostgres {
  appName: string;
  serverId: string | null;
}

// One `rclone lsjson` row of backup.listBackupFiles.
interface DokployFile {
  Name: string;
  IsDir: boolean;
}

interface DokployRequest {
  path: string;
  body?: unknown;
  timeoutMs: number;
  /** Where in Dokploy the operator finds the details, e.g. a backup id. */
  reference?: string;
}

interface DokployConnection {
  url: string;
  apiKey: string;
}

interface Target {
  environment: Environment;
  database: string;
}

interface ParsedCommand extends Target {
  command: 'create' | 'check';
}

interface VerifyBackupInput {
  dokploy: Dokploy;
  backupId: string;
  target: Target;
  pool: Pool;
  /** check: list the pool and verify what it holds. */
  requireRetained: boolean;
}

class Dokploy {
  private readonly url: string;
  private readonly apiKey: string;

  constructor(connection: DokployConnection) {
    this.url = connection.url.replace(/\/+$/, '');
    this.apiKey = connection.apiKey;
  }

  async call(request: DokployRequest): Promise<unknown> {
    const { path, body, timeoutMs, reference } = request;
    const init: RequestInit = {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'x-api-key': this.apiKey, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const endpoint = path.split('?')[0];
    let response: Response;
    try {
      response = await fetch(`${this.url}/api/${path}`, init);
    } catch (error) {
      throw new BackupFailure(
        `Dokploy ${endpoint} did not answer: ${(error as Error).name}.`,
      );
    }
    const text = await response.text();
    // Dokploy's errors can carry the backup shell command and its S3 keys,
    // which no log masking knows about: never print a response body.
    const see = reference ? ` See ${reference} in Dokploy for its log.` : '';
    if (!response.ok) {
      throw new BackupFailure(
        `Dokploy ${endpoint} failed (HTTP ${response.status}); its response is not printed.${see}`,
      );
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new BackupFailure(
        `Dokploy ${endpoint} answered HTTP ${response.status} with a body that is not JSON.${see}`,
      );
    }
  }
}

function normalizePrefix(prefix: string): string {
  return prefix.trim().replace(/^\/+|\/+$/g, '');
}

// Unparsable versions count as too old, so an unknown install fails closed.
function isOlderThanMinimum(parts: number[]): boolean {
  for (const [index, minimum] of MINIMUM_DOKPLOY_VERSION.entries()) {
    const part = parts[index] ?? Number.NaN;
    if (Number.isNaN(part) || part < minimum) return true;
    if (part > minimum) return false;
  }
  return false;
}

async function verifyDokployVersion(dokploy: Dokploy): Promise<void> {
  const version = await dokploy.call({
    path: 'settings.getDokployVersion',
    timeoutMs: READ_REQUEST_TIMEOUT_MS,
  });
  const parts = String(version).replace(/^v/, '').split(/[.-]/).map(Number);
  const tooOld = isOlderThanMinimum(parts);
  if (tooOld) {
    const shown = /^v?\d+(\.\d+)*(-[\w.]{1,20})?$/.test(String(version))
      ? version
      : '(unrecognised version)';
    throw new BackupFailure(
      `Dokploy ${shown} does not clean up a failed backup's partial file; ` +
        `upgrade to ${MINIMUM_DOKPLOY_VERSION.join('.')} or later.`,
    );
  }
}

async function verifyBackup(input: VerifyBackupInput): Promise<DokployBackup> {
  const { dokploy, backupId, target, pool } = input;
  const backup = (await dokploy.call({
    path: `backup.one?backupId=${encodeURIComponent(backupId)}`,
    timeoutMs: READ_REQUEST_TIMEOUT_MS,
  })) as DokployBackup;
  const expectedPrefix = `${target.environment}/${pool}`;
  const scheduled = pool === 'scheduled';
  const problems = [
    backup.databaseType !== 'postgres' || backup.backupType !== 'database'
      ? `is a ${backup.databaseType} ${backup.backupType} backup, not a postgres database backup`
      : '',
    backup.database !== target.database
      ? `backs up database "${backup.database}", not "${target.database}"`
      : '',
    normalizePrefix(backup.prefix) !== expectedPrefix
      ? `uses prefix "${backup.prefix}", not "${expectedPrefix}"`
      : '',
    backup.keepLatestCount !== RETAINED_BACKUPS_PER_POOL
      ? `keeps the latest ${backup.keepLatestCount ?? 'unlimited'} backups, not ${RETAINED_BACKUPS_PER_POOL}; set Keep latest to ${RETAINED_BACKUPS_PER_POOL}`
      : '',
    !backup.postgres?.appName || !backup.destinationId
      ? 'names no PostgreSQL service or destination'
      : '',
    scheduled && !(backup.enabled && DAILY_CRON.test(backup.schedule))
      ? `is not an enabled daily schedule (enabled=${backup.enabled}, schedule="${backup.schedule}")`
      : '',
    !scheduled && backup.enabled
      ? 'has its schedule enabled; the pre-deployment pool must run only on demand'
      : '',
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new BackupFailure(
      `Dokploy backup ${backupId} (${pool} pool for ${target.environment}) ${problems.join('; ')}.`,
    );
  }
  console.log(
    `✔ ${pool} pool: ${target.environment}/${target.database} → prefix ${expectedPrefix}, keeps the latest ${RETAINED_BACKUPS_PER_POOL}`,
  );
  if (input.requireRetained) {
    await verifyRetained({ dokploy, backup, pool });
  }
  return backup;
}

interface VerifyRetainedInput {
  dokploy: Dokploy;
  backup: DokployBackup;
  pool: Pool;
}

interface BackupFileAgeInput {
  name: string;
  now: Instant;
}

/** A backup's age in days, read from its name; a name that isn't Dokploy's fails closed. */
function backupAgeDays({ name, now }: BackupFileAgeInput): number {
  const match = BACKUP_FILE_NAME.exec(name);
  if (!match) {
    throw new BackupFailure(
      `The pool holds "${name}", which is not a Dokploy backup name; its age cannot be told.`,
    );
  }
  const [, day, hours, minutes, seconds, millis] = match;
  const takenAt = parseInstant({
    value: `${day}T${hours}:${minutes}:${seconds}.${millis}Z`,
  });
  return millisecondsBetween({ start: takenAt, end: now }) / DAY_MS;
}

// Lists the pool's folder the way Dokploy's restore view does.
async function verifyRetained(input: VerifyRetainedInput): Promise<void> {
  const { dokploy, backup, pool } = input;
  const { appName, serverId } = backup.postgres as DokployPostgres;
  const query = new URLSearchParams({
    destinationId: backup.destinationId,
    search: `${appName}/${normalizePrefix(backup.prefix)}/`,
    ...(serverId ? { serverId } : {}),
  });
  const files = (await dokploy.call({
    path: `backup.listBackupFiles?${query}`,
    timeoutMs: READ_REQUEST_TIMEOUT_MS,
    reference: `backup ${backup.backupId}`,
  })) as DokployFile[];
  const backups = files.filter(
    (file) => !file.IsDir && file.Name.endsWith('.sql.gz'),
  );
  const held = backups.length;
  if (pool === 'scheduled') {
    if (held < RETAINED_BACKUPS_PER_POOL) {
      throw new BackupFailure(
        `The ${pool} pool holds ${held} backup(s), fewer than ${RETAINED_BACKUPS_PER_POOL}; take backups until it does.`,
      );
    }
    console.log(`✔ ${pool} pool holds ${held} backups.`);
    return;
  }
  // W7: no deletion may outlive a pre-deployment backup by more than 30 days.
  const now = currentInstant();
  const limit = PRE_DEPLOYMENT_MAX_AGE_DAYS + LIFECYCLE_GRACE_DAYS;
  const expired = backups.filter(
    (file) => backupAgeDays({ name: file.Name, now }) > limit,
  );
  if (expired.length > 0) {
    throw new BackupFailure(
      `The ${pool} pool holds ${expired.length} backup(s) older than ${PRE_DEPLOYMENT_MAX_AGE_DAYS} days; ` +
        "the bucket's lifecycle rule must remove them (docs/operations/backups.md).",
    );
  }
  if (held === 0) {
    console.log(
      `⚠ ${pool} pool holds no backup: none was taken in the last ${PRE_DEPLOYMENT_MAX_AGE_DAYS} days.`,
    );
    return;
  }
  console.log(
    `✔ ${pool} pool holds ${held} backup(s), none older than ${PRE_DEPLOYMENT_MAX_AGE_DAYS} days.`,
  );
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new BackupFailure(`Missing prerequisite: ${name} is not set.`);
  return value;
}

function parseCommand(): ParsedCommand {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { environment: { type: 'string' }, database: { type: 'string' } },
  });
  const [command] = positionals;
  const { environment, database } = values;
  if (
    (command !== 'create' && command !== 'check') ||
    !ENVIRONMENTS.includes(environment as Environment) ||
    !database
  ) {
    console.error(
      `Usage: backup.ts <create|check> --environment=<${ENVIRONMENTS.join('|')}> --database=<name>`,
    );
    process.exit(EXIT_USAGE);
  }
  return { command, environment: environment as Environment, database };
}

async function main(): Promise<void> {
  const { command, ...target } = parseCommand();
  const dokploy = new Dokploy({
    url: requiredEnv('DOKPLOY_URL'),
    apiKey: requiredEnv('DOKPLOY_API_KEY'),
  });
  const backupId = requiredEnv('CHURCH_BACKUP_ID');
  const scheduledBackupId = process.env.CHURCH_SCHEDULED_BACKUP_ID;

  await verifyDokployVersion(dokploy);
  await verifyBackup({
    dokploy,
    backupId,
    target,
    pool: 'pre-deployment',
    requireRetained: command === 'check',
  });

  if (command === 'check') {
    if (target.environment !== 'production') {
      if (scheduledBackupId) {
        throw new BackupFailure(
          `${target.environment} has no scheduled backup cadence; unset CHURCH_SCHEDULED_BACKUP_ID.`,
        );
      }
      return;
    }
    if (!scheduledBackupId) {
      throw new BackupFailure(
        'Missing prerequisite: CHURCH_SCHEDULED_BACKUP_ID is not set.',
      );
    }
    await verifyBackup({
      dokploy,
      backupId: scheduledBackupId,
      target,
      pool: 'scheduled',
      requireRetained: true,
    });
    return;
  }

  console.log(`Backing up ${target.environment}/${target.database}…`);
  const confirmed = await dokploy.call({
    path: 'backup.manualBackupPostgres',
    body: { backupId },
    timeoutMs: BACKUP_REQUEST_TIMEOUT_MS,
    reference: `backup ${backupId}`,
  });
  if (confirmed !== true) {
    throw new BackupFailure(
      `Dokploy backup.manualBackupPostgres did not confirm the backup; its answer is not printed. See backup ${backupId} in Dokploy for its log.`,
    );
  }
  console.log(
    `✔ Backup of ${target.environment}/${target.database} confirmed by Dokploy.`,
  );
}

main().catch((error: unknown) => {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(EXIT_FAILURE);
});
