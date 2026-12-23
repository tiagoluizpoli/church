import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * The real apps/server schema beneath the real root schema: a value the
 * worktree sets at the root must reach the server rather than being shadowed
 * by a default the service schema declares.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const VARLOCK = resolve(REPO_ROOT, 'node_modules/.bin/varlock');

const REQUIRED_SERVER_VALUES = [
  'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5444/church',
  'BETTER_AUTH_SECRET=0123456789abcdef0123456789abcdef',
  'BETTER_AUTH_URL=http://localhost:3000',
  'CORS_ORIGIN=http://localhost:3001',
  'S3_ENDPOINT=http://127.0.0.1:9000',
  'S3_BUCKET=church-develop',
  'S3_ACCESS_KEY_ID=rustfsadmin',
  'S3_SECRET_ACCESS_KEY=rustfsadmin',
  'STORAGE_PUBLIC_URL=http://127.0.0.1:9000/church-develop',
];

let rootDir: string;
let serverDir: string;

beforeEach(() => {
  rootDir = mkdtempSync(join(tmpdir(), 'church-server-schema-'));
  serverDir = join(rootDir, 'apps/server');
  mkdirSync(serverDir, { recursive: true });
  copyFileSync(join(REPO_ROOT, '.env.schema'), join(rootDir, '.env.schema'));
  copyFileSync(
    join(REPO_ROOT, 'apps/server/.env.schema'),
    join(serverDir, '.env.schema'),
  );
});

afterEach(() => {
  rmSync(rootDir, { recursive: true, force: true });
});

interface ServerValueInput {
  rootValues: string[];
  key: string;
  processEnv?: Record<string, string>;
}

function serverValue(input: ServerValueInput): string {
  writeFileSync(
    join(rootDir, '.env'),
    [...REQUIRED_SERVER_VALUES, ...input.rootValues, ''].join('\n'),
  );

  return execFileSync(VARLOCK, ['printenv', '--path', serverDir, input.key], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      DO_NOT_TRACK: '1',
      CHURCH_EXEC_PURPOSE: 'e2e',
      ...input.processEnv,
    },
  }).trim();
}

describe('apps/server .env.schema', () => {
  it('lets the root enable debug endpoints', () => {
    expect(
      serverValue({
        rootValues: ['ENABLE_DEBUG_ENDPOINTS=true'],
        key: 'ENABLE_DEBUG_ENDPOINTS',
      }),
    ).toBe('true');
  });

  it('leaves debug endpoints unset when the root does not enable them', () => {
    expect(
      serverValue({ rootValues: [], key: 'ENABLE_DEBUG_ENDPOINTS' }),
    ).not.toBe('true');
  });

  it('binds the worktree server port', () => {
    expect(
      serverValue({ rootValues: ['CHURCH_SERVER_PORT=27999'], key: 'PORT' }),
    ).toBe('27999');
  });

  // CI has no generated `.env.local`: the Zod contract defaults PORT, and a
  // Playwright run sets its own; the schema must not demand one.
  it('leaves PORT unset without a worktree port, as in CI', () => {
    expect(serverValue({ rootValues: [], key: 'PORT' })).toBe('');
  });

  // Playwright's E2E webServer sets its own PORT.
  it('lets a process PORT win over the worktree port', () => {
    expect(
      serverValue({
        rootValues: ['CHURCH_SERVER_PORT=27999'],
        key: 'PORT',
        processEnv: { PORT: '4100' },
      }),
    ).toBe('4100');
  });

  it('lets the root set NODE_ENV', () => {
    expect(
      serverValue({ rootValues: ['NODE_ENV=test'], key: 'NODE_ENV' }),
    ).toBe('test');
  });
});
