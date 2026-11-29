import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';

/**
 * Drives the real `hosts:check` script from a temporary clone, with `ssh`
 * replaced on PATH by a recording fake. The fake refuses the targets listed
 * in `unreachable`, and otherwise runs the remote command here, as ssh would
 * on the remote machine, so a "remote machine" is a temporary clone in the
 * sandbox.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const CHECK = resolve(REPO_ROOT, 'tooling/hosts/check.ts');
const HOSTS_FILE = 'church-hosts.json';

let sandbox: string;
let bin: string;
let origin: string;
let local: string;

interface GitInput {
  cwd: string;
  args: string[];
}

function git({ cwd, args }: GitInput): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd, encoding: 'utf8' },
  ).trim();
}

interface CloneInput {
  name: string;
}

/** A church clone of `origin` in the sandbox, on `develop`. */
function cloneChurch({ name }: CloneInput): string {
  const path = join(sandbox, name);
  execFileSync('git', ['clone', '-q', '-b', 'develop', origin, path]);
  return path;
}

interface CommitInput {
  cwd: string;
  message: string;
}

function commit({ cwd, message }: CommitInput): void {
  git({ cwd, args: ['commit', '-q', '--allow-empty', '-m', message] });
}

interface HostsInput {
  content: unknown;
}

function writeHosts({ content }: HostsInput): void {
  const text =
    typeof content === 'string' ? content : JSON.stringify(content, null, 2);
  writeFileSync(join(local, '.git', HOSTS_FILE), text);
}

interface MachineInput {
  name: string;
  clonePath: string;
  ssh?: string;
}

function machine({ name, clonePath, ssh = `tester@${name}` }: MachineInput) {
  return { name, ssh, clonePath, services: 'local', workerCap: 2 };
}

interface RunInput {
  args?: string[];
  env?: Record<string, string>;
}

function run({ args = [], env = {} }: RunInput = {}) {
  const result = spawnSync(process.execPath, [CHECK, ...args], {
    cwd: local,
    encoding: 'utf8',
    env: {
      FAKE_SSH_DIR: sandbox,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      HOME: sandbox,
      PATH: bin,
      ...env,
    },
  });
  return {
    status: result.status,
    stdout: result.stdout.replaceAll(sandbox, '<sandbox>'),
    stderr: result.stderr.replaceAll(sandbox, '<sandbox>'),
  };
}

function sshCalls(): string[] {
  try {
    const log = readFileSync(join(sandbox, 'ssh.log'), 'utf8');
    return log.split('\0').filter((call) => call !== '');
  } catch {
    return [];
  }
}

interface UnreachableInput {
  targets: string[];
}

function unreachable({ targets }: UnreachableInput): void {
  writeFileSync(join(sandbox, 'unreachable'), `${targets.join('\n')}\n`);
}

// ssh joins its remote arguments with spaces and hands them to the remote
// user's shell; the fake does the same, here.
const FAKE_SSH = `#!/bin/sh
dir="$FAKE_SSH_DIR"
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
target="$1"
shift
printf '%s %s\\0' "$target" "$*" >> "$dir/ssh.log"
if [ -f "$dir/unreachable" ] && grep -qxF "$target" "$dir/unreachable"; then
  echo "ssh: Could not resolve hostname \${target#*@}: Name or service not known" >&2
  exit 255
fi
if [ -f "$dir/slow" ] && grep -qxF "$target" "$dir/slow"; then
  exec sleep 30
fi
exec /bin/sh -c "$*"
`;

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-hosts-')));
  bin = join(sandbox, 'bin');
  origin = join(sandbox, 'origin.git');
  mkdirSync(bin);
  for (const tool of ['git', 'bash', 'sh', 'cat', 'grep', 'sleep']) {
    symlinkSync(Bun.which(tool) as string, join(bin, tool));
  }
  const fakeSsh = join(bin, 'ssh');
  writeFileSync(fakeSsh, FAKE_SSH);
  chmodSync(fakeSsh, 0o755);

  const seed = join(sandbox, 'seed');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'develop', origin]);
  execFileSync('git', ['init', '-q', '-b', 'develop', seed]);
  writeFileSync(join(seed, 'package.json'), '{ "name": "church" }\n');
  git({ cwd: seed, args: ['add', 'package.json'] });
  commit({ cwd: seed, message: 'init' });
  git({ cwd: seed, args: ['remote', 'add', 'origin', origin] });
  git({ cwd: seed, args: ['push', '-q', 'origin', 'develop'] });
  local = cloneChurch({ name: 'local' });
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('hosts:check', () => {
  it('reports a machine whose ssh target fails to connect as not ready and exits non-zero', () => {
    unreachable({ targets: ['tester@machine-a'] });
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: join(sandbox, 'remote') }),
        ],
      },
    });

    const result = run();

    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      [
        'this machine (here)',
        '  pass  reachable: checked here, without ssh',
        '  pass  clone: <sandbox>/local is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        '  verdict: ready',
        'machine-a (tester@machine-a)',
        '  fail  reachable: ssh: Could not resolve hostname machine-a: Name or service not known; fix: check the ssh target, its name resolution and the key it accepts',
        '  verdict: not ready',
        '',
        'ready: this machine',
        'not ready: machine-a',
        '',
      ].join('\n'),
    );
    expect(sshCalls()).toHaveLength(1);
  });
});
