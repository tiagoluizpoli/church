import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SQL } from 'bun';
import { BUILT_STAMP, type Side, sideWorktree } from '@/baseline';
import {
  comparisonServerIsLocal,
  copyDatabase,
  copySeededDatabase,
  databaseExists,
  databaseName,
  databaseUrl,
  ensureLocalServer,
  ensureSeedSource,
  withAdmin,
} from '@/databases';
import { owningRun, runAlive } from '@/run-lock';
import { ensureSeedPersonaUsers } from '@/seed-personas';
import { readSide, renderDay, type SideInfo } from '@/side';
import { ensureSeededObjects, type SideStorage } from '@/side-objects';
import { RENDER_TIME_ZONE } from '@/unit';

/**
 * Prepares one side of a comparison run (seam, #1561 + #1562):
 *
 *   bun comparison/src/prepare-side.ts --side <baseline|branch> --ref <commit>
 *     --anchor <YYYY-MM-DD> --run <id> --out <dir>
 *   bun comparison/src/prepare-side.ts --stop <side.json>
 *
 * Creates or reuses the side's worktree, bootstraps it with its own tooling,
 * seeds its own `development` recipe with the anchor into its development
 * database on this machine's comparison Postgres (`ensureLocalServer`),
 * copies that into the run's template once and the template into the run's
 * screens database, builds
 * the web app (once per commit), then serves the API and the built app from
 * that screens database and writes `<out>/side.json`. Serving reuses running
 * processes that already match.
 */

const HEALTH_TIMEOUT_MS = 180_000;
/** In the side's worktree: the side.json of the processes serving it now. */
const SERVING = '.comparison-serving.json';

function run(command: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  console.log(`prepare-side ${path.basename(cwd)}$ ${command.join(' ')}`);
  const result = spawnSync(command[0] as string, command.slice(1), {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(`${command.join(' ')} failed in ${cwd} (${result.status})`);
  }
}

function git(args: string[], cwd = process.cwd()): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

function registeredWorktrees(): string[] {
  return git(['worktree', 'list', '--porcelain'])
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length));
}

/**
 * Every branch side shares one worktree identity (`branch`), so its ports and
 * databases are reused run after run; an ended run's branch worktree must go
 * first, its servers with it. A live run's worktree is never touched.
 */
function removeStaleBranchWorktrees(current: string) {
  for (const worktree of registeredWorktrees()) {
    const run = owningRun({ worktree });
    if (!run || worktree === current || runAlive({ run })) continue;
    const sideFile = path.join(worktree, 'side.json');
    if (existsSync(sideFile)) stopSide(readSide(sideFile));
    git(['worktree', 'remove', '--force', worktree]);
  }
}

function ensureWorktree(worktree: string, commit: string) {
  if (registeredWorktrees().includes(worktree)) {
    git(['checkout', '-q', '--force', '--detach', commit], worktree);
    return;
  }
  mkdirSync(path.dirname(worktree), { recursive: true });
  git(['worktree', 'add', '-q', '--detach', worktree, commit]);
}

interface SideEnv {
  serverPort: number;
  webPort: number;
  serverUrl: string;
  webUrl: string;
  /** The worktree's own development database, which its reseed targets. */
  developmentDatabase: string;
  storage: SideStorage;
}

/** The values the side's own `env:local` generated. */
function readSideEnv(worktree: string): SideEnv {
  const content = readFileSync(path.join(worktree, '.env.local'), 'utf8');
  const value = (name: string) => {
    const found = new RegExp(`^${name}=(.*)$`, 'm').exec(content)?.[1];
    if (!found) throw new Error(`${worktree}/.env.local has no ${name}`);
    return found.trim();
  };
  const development = /development, "postgresql:\/\/[^"]*\/([^"/]+)"/.exec(
    value('DATABASE_URL'),
  )?.[1];
  if (!development) {
    throw new Error(`${worktree}/.env.local names no development database`);
  }
  return {
    serverPort: Number(value('CHURCH_SERVER_PORT')),
    webPort: Number(value('CHURCH_WEB_PORT')),
    serverUrl: value('VITE_SERVER_URL'),
    webUrl: value('CORS_ORIGIN'),
    developmentDatabase: development,
    storage: {
      endpoint: value('S3_ENDPOINT'),
      bucket: value('S3_BUCKET'),
      accessKeyId: value('S3_ACCESS_KEY_ID'),
      secretAccessKey: value('S3_SECRET_ACCESS_KEY'),
      publicUrl: value('STORAGE_PUBLIC_URL'),
    },
  };
}

interface SeedInput {
  side: Side;
  run: string;
  anchor: string;
  worktree: string;
  env: SideEnv;
  serverUrl: string;
}

/**
 * Marks ended Cycles ended, as a server's elapsed-Cycle poller does when it
 * starts (`resolveElapsedInTimeZone`). A warm journey server resets its
 * database from the template and would mark them only on its next 60 s tick,
 * at a different moment on each side; the template starts resolved instead.
 */
async function resolveElapsedCycles(sql: SQL) {
  await sql`
    update cycle set state = 'past', updated_at = now()
    from church
    where church.id = cycle.church_id and cycle.state <> 'past'
      and cycle.end_date < (now() at time zone church.timezone)::date`;
}

/**
 * The run's template is seeded once per machine, on its own Postgres; the
 * screens copy is made once from it and shared, since the lane only reads.
 */
async function ensureScreensDatabase({
  side,
  run: runId,
  anchor,
  worktree,
  env,
  serverUrl,
}: SeedInput): Promise<string> {
  const template = databaseName({ run: runId, side, purpose: 'template' });
  const screens = databaseName({ run: runId, side, purpose: 'screens' });
  const exists = (name: string) =>
    withAdmin({ serverUrl, run: (sql) => databaseExists({ sql, name }) });
  if (!(await exists(template))) {
    const reseed = ['bun', 'run', 'db:reseed:dev', '--', `--anchor=${anchor}`];
    if (comparisonServerIsLocal()) {
      await withAdmin({
        serverUrl,
        run: (sql) => ensureSeedSource({ sql, name: env.developmentDatabase }),
      });
      // Varlock never overrides it: the reseed fills the local copy, a loopback
      // database its guard accepts, and the homelab's Postgres is left alone.
      run(reseed, worktree, {
        DATABASE_URL: databaseUrl({
          serverUrl,
          database: env.developmentDatabase,
        }),
      });
    } else {
      // No Docker here: the worktree's own development database on the shared
      // Postgres, as its env already points at.
      run(reseed, worktree);
    }
    await withAdmin({
      serverUrl,
      run: (sql) =>
        copySeededDatabase({
          sql,
          source: env.developmentDatabase,
          template,
        }),
    });
    const seeded = new SQL({
      url: databaseUrl({ serverUrl, database: template }),
      max: 1,
    });
    try {
      const added = await ensureSeedPersonaUsers(seeded);
      if (added.length > 0) {
        console.log(`prepare-side ${side}: inserted ${added.join(', ')}`);
      }
      await resolveElapsedCycles(seeded);
    } finally {
      await seeded.close();
    }
  }
  if (!(await exists(screens))) {
    await withAdmin({
      serverUrl,
      run: (sql) => copyDatabase({ sql, template, name: screens }),
    });
  }
  const served = new SQL({
    url: databaseUrl({ serverUrl, database: screens }),
    max: 1,
  });
  try {
    const copied = await ensureSeededObjects({
      sql: served,
      storage: env.storage,
      side,
    });
    if (copied.length > 0) {
      console.log(`prepare-side ${side}: copied ${copied.join(', ')}`);
    }
  } finally {
    await served.close();
  }
  return screens;
}

function buildOnce(worktree: string, commit: string) {
  const stamp = path.join(worktree, BUILT_STAMP);
  if (existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === commit) {
    return;
  }
  run(['bun', 'run', '--cwd', 'apps/web', 'build'], worktree);
  writeFileSync(stamp, `${commit}\n`);
}

async function answers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    return response.status < 500;
  } catch {
    return false;
  }
}

/** Loopback URLs for health checks: `*.localhost` resolves only in browsers. */
function healthUrls(env: SideEnv) {
  return [
    `http://127.0.0.1:${env.serverPort}/api/auth/get-session`,
    `http://127.0.0.1:${env.webPort}/`,
  ];
}

async function waitUntilServed(env: SideEnv) {
  for (const url of healthUrls(env)) await waitUntilAnswers(url);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Starts a detached process group that outlives this command. */
export function startDetached(
  command: string[],
  cwd: string,
  log: string,
  env: NodeJS.ProcessEnv,
): number {
  const out = openSync(log, 'a');
  const child = spawn(command[0] as string, command.slice(1), {
    cwd,
    detached: true,
    stdio: ['ignore', out, out],
    env: { ...process.env, ...env },
  });
  child.unref();
  if (!child.pid) throw new Error(`could not start ${command.join(' ')}`);
  return child.pid;
}

export interface StartServerInput {
  worktree: string;
  log: string;
  databaseUrl: string;
  /** Another port than the worktree's own (a journey's server, #1564). */
  port?: number;
  /**
   * A journey's server keeps its mail in memory (`DEV_EMAIL_SENDER=capture`),
   * so a journey can read back a verification code over the debug route and
   * nothing reaches the shared Mailpit.
   */
  captureEmail?: boolean;
}

/** Starts the side's API from source against a database; returns its group leader. */
export function startServer({
  worktree,
  log,
  databaseUrl: databaseUrlValue,
  port,
  captureEmail = false,
}: StartServerInput): number {
  return startDetached(
    [
      'bunx',
      'varlock',
      'run',
      '--path',
      '.',
      '--',
      'node',
      '--import',
      'tsx/esm',
      'src/main/server.ts',
    ],
    path.join(worktree, 'apps/server'),
    log,
    {
      TZ: RENDER_TIME_ZONE,
      CHURCH_EXEC_PURPOSE: 'development',
      // Varlock never overrides a variable already in the environment.
      DATABASE_URL: databaseUrlValue,
      ...(port ? { PORT: String(port) } : {}),
      ...(captureEmail ? { DEV_EMAIL_SENDER: 'capture' } : {}),
    },
  );
}

/** Waits until a URL answers below 500. */
export async function waitUntilAnswers(url: string) {
  const deadline = performance.now() + HEALTH_TIMEOUT_MS;
  while (!(await answers(url))) {
    if (performance.now() > deadline) throw new Error(`${url} never answered`);
    await Bun.sleep(1_000);
  }
}

function serve(
  worktree: string,
  out: string,
  env: SideEnv,
  databaseUrlValue: string,
): number[] {
  const server = startServer({
    worktree,
    log: path.join(out, 'server.log'),
    databaseUrl: databaseUrlValue,
  });
  const web = startDetached(
    [
      'bun',
      'run',
      'serve',
      '--port',
      String(env.webPort),
      '--strictPort',
      '--host',
    ],
    path.join(worktree, 'apps/web'),
    path.join(out, 'web.log'),
    { TZ: RENDER_TIME_ZONE },
  );
  return [server, web];
}

export function stopSide(side: SideInfo) {
  for (const pid of side.pids) {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
}

interface PrepareInput {
  side: Side;
  ref: string;
  anchor: string;
  run: string;
  out: string;
}

async function reusable(
  sideFile: string,
  wanted: Omit<SideInfo, 'pids' | 'startedOn' | 'ref'>,
  env: SideEnv,
): Promise<SideInfo | undefined> {
  if (!existsSync(sideFile)) return undefined;
  const existing = readSide(sideFile);
  const same =
    existing.commit === wanted.commit &&
    existing.run === wanted.run &&
    existing.anchor === wanted.anchor &&
    existing.database === wanted.database &&
    existing.pids.every(alive);
  if (same && (await Promise.all(healthUrls(env).map(answers))).every(Boolean))
    return existing;
  stopSide(existing);
  return undefined;
}

export async function prepareSide(input: PrepareInput): Promise<SideInfo> {
  const commit = git(['rev-parse', `${input.ref}^{commit}`]);
  const worktree = path.join(
    homedir(),
    sideWorktree({ side: input.side, run: input.run }),
  );
  if (input.side === 'branch') removeStaleBranchWorktrees(worktree);
  ensureWorktree(worktree, commit);
  mkdirSync(input.out, { recursive: true });
  run(['bun', 'run', 'worktree:bootstrap'], worktree);
  const env = readSideEnv(worktree);
  const serverUrl = await ensureLocalServer();
  const database = await ensureScreensDatabase({
    side: input.side,
    run: input.run,
    anchor: input.anchor,
    worktree,
    env,
    serverUrl,
  });
  buildOnce(worktree, commit);
  const sideFile = path.join(input.out, 'side.json');
  const wanted = {
    side: input.side,
    commit,
    baseUrl: env.webUrl,
    serverUrl: env.serverUrl,
    database,
    run: input.run,
    anchor: input.anchor,
    worktree,
  };
  const existing = await reusable(sideFile, wanted, env);
  if (existing) return existing;
  // The worktree's ports belong to whatever served it last, from any run.
  const serving = path.join(worktree, SERVING);
  if (existsSync(serving)) stopSide(readSide(serving));
  const pids = serve(
    worktree,
    input.out,
    env,
    databaseUrl({ serverUrl, database }),
  );
  const info: SideInfo = {
    ...wanted,
    ref: input.ref,
    startedOn: renderDay(),
    pids,
  };
  writeFileSync(sideFile, `${JSON.stringify(info, null, 2)}\n`);
  writeFileSync(serving, `${JSON.stringify(info, null, 2)}\n`);
  try {
    await waitUntilServed(env);
  } catch (error) {
    stopSide(info);
    throw error;
  }
  return info;
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      side: { type: 'string' },
      ref: { type: 'string' },
      anchor: { type: 'string' },
      run: { type: 'string' },
      out: { type: 'string' },
      stop: { type: 'string' },
    },
  });
  if (values.stop) {
    stopSide(readSide(values.stop));
    console.log(`prepare-side stopped ${values.stop}`);
  } else {
    const { side, ref, anchor, run: runId, out } = values;
    if (
      (side !== 'baseline' && side !== 'branch') ||
      !ref ||
      !anchor ||
      !/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
      !runId ||
      !out
    ) {
      console.error(
        'usage: prepare-side.ts --side <baseline|branch> --ref <commit> --anchor <YYYY-MM-DD> --run <id> --out <dir> | --stop <side.json>',
      );
      process.exit(2);
    }
    const info = await prepareSide({
      side,
      ref,
      anchor,
      run: runId,
      out: path.resolve(out),
    });
    console.log(
      `prepare-side ${side} served at ${info.baseUrl} (${info.commit})`,
    );
  }
}
