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

  it('reports a healthy machine ready with exit 0, and checks this machine without ssh', () => {
    const remote = cloneChurch({ name: 'remote' });
    writeHosts({
      content: {
        machines: [machine({ name: 'machine-a', clonePath: remote })],
      },
    });

    const result = run();

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        'this machine (here)',
        '  pass  reachable: checked here, without ssh',
        '  pass  clone: <sandbox>/local is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        '  verdict: ready',
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        '  verdict: ready',
        '',
        'ready: this machine, machine-a',
        '',
      ].join('\n'),
    );
    const targets = sshCalls().map((call) => call.split(' ')[0]);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((target) => target === 'tester@machine-a')).toBe(true);
  });

  it('warns on a dirty working tree and on develop behind origin/develop, saying to pull', () => {
    const remote = cloneChurch({ name: 'remote' });
    writeFileSync(join(local, 'notes.txt'), 'draft\n');
    writeFileSync(
      join(local, 'package.json'),
      '{ "name": "church", "x": 1 }\n',
    );
    const upstream = cloneChurch({ name: 'upstream' });
    commit({ cwd: upstream, message: 'one' });
    commit({ cwd: upstream, message: 'two' });
    git({ cwd: upstream, args: ['push', '-q', 'origin', 'develop'] });
    // The remote clone fetched origin but never pulled; this one never fetched.
    git({ cwd: remote, args: ['fetch', '-q', 'origin'] });
    writeHosts({
      content: {
        machines: [machine({ name: 'machine-a', clonePath: remote })],
      },
    });

    const result = run();

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        'this machine (here)',
        '  pass  reachable: checked here, without ssh',
        '  pass  clone: <sandbox>/local is a church clone',
        '  warn  develop: develop is behind origin/develop, which has commits not fetched yet; fix: run git pull on develop in the clone',
        '  warn  working tree: 2 uncommitted changes; fix: commit or stash them in <sandbox>/local',
        '  verdict: ready with warnings',
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  warn  develop: develop is 2 commits behind origin/develop; fix: run git pull on develop in the clone',
        '  pass  working tree: clean',
        '  verdict: ready with warnings',
        '',
        'ready with warnings: this machine, machine-a',
        '',
      ].join('\n'),
    );
  });

  it('fails a clone path that is missing or not a church clone', () => {
    const other = join(sandbox, 'other');
    execFileSync('git', ['init', '-q', '-b', 'develop', other]);
    writeFileSync(
      join(other, 'package.json'),
      '{ "name": "something-else" }\n',
    );
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: join(sandbox, 'gone') }),
          machine({ name: 'machine-b', clonePath: other }),
        ],
      },
    });

    const result = run();

    expect(result.status).toBe(1);
    const fix = 'or correct clonePath in the hosts file';
    expect(result.stdout).toBe(
      [
        'this machine (here)',
        '  pass  reachable: checked here, without ssh',
        '  pass  clone: <sandbox>/local is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        '  verdict: ready',
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        `  fail  clone: <sandbox>/gone does not exist; fix: clone the repository at <sandbox>/gone, ${fix}`,
        '  verdict: not ready',
        'machine-b (tester@machine-b)',
        '  pass  reachable: connected over ssh',
        `  fail  clone: <sandbox>/other is not a church clone; fix: clone the repository at <sandbox>/other, ${fix}`,
        '  verdict: not ready',
        '',
        'ready: this machine',
        'not ready: machine-a, machine-b',
        '',
      ].join('\n'),
    );
  });

  it.each([
    [
      { machines: [{ name: 'machine-a' }] },
      'machines[0].ssh must be a non-empty string',
    ],
    [
      {
        machines: [
          { ...machine({ name: 'm', clonePath: '/c' }), services: 'cloud' },
        ],
      },
      'machines[0].services must be "local" or "tunnel"',
    ],
    [
      {
        machines: [
          { ...machine({ name: 'm', clonePath: '/c' }), services: 'tunnel' },
        ],
      },
      'machines[0].tunnelPostgresPort must be a positive integer',
    ],
    [
      {
        machines: [
          { ...machine({ name: 'm', clonePath: '/c' }), workerCap: 0 },
        ],
      },
      'machines[0].workerCap must be a positive integer',
    ],
    [
      { machines: [machine({ name: 'm', clonePath: 'relative/path' })] },
      'machines[0].clonePath must be absolute or start with ~/',
    ],
    [
      {
        machines: [
          machine({ name: 'm', clonePath: '/c' }),
          machine({ name: 'm', clonePath: '/d' }),
        ],
      },
      'machines[1].name repeats the name "m"',
    ],
    [
      { machines: [{ ...machine({ name: 'm', clonePath: '/c' }), port: 1 }] },
      'machines[0].port is not a known field',
    ],
    [{ local: { name: 'here' } }, 'local.services must be "local" or "tunnel"'],
    ['{ "machines": [', 'is not valid JSON'],
  ])('refuses a malformed hosts file, naming the field (%#)', (content, problem) => {
    writeHosts({ content });

    const result = run();

    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toStartWith(
      `✖ <sandbox>/local/.git/church-hosts.json: ${problem}`,
    );
    expect(sshCalls()).toEqual([]);
  });

  it('sends no command that writes, fetches or starts anything', () => {
    const remote = cloneChurch({ name: 'remote' });
    writeFileSync(join(remote, 'notes.txt'), 'draft\n');
    writeHosts({
      content: {
        machines: [machine({ name: 'machine-a', clonePath: remote })],
      },
    });
    const before = git({ cwd: remote, args: ['for-each-ref'] });

    run();

    const calls = sshCalls();
    expect(calls.length).toBeGreaterThan(0);
    const writes = [
      /\bgit\b[^;&|]*?'(fetch|pull|push|commit|checkout|switch|reset|stash|merge|rebase|gc)'/,
      /\b(docker|rm|mv|mkdir|touch|tee)\b/,
      />(?!&|\/dev\/null)/,
    ];
    const writing = calls.filter((call) =>
      writes.some((write) => write.test(call)),
    );
    expect(writing).toEqual([]);
    expect(calls.some((call) => call.includes('ls-remote'))).toBe(true);
    expect(git({ cwd: remote, args: ['for-each-ref'] })).toBe(before);
    expect(git({ cwd: remote, args: ['status', '--porcelain'] })).toBe(
      '?? notes.txt',
    );
  });

  it('checks a single machine by name, and refuses an unknown name', () => {
    const remote = cloneChurch({ name: 'remote' });
    unreachable({ targets: ['tester@machine-b'] });
    writeHosts({
      content: {
        local: { name: 'desk', services: 'local', workerCap: 3 },
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          machine({ name: 'machine-b', clonePath: remote }),
        ],
      },
    });

    const one = run({ args: ['machine-a'] });

    expect(one.status).toBe(0);
    expect(one.stdout).toBe(
      [
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        '  verdict: ready',
        '',
        'ready: machine-a',
        '',
      ].join('\n'),
    );
    expect(run({ args: ['desk'] }).stdout).toStartWith('desk (here)\n');

    const unknown = run({ args: ['machine-z'] });

    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toBe(
      '✖ no machine named "machine-z"; known: desk, machine-a, machine-b\n',
    );
  });

  it('fails a machine that does not answer within the timeout', () => {
    writeFileSync(join(sandbox, 'slow'), 'tester@machine-a\n');
    writeHosts({
      content: { machines: [machine({ name: 'machine-a', clonePath: '/c' })] },
    });

    const result = run({
      args: ['machine-a'],
      env: { CHURCH_HOSTS_CHECK_TIMEOUT_SECONDS: '0.5' },
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      [
        'machine-a (tester@machine-a)',
        '  fail  reachable: no answer within 0.5s; fix: check that the machine is up and not overloaded',
        '  verdict: not ready',
        '',
        'not ready: machine-a',
        '',
      ].join('\n'),
    );
  });

  it('checks this machine alone when there is no hosts file', () => {
    const result = run();

    expect(result.status).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe(
      'no hosts file at <sandbox>/local/.git/church-hosts.json; checking this machine only (see tooling/hosts/church-hosts.example.json)',
    );
    expect(sshCalls()).toEqual([]);
  });
});
