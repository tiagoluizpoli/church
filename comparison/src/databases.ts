import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SQL } from 'bun';
import type { Side } from '@/baseline';

/**
 * Every database a comparison run owns (#1562), in one place: names,
 * creation, template copies and cleanup. They live on a throwaway Postgres on
 * the machine running them (#1564), never on the homelab's shared one. Each
 * side seeds into its template; the screens lane serves a copy (Postgres
 * refuses to copy a template anyone is connected to), and each journey slot
 * of the warm pool (`src/pool.ts`) a copy it resets between journeys. Names
 * sit outside the `church_` worktree namespace, and `dropRunDatabases`
 * removes a run's.
 */

export const PREFIX = 'comparison_';
const RUN_ID = /^[a-z0-9]{8}$/;
const NAME =
  /^comparison_[a-z0-9]{8}_(baseline|branch)_(template|screens|journey_[0-9]+)$/;

export type Purpose = 'template' | 'screens' | { journey: number };

export interface NameInput {
  run: string;
  side: Side;
  purpose: Purpose;
}

export function newRunId() {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 8);
}

export function databaseName({ run, side, purpose }: NameInput): string {
  if (!RUN_ID.test(run)) throw new Error(`bad comparison run id "${run}"`);
  const what =
    typeof purpose === 'string' ? purpose : `journey_${purpose.journey}`;
  const name = `${PREFIX}${run}_${side}_${what}`;
  if (!NAME.test(name)) throw new Error(`bad comparison database "${name}"`);
  return name;
}

const LOCAL_CONTAINER = 'church-comparison-postgres';
const LOCAL_IMAGE = 'postgres:18-alpine';
const LOCAL_PORT = 55432;
const LOCAL_READY_MS = 120_000;

/** This machine's throwaway comparison Postgres: loopback only, superuser. */
export const LOCAL_SERVER_URL = `postgresql://postgres:comparison@127.0.0.1:${LOCAL_PORT}`;

/** `docker run` for the local server: nothing it holds must survive a crash,
 * so it skips durability and loses its data when it stops. */
export function localServerCommand() {
  return [
    'docker',
    'run',
    '-d',
    '--rm',
    '--name',
    LOCAL_CONTAINER,
    '-p',
    `127.0.0.1:${LOCAL_PORT}:5432`,
    '-e',
    'POSTGRES_PASSWORD=comparison',
    LOCAL_IMAGE,
    '-c',
    'fsync=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'full_page_writes=off',
    '-c',
    'max_connections=300',
  ];
}

/** The homelab's shared Postgres, from the main checkout's `church-shared.env`. */
export function sharedServerUrl(): string {
  const common = Bun.spawnSync([
    'git',
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir',
  ])
    .stdout.toString()
    .trim();
  const env = readFileSync(path.join(common, 'church-shared.env'), 'utf8');
  const url = env.match(/^CHURCH_SHARED_DATABASE_URL=(.+)$/m)?.[1]?.trim();
  if (!url)
    throw new Error(
      'church-shared.env does not set CHURCH_SHARED_DATABASE_URL',
    );
  return url;
}

/**
 * Where this machine keeps its comparison databases: its own throwaway
 * Postgres when Docker can run one, else the shared Postgres as before the
 * local server (until Docker is installed there).
 */
export function pickServerUrl(input: {
  docker: boolean;
  shared: () => string;
}): { url: string; local: boolean } {
  return input.docker
    ? { url: LOCAL_SERVER_URL, local: true }
    : { url: input.shared(), local: false };
}

/** Docker is installed and this user may talk to it (in the docker group). */
function dockerUsable(): boolean {
  if (Bun.which('docker') === null) return false;
  const info = Bun.spawnSync(
    ['docker', 'info', '--format', '{{.ServerVersion}}'],
    {
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: 10_000,
    },
  );
  return info.exitCode === 0;
}

let picked: { url: string; local: boolean } | undefined;

function pickedServer() {
  if (!picked) {
    picked = pickServerUrl({
      docker: dockerUsable(),
      shared: sharedServerUrl,
    });
    if (!picked.local) {
      console.error(
        'comparison: docker is not usable here; using the shared Postgres',
      );
    }
  }
  return picked;
}

/** This machine's comparison Postgres URL; starts nothing (see ensureLocalServer). */
export function comparisonServerUrl(): string {
  return pickedServer().url;
}

/** True when the comparison databases live on this machine's own Postgres. */
export function comparisonServerIsLocal(): boolean {
  return pickedServer().local;
}

async function localAnswers() {
  return withAdmin({ serverUrl: LOCAL_SERVER_URL, run: (sql) => sql`select 1` })
    .then(() => true)
    .catch(() => false);
}

/** Starts this machine's comparison Postgres unless it already answers; without
 * Docker, returns the shared Postgres instead. */
export async function ensureLocalServer(): Promise<string> {
  if (!comparisonServerIsLocal()) return comparisonServerUrl();
  if (await localAnswers()) return LOCAL_SERVER_URL;
  const started = Bun.spawnSync(localServerCommand(), { stderr: 'pipe' });
  const error = started.stderr.toString();
  // Another prepare on this machine may have started it a moment ago.
  if (started.exitCode !== 0 && !error.includes('is already in use')) {
    throw new Error(`could not start ${LOCAL_CONTAINER}: ${error.trim()}`);
  }
  const deadline = performance.now() + LOCAL_READY_MS;
  while (!(await localAnswers())) {
    if (performance.now() > deadline)
      throw new Error(`${LOCAL_CONTAINER} never answered`);
    await Bun.sleep(1_000);
  }
  return LOCAL_SERVER_URL;
}

/** A database's URL on the server, for a side's DATABASE_URL. */
export function databaseUrl({
  serverUrl,
  database,
}: {
  serverUrl: string;
  database: string;
}) {
  const url = new URL(serverUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export interface AdminInput<T> {
  serverUrl: string;
  run: (sql: SQL) => Promise<T>;
}

export async function withAdmin<T>({
  serverUrl,
  run,
}: AdminInput<T>): Promise<T> {
  const sql = new SQL({
    url: databaseUrl({ serverUrl, database: 'postgres' }),
    max: 1,
    connectionTimeout: 5,
  });
  try {
    return await run(sql);
  } finally {
    await sql.close();
  }
}

function checked(name: string) {
  if (!NAME.test(name)) throw new Error(`not a comparison database: "${name}"`);
  return `"${name}"`;
}

/** Ends the sessions there that this role may end (no superuser, ADR-0018). */
async function endSessions(sql: SQL, name: string) {
  await sql`select pg_terminate_backend(pid) from pg_stat_activity
    where datname = ${name} and pid <> pg_backend_pid() and pg_has_role(usesysid, 'usage')`;
}

export async function createDatabase({
  sql,
  name,
}: {
  sql: SQL;
  name: string;
}) {
  await sql.unsafe(`create database ${checked(name)}`);
}

/** `CREATE DATABASE … TEMPLATE`: the template must have no other session. */
export async function copyDatabase(input: {
  sql: SQL;
  template: string;
  name: string;
}) {
  await endSessions(input.sql, input.template);
  await input.sql.unsafe(
    `create database ${checked(input.name)} template ${checked(input.template)}`,
  );
}

/** A side checkout's own development database, which its `db:reseed:dev` alone may seed. */
const SEEDED_SOURCE = /^church_[a-z0-9_]+_dev$/;

/** The side's development database on the local server, for its reseed to fill. */
export async function ensureSeedSource({
  sql,
  name,
}: {
  sql: SQL;
  name: string;
}) {
  if (!SEEDED_SOURCE.test(name)) {
    throw new Error(`not a worktree development database: "${name}"`);
  }
  if (!(await databaseExists({ sql, name })))
    await sql.unsafe(`create database "${name}"`);
}

/**
 * Copies the side's freshly seeded development database into the run's
 * template (#1561): the side's own `db:reseed:dev` refuses any database but
 * its worktree's `church_…_dev`, so the template is taken from there.
 */
export async function copySeededDatabase(input: {
  sql: SQL;
  source: string;
  template: string;
}) {
  if (!SEEDED_SOURCE.test(input.source)) {
    throw new Error(`not a worktree development database: "${input.source}"`);
  }
  await endSessions(input.sql, input.source);
  await input.sql.unsafe(
    `create database ${checked(input.template)} template "${input.source}"`,
  );
}

export async function databaseExists({
  sql,
  name,
}: {
  sql: SQL;
  name: string;
}) {
  const rows: unknown[] =
    await sql`select 1 from pg_database where datname = ${name}`;
  return rows.length > 0;
}

/** Same as `dropDatabase` in packages/db: never `WITH (FORCE)`, which a non-superuser can't use on autovacuum. */
export async function dropDatabase({ sql, name }: { sql: SQL; name: string }) {
  const quoted = checked(name);
  await endSessions(sql, name);
  await sql.unsafe(`drop database if exists ${quoted}`);
}

/** Every comparison database on the server, of one run or (no run) of any. */
export async function listRunDatabases({
  sql,
  run,
}: {
  sql: SQL;
  run?: string;
}) {
  const rows: { datname: string }[] = await sql`select datname from pg_database
    where datname like ${`${PREFIX}${run ?? ''}%`} order by datname`;
  return rows.map((row) => row.datname).filter((name) => NAME.test(name));
}

export async function dropRunDatabases(input: {
  serverUrl: string;
  run?: string;
}) {
  return withAdmin({
    serverUrl: input.serverUrl,
    run: async (sql) => {
      const names = await listRunDatabases({ sql, run: input.run });
      for (const name of names) await dropDatabase({ sql, name });
      return names;
    },
  });
}

/** Runs `body`, then drops every database of the run, whether it passed or failed. */
export async function withRunDatabases<T>(input: {
  serverUrl: string;
  run: string;
  body: () => Promise<T>;
}): Promise<T> {
  try {
    return await input.body();
  } finally {
    await dropRunDatabases({ serverUrl: input.serverUrl, run: input.run });
  }
}

/** One small real check that template copies work with this role. */
export async function proveTemplateCopy({ serverUrl }: { serverUrl: string }) {
  const run = newRunId();
  const template = databaseName({ run, side: 'baseline', purpose: 'template' });
  const copy = databaseName({ run, side: 'baseline', purpose: { journey: 1 } });
  return withRunDatabases({
    serverUrl,
    run,
    body: async () => {
      await withAdmin({
        serverUrl,
        run: (sql) => createDatabase({ sql, name: template }),
      });
      const seeded = new SQL({
        url: databaseUrl({ serverUrl, database: template }),
        max: 1,
      });
      await seeded`create table proof (value text)`;
      await seeded`insert into proof values ('seeded')`;
      await seeded.close();
      await withAdmin({
        serverUrl,
        run: (sql) => copyDatabase({ sql, template, name: copy }),
      });
      const copied = new SQL({
        url: databaseUrl({ serverUrl, database: copy }),
        max: 1,
      });
      const rows: { value: string }[] = await copied`select value from proof`;
      await copied.close();
      return { template, copy, rows: rows.map((row) => row.value) };
    },
  });
}

if (import.meta.main) {
  const serverUrl = await ensureLocalServer();
  if (process.argv.includes('--prove')) {
    console.log(await proveTemplateCopy({ serverUrl }));
    const left = await withAdmin({
      serverUrl,
      run: (sql) => listRunDatabases({ sql }),
    });
    console.log(`comparison databases left: ${left.length}`);
  } else if (process.argv.includes('--sweep') && !comparisonServerIsLocal()) {
    // The shared Postgres also holds other machines' runs.
    console.error("--sweep only sweeps this machine's own Postgres");
    process.exit(2);
  } else if (process.argv.includes('--sweep')) {
    // After a run that was killed before its cleanup could run.
    console.log(
      `dropped: ${(await dropRunDatabases({ serverUrl })).join(', ') || 'none'}`,
    );
  } else {
    console.error('usage: bun comparison/src/databases.ts --prove | --sweep');
    process.exit(2);
  }
}
