import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  SHARED_DATABASE_PASSWORD,
  SHARED_DATABASE_SERVER,
  sharedValuesContent,
} from './shared-values-fixture';

/**
 * Drives the real shared-compose wrapper and the `db:start` command built on
 * it from a primary checkout and from a linked worktree, with `docker`
 * replaced on PATH by a recorder.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const SHARED_COMPOSE = resolve(REPO_ROOT, 'tooling/worktree/shared-compose.sh');
const START_SERVICES = resolve(REPO_ROOT, 'tooling/worktree/start-services.sh');

let sandbox: string;
let primary: string;
let feature: string;
let log: string;

interface GitInput {
  cwd: string;
  args: string[];
}

function git(input: GitInput): void {
  execFileSync('git', input.args, { cwd: input.cwd, stdio: 'ignore' });
}

interface RunInput {
  cwd: string;
  args: string[];
}

interface ScriptRunInput extends RunInput {
  script: string;
}

interface ScriptResult {
  status: number | null;
  output: string;
}

function runScript(input: ScriptRunInput): ScriptResult {
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${sandbox}:${process.env.PATH}`,
  };
  delete env.GIT_DIR;
  const result = spawnSync('sh', [input.script, ...input.args], {
    cwd: input.cwd,
    encoding: 'utf8',
    env,
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

/** Docker's recorded command line, or undefined when it never ran. */
function dockerCall(): string | undefined {
  return existsSync(log) ? readFileSync(log, 'utf8').trim() : undefined;
}

function run(input: RunInput): string {
  const result = runScript({ ...input, script: SHARED_COMPOSE });
  expect(result.status, result.output).toBe(0);
  return dockerCall() ?? '';
}

interface SharedValuesInput {
  content: string;
}

function writeSharedValues(input: SharedValuesInput): void {
  writeFileSync(join(primary, '.git', 'church-shared.env'), input.content);
}

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-compose-')));
  primary = join(sandbox, 'church');
  feature = join(sandbox, 'church.feature');
  log = join(sandbox, 'docker.log');

  writeFileSync(join(sandbox, 'docker'), `#!/bin/sh\necho "$*" > "${log}"\n`);
  chmodSync(join(sandbox, 'docker'), 0o755);

  execFileSync('git', ['init', '-q', '-b', 'develop', primary]);
  git({
    cwd: primary,
    args: [
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'init',
    ],
  });
  git({
    cwd: primary,
    args: ['worktree', 'add', '-q', '-b', 'feature', feature],
  });
});

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

describe('shared-compose', () => {
  it("drives the primary checkout's compose file from a linked worktree", () => {
    expect(run({ cwd: feature, args: ['up', '--detach'] })).toBe(
      `compose --file ${primary}/docker-compose.yml up --detach`,
    );
  });

  it('drives the same file from the primary checkout and its subdirectories', () => {
    mkdirSync(join(primary, 'packages/db'), { recursive: true });

    expect(run({ cwd: join(primary, 'packages/db'), args: ['stop'] })).toBe(
      `compose --file ${primary}/docker-compose.yml stop`,
    );
  });
});

describe('db:start', () => {
  it("starts the primary checkout's services and waits until healthy in local mode", () => {
    const result = runScript({
      cwd: feature,
      args: [],
      script: START_SERVICES,
    });

    expect(result.status, result.output).toBe(0);
    expect(dockerCall()).toBe(
      `compose --file ${primary}/docker-compose.yml up --detach --wait`,
    );
  });

  it('starts nothing in shared mode and says shared services are in use', () => {
    writeSharedValues({
      content: sharedValuesContent({
        overrides: {
          CHURCH_SHARED_DATABASE_URL: `'${SHARED_DATABASE_SERVER}'`,
        },
      }),
    });

    const result = runScript({
      cwd: feature,
      args: [],
      script: START_SERVICES,
    });

    expect(result.status, result.output).toBe(0);
    expect(dockerCall()).toBeUndefined();
    expect(result.output).toContain(
      'Shared services are in use, PostgreSQL on db.shared.invalid:6543',
    );
    expect(result.output).not.toContain(SHARED_DATABASE_PASSWORD);
  });

  it('refuses shared mode without a machine slug, naming CHURCH_MACHINE', () => {
    writeSharedValues({
      content: sharedValuesContent({ omit: ['CHURCH_MACHINE'] }),
    });

    const result = runScript({
      cwd: feature,
      args: [],
      script: START_SERVICES,
    });

    expect(result.status).not.toBe(0);
    expect(dockerCall()).toBeUndefined();
    expect(result.output).toContain('CHURCH_MACHINE');
    expect(result.output).not.toContain('Shared services are in use');
  });

  it('treats an empty shared database URL as local mode', () => {
    writeSharedValues({
      content: sharedValuesContent({
        overrides: { CHURCH_SHARED_DATABASE_URL: '' },
      }),
    });

    const result = runScript({
      cwd: feature,
      args: [],
      script: START_SERVICES,
    });

    expect(result.status, result.output).toBe(0);
    expect(dockerCall()).toContain('up --detach --wait');
  });
});
