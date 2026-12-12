import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { runPath, type Side } from '@/baseline';
import {
  comparisonServerUrl,
  copyDatabase,
  databaseName,
  databaseUrl,
  dropDatabase,
  dropRunDatabases,
  withAdmin,
} from '@/databases';
import { startDetached, startServer, waitUntilAnswers } from '@/prepare-side';
import { alive, releaseRunLock, tryRunLock } from '@/run-lock';
import type { SideInfo } from '@/side';

/**
 * The journeys lane's warm pool (#1564), per machine and run: one browser and,
 * per side, up to `size` API servers that outlive the journeys. A journey
 * claims a free slot; before each journey the slot's server is restarted on
 * its database, recreated from the side's template, so every journey starts on
 * clean data and on a server that has just booted on it (`warmServer`). `size` is the machine's slots (hosts.ts), the most journeys
 * it runs at once.
 *
 *   bun comparison/src/pool.ts --release <run>   (stop the pool, drop the run's databases)
 */

const COPY_ATTEMPTS = 3;
const COPY_RETRY_MS = 2_000;
const BROWSER_READY_MS = 60_000;

export const poolDir = ({ run }: { run: string }) =>
  path.join(homedir(), runPath({ run }), 'pool');

/** A process this pool started, written once it is up. */
interface Member {
  pid: number;
  port?: number;
  wsEndpoint?: string;
}

function readMember(file: string): Member | undefined {
  try {
    const member = JSON.parse(readFileSync(file, 'utf8')) as Member;
    return alive(member.pid) ? member : undefined;
  } catch {
    return undefined;
  }
}

/** Claims the first free slot of `size`; a dead holder's slot is free. */
export function claimSlot({ dir, size }: { dir: string; size: number }) {
  for (let slot = 1; slot <= size; slot += 1) {
    const file = path.join(dir, `slot-${slot}.claim`);
    if (!tryRunLock({ run: `slot-${slot}`, file })) {
      return {
        slot,
        release: () => releaseRunLock({ run: `slot-${slot}`, file }),
      };
    }
  }
  throw new Error(`all ${size} pool slots in use`);
}

/** Runs `body` while holding the pool's lock: one starter at a time. */
async function locked<T>(dir: string, body: () => Promise<T>): Promise<T> {
  const lock = { run: 'pool', file: path.join(dir, 'pool.lock') };
  while (tryRunLock(lock)) await Bun.sleep(200);
  try {
    return await body();
  } finally {
    releaseRunLock(lock);
  }
}

/** The pool's browser, started on first use; its websocket endpoint. */
export async function ensureBrowser({ dir }: { dir: string }): Promise<string> {
  const file = path.join(dir, 'browser.json');
  return locked(dir, async () => {
    const running = readMember(file);
    if (running?.wsEndpoint) return running.wsEndpoint;
    if (existsSync(file)) unlinkSync(file);
    startDetached(
      ['bun', path.join(import.meta.dir, 'pool.ts'), '--browser', file],
      process.cwd(),
      path.join(dir, 'browser.log'),
      {},
    );
    const deadline = performance.now() + BROWSER_READY_MS;
    for (;;) {
      const started = readMember(file);
      if (started?.wsEndpoint) return started.wsEndpoint;
      if (performance.now() > deadline)
        throw new Error('pool browser never started');
      await Bun.sleep(200);
    }
  });
}

async function resetDatabase(input: { template: string; name: string }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await withAdmin({
        serverUrl: comparisonServerUrl(),
        run: async (sql) => {
          await dropDatabase({ sql, name: input.name });
          await copyDatabase({
            sql,
            template: input.template,
            name: input.name,
          });
        },
      });
      return;
    } catch (error) {
      // Another slot's copy of the same template may hold it a moment.
      if (attempt >= COPY_ATTEMPTS) throw error;
      await Bun.sleep(COPY_RETRY_MS);
    }
  }
}

/** A port the OS calls free now: bound to 0, then released (so racy alone). */
async function osFreePort(): Promise<number> {
  const server = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = server;
  await server.stop(true);
  if (!port) throw new Error('no free port');
  return port;
}

const PORT_ATTEMPTS = 20;

/** The ports the pool's live servers were handed (their member files). */
export function poolPorts({ dir }: { dir: string }): Set<number> {
  const ports = new Set<number>();
  if (!existsSync(dir)) return ports;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const port = readMember(path.join(dir, name))?.port;
    if (port) ports.add(port);
  }
  return ports;
}

/**
 * Starts a slot's server on a port no other live pool server was handed, and
 * writes its member file, all under the pool's lock: two slots starting at
 * once can't both take the port the OS just called free.
 */
export async function startOnFreePort(input: {
  dir: string;
  file: string;
  start: (port: number) => number;
  probe?: () => Promise<number>;
}): Promise<number> {
  const probe = input.probe ?? osFreePort;
  return locked(input.dir, async () => {
    const taken = poolPorts({ dir: input.dir });
    for (let attempt = 1; attempt <= PORT_ATTEMPTS; attempt += 1) {
      const port = await probe();
      if (taken.has(port)) continue;
      const pid = input.start(port);
      writeFileSync(input.file, JSON.stringify({ pid, port } satisfies Member));
      return port;
    }
    throw new Error(`no free port after ${PORT_ATTEMPTS} tries`);
  });
}

export interface WarmServerInput {
  dir: string;
  slot: number;
  /** The comparison side the server plays (in proof mode both are one side). */
  role: Side;
  info: SideInfo;
}

/**
 * The slot's server for `role`, on a database freshly copied from the side's
 * template: started on first use, reused after. Returns its port and database.
 */
export async function warmServer({ dir, slot, role, info }: WarmServerInput) {
  const database = databaseName({
    run: info.run,
    side: role,
    purpose: { journey: slot },
  });
  const template = databaseName({
    run: info.run,
    side: info.side,
    purpose: 'template',
  });
  const file = path.join(dir, `slot-${slot}-${role}.json`);
  // A fresh server for every journey: the app starts background work at boot
  // (#1588's elapsed-Cycle poller resolves at start, then each minute), so a
  // server kept across a reset would show the template's unresolved state for
  // up to a minute, differently on each side.
  await stopMember(file);
  await resetDatabase({ template, name: database });
  const port = await startOnFreePort({
    dir,
    file,
    start: (free) =>
      startServer({
        worktree: info.worktree,
        log: path.join(dir, `slot-${slot}-${role}-server.log`),
        databaseUrl: databaseUrl({
          serverUrl: comparisonServerUrl(),
          database,
        }),
        port: free,
        // Journeys read the mail the app sends (codes, reset links).
        captureEmail: true,
      }),
  });
  await waitUntilAnswers(`http://127.0.0.1:${port}/api/auth/get-session`);
  return { port, database };
}

const STOP_MS = 10_000;

/** Stops the process a member file names (its process group) and forgets it. */
async function stopMember(file: string) {
  const member = readMember(file);
  if (member) {
    const signal = (name: NodeJS.Signals) => {
      try {
        process.kill(-member.pid, name);
      } catch {
        // Already gone.
      }
    };
    signal('SIGTERM');
    const deadline = performance.now() + STOP_MS;
    while (alive(member.pid) && performance.now() < deadline) {
      await Bun.sleep(100);
    }
    if (alive(member.pid)) signal('SIGKILL');
  }
  if (existsSync(file)) unlinkSync(file);
}

/** Stops the run's pool here and drops its databases on this machine. */
export async function releasePool({ run }: { run: string }) {
  const dir = poolDir({ run });
  if (existsSync(dir)) {
    for (const name of readdirSync(dir).filter((file) =>
      file.endsWith('.json'),
    )) {
      const member = readMember(path.join(dir, name));
      if (!member) continue;
      try {
        process.kill(-member.pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
  }
  return dropRunDatabases({ serverUrl: comparisonServerUrl(), run });
}

/** The pool browser's own process: serves until it is stopped. */
async function serveBrowser(file: string) {
  // Playwright's own SIGTERM handler closes the browser but leaves its
  // websocket server, and so this process, running: close both, then exit.
  const server = await chromium.launchServer({
    headless: true,
    handleSIGTERM: false,
  });
  process.once('SIGTERM', () => {
    void server.close().finally(() => process.exit(0));
  });
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      pid: process.pid,
      wsEndpoint: server.wsEndpoint(),
    } satisfies Member),
  );
}

if (import.meta.main) {
  const [flag, value] = process.argv.slice(2);
  if (flag === '--browser' && value) await serveBrowser(value);
  else if (flag === '--release' && value) {
    const dropped = await releasePool({ run: value });
    console.log(`pool ${value} released; dropped ${dropped.length} databases`);
  } else {
    console.error('usage: bun comparison/src/pool.ts --release <run>');
    process.exit(2);
  }
}
