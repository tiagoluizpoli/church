import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:net';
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
const BUN_PIN = (
  JSON.parse(readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8')) as {
    packageManager: string;
  }
).packageManager.replace(/^bun@/, '');
/** The toolchain and access lines of a machine whose fakes all pass. */
const TOOLCHAIN_PASS = [
  `  pass  bun: ${BUN_PIN} matches the repository's pin`,
  '  pass  mise: 2026.9.0 is available',
  '  pass  gh: logged in',
  '  pass  worktrunk: default branch is develop',
];
/** The services and load lines of a local-mode machine whose fakes all pass. */
const SERVICES_PASS = [
  '  pass  services: local mode, and Docker 27.3.1 is usable',
  '  pass  dev ports: none is held by another stack',
];

interface LoadPassInput {
  workerCap: number;
}

/** The load line of a machine whose load fakes answer as idle. */
function loadPass({ workerCap }: LoadPassInput): string {
  return `  pass  load: CPU 10%, memory 25%, worker cap ${workerCap}: can start a worker`;
}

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

/** A church clone of `origin` in the sandbox, on `develop`, as worktrunk sets it up. */
function cloneChurch({ name }: CloneInput): string {
  const path = join(sandbox, name);
  execFileSync('git', ['clone', '-q', '-b', 'develop', origin, path]);
  git({ cwd: path, args: ['config', 'worktrunk.default-branch', 'develop'] });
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

interface ListenInput {
  port?: number;
}

/** A TCP listener on 127.0.0.1; port 0 picks a free one. */
function listen({ port = 0 }: ListenInput = {}): Promise<Server> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolvePromise(server));
  });
}

function portOf(server: Server): number {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('the listener has no TCP port');
  }
  return address.port;
}

/** A port nothing listens on: one a closed listener just held. */
async function closedPort(): Promise<number> {
  const server = await listen();
  const port = portOf(server);
  await new Promise((resolvePromise) => server.close(resolvePromise));
  return port;
}

interface LinesInput {
  stdout: string;
  check: string;
}

/** Every machine's line for one check, in report order. */
function checkLines({ stdout, check }: LinesInput): string[] {
  return stdout
    .split('\n')
    .filter((line) => /^ {2}(pass|warn|fail) /.test(line))
    .filter((line) => line.slice(8).startsWith(`${check}: `));
}

interface RemoteEnvInput {
  target: string;
  env: Record<string, string>;
}

/** Variables the fake ssh exports before it runs a command for `target`. */
function remoteEnv({ target, env }: RemoteEnvInput): void {
  const dir = join(sandbox, 'env');
  mkdirSync(dir, { recursive: true });
  const lines = Object.entries(env).map(
    ([key, value]) => `export ${key}='${value}'`,
  );
  writeFileSync(join(dir, target), `${lines.join('\n')}\n`);
}

interface WithoutInput {
  tool: string;
}

/** A copy of the fake PATH without `tool`. */
function binWithout({ tool }: WithoutInput): string {
  const dir = join(sandbox, `bin-without-${tool}`);
  mkdirSync(dir);
  for (const entry of readdirSync(bin)) {
    if (entry !== tool) symlinkSync(join(bin, entry), join(dir, entry));
  }
  return dir;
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
if [ -f "$dir/env/$target" ]; then . "$dir/env/$target"; fi
if [ -f "$dir/unreachable" ] && grep -qxF "$target" "$dir/unreachable"; then
  echo "ssh: Could not resolve hostname \${target#*@}: Name or service not known" >&2
  exit 255
fi
if [ -f "$dir/slow" ] && grep -qxF "$target" "$dir/slow"; then
  exec sleep 30
fi
exec /bin/sh -c "$*"
`;

// The toolchain fakes answer as a ready machine unless a variable says otherwise.
const FAKE_BUN = `#!/bin/sh
[ "$1" = --version ] && echo "\${FAKE_BUN_VERSION:-${BUN_PIN}}"
`;
const FAKE_MISE = `#!/bin/sh
[ "$1" = --version ] && echo "2026.9.0 linux-x64 (2026-09-01)"
`;
const FAKE_GH = `#!/bin/sh
[ "$1 $2" = "auth status" ] || exit 2
if [ "$FAKE_GH" = logged-out ]; then
  echo "You are not logged into any GitHub hosts. To log in, run: gh auth login" >&2
  exit 1
fi
echo "github.com"
echo "  ✓ Logged in to github.com account tester (keyring)"
`;

const FAKE_DOCKER = `#!/bin/sh
case "$1" in
  info)
    if [ "$FAKE_DOCKER" = down ]; then
      echo "Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?" >&2
      exit 1
    fi
    echo 27.3.1 ;;
  ps) printf '%s\\n' "$FAKE_DOCKER_PS" ;;
  *) exit 2 ;;
esac
`;
// Lists a listener on each port in FAKE_LISTENING, as ss -Hltn would.
// 4 cores, a 1-minute load of 0.40 and a quarter of 16 GB in use, unless
// FAKE_CORES, FAKE_LOAD or FAKE_MEM_AVAILABLE say otherwise.
const FAKE_NPROC = `#!/bin/sh
echo "\${FAKE_CORES:-4}"
`;
const FAKE_FREE = `#!/bin/sh
[ "$1" = -b ] || exit 2
echo "               total        used        free      shared  buff/cache   available"
echo "Mem:     16000000000  3000000000  9000000000   100000000  4000000000 \${FAKE_MEM_AVAILABLE:-12000000000}"
echo "Swap:     2000000000           0  2000000000"
`;
const FAKE_UPTIME = `#!/bin/sh
echo " 10:00:00 up 3 days,  2:00,  1 user,  load average: \${FAKE_LOAD:-0.40}, 0.58, 0.59"
`;
const FAKE_SS = `#!/bin/sh
[ "$1" = -Hltn ] || exit 2
for port in $FAKE_LISTENING; do
  echo "LISTEN 0      4096         0.0.0.0:$port      0.0.0.0:*"
done
`;

interface FakeInput {
  name: string;
  script: string;
}

function fake({ name, script }: FakeInput): void {
  const path = join(bin, name);
  writeFileSync(path, script);
  chmodSync(path, 0o755);
}

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-hosts-')));
  bin = join(sandbox, 'bin');
  origin = join(sandbox, 'origin.git');
  mkdirSync(bin);
  for (const tool of ['git', 'bash', 'sh', 'cat', 'grep', 'sleep']) {
    symlinkSync(Bun.which(tool) as string, join(bin, tool));
  }
  fake({ name: 'ssh', script: FAKE_SSH });
  fake({ name: 'bun', script: FAKE_BUN });
  fake({ name: 'mise', script: FAKE_MISE });
  fake({ name: 'gh', script: FAKE_GH });
  fake({ name: 'docker', script: FAKE_DOCKER });
  fake({ name: 'ss', script: FAKE_SS });
  fake({ name: 'nproc', script: FAKE_NPROC });
  fake({ name: 'free', script: FAKE_FREE });
  fake({ name: 'uptime', script: FAKE_UPTIME });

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
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 1 }),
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
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 1 }),
        '  verdict: ready',
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 2 }),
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
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 1 }),
        '  verdict: ready with warnings',
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  warn  develop: develop is 2 commits behind origin/develop; fix: run git pull on develop in the clone',
        '  pass  working tree: clean',
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 2 }),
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
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 1 }),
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
      // Docker is only asked about: `docker info` and `docker ps` read.
      /\bdocker\s+(?!(info|ps)\b)/,
      /\b(rm|mv|mkdir|touch|tee)\b/,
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
        ...TOOLCHAIN_PASS,
        ...SERVICES_PASS,
        loadPass({ workerCap: 2 }),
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

  it('fails a Bun version other than the repository pin, naming the fix', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({
      target: 'tester@machine-a',
      env: { FAKE_BUN_VERSION: '1.0.0' },
    });
    writeHosts({
      content: {
        machines: [machine({ name: 'machine-a', clonePath: remote })],
      },
    });

    const result = run({ args: ['machine-a'] });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      [
        'machine-a (tester@machine-a)',
        '  pass  reachable: connected over ssh',
        '  pass  clone: <sandbox>/remote is a church clone',
        '  pass  develop: matches origin/develop',
        '  pass  working tree: clean',
        `  fail  bun: 1.0.0, but the repository pins ${BUN_PIN}; fix: run mise install in <sandbox>/remote`,
        '  pass  mise: 2026.9.0 is available',
        '  pass  gh: logged in',
        '  pass  worktrunk: default branch is develop',
        ...SERVICES_PASS,
        loadPass({ workerCap: 2 }),
        '  verdict: not ready',
        '',
        'not ready: machine-a',
        '',
      ].join('\n'),
    );
  });

  it('fails mise and bun missing from the login shell, naming the fix', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({
      target: 'tester@machine-a',
      env: { PATH: binWithout({ tool: 'mise' }) },
    });
    remoteEnv({
      target: 'tester@machine-b',
      env: { PATH: binWithout({ tool: 'bun' }) },
    });
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          machine({ name: 'machine-b', clonePath: remote }),
        ],
      },
    });

    const a = run({ args: ['machine-a'] });
    const b = run({ args: ['machine-b'] });

    expect(a.status).toBe(1);
    expect(a.stdout.split('\n').slice(5, 7)).toEqual([
      `  pass  bun: ${BUN_PIN} matches the repository's pin`,
      "  fail  mise: not on the login shell's PATH; fix: install mise and activate it in the login shell's profile (mise activate bash, or its shims on PATH)",
    ]);
    expect(b.status).toBe(1);
    expect(b.stdout.split('\n').slice(5, 7)).toEqual([
      "  fail  bun: not on the login shell's PATH; fix: run mise install in <sandbox>/remote",
      '  pass  mise: 2026.9.0 is available',
    ]);
  });

  it('fails gh logged out, or not installed, naming the fix', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({ target: 'tester@machine-a', env: { FAKE_GH: 'logged-out' } });
    remoteEnv({
      target: 'tester@machine-b',
      env: { PATH: binWithout({ tool: 'gh' }) },
    });
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          machine({ name: 'machine-b', clonePath: remote }),
        ],
      },
    });

    const a = run({ args: ['machine-a'] });
    const b = run({ args: ['machine-b'] });

    expect(a.status).toBe(1);
    expect(a.stdout.split('\n')[7]).toBe(
      '  fail  gh: You are not logged into any GitHub hosts. To log in, run: gh auth login; fix: run gh auth login there',
    );
    expect(b.status).toBe(1);
    expect(b.stdout.split('\n')[7]).toBe(
      "  fail  gh: not on the login shell's PATH; fix: install the GitHub CLI there, then run gh auth login",
    );
  });

  it('fails a worktrunk default branch other than develop, or none, without setting it', () => {
    const remote = cloneChurch({ name: 'remote' });
    git({ cwd: remote, args: ['config', 'worktrunk.default-branch', 'main'] });
    git({
      cwd: local,
      args: ['config', '--unset', 'worktrunk.default-branch'],
    });
    writeHosts({
      content: {
        machines: [machine({ name: 'machine-a', clonePath: remote })],
      },
    });

    const result = run();

    expect(result.status).toBe(1);
    const lines = result.stdout.split('\n');
    const fix = 'fix: wt config state default-branch set develop, in';
    expect([lines[8], lines[21]]).toEqual([
      `  fail  worktrunk: no default branch is set, so worktrunk would detect one; ${fix} <sandbox>/local`,
      `  fail  worktrunk: default branch is main, not develop; ${fix} <sandbox>/remote`,
    ]);
    expect(
      spawnSync('git', ['config', 'worktrunk.default-branch'], { cwd: local })
        .status,
    ).toBe(1);
  });

  it('fails a tunnel-mode machine whose tunnelled PostgreSQL port does not answer', async () => {
    const remote = cloneChurch({ name: 'remote' });
    const open = await listen();
    const openPort = portOf(open);
    const shutPort = await closedPort();
    writeHosts({
      content: {
        machines: [
          {
            ...machine({ name: 'machine-a', clonePath: remote }),
            services: 'tunnel',
            tunnelPostgresPort: openPort,
          },
          {
            ...machine({ name: 'machine-b', clonePath: remote }),
            services: 'tunnel',
            tunnelPostgresPort: shutPort,
          },
        ],
      },
    });

    try {
      const a = run({ args: ['machine-a'] });
      const b = run({ args: ['machine-b'] });
      const noDocker =
        "a machine without Docker can't take workers until #1217";

      expect(checkLines({ stdout: a.stdout, check: 'services' })).toEqual([
        `  pass  services: tunnel mode, and the tunnelled PostgreSQL port ${openPort} answers`,
      ]);
      expect(a.status).toBe(0);
      expect(checkLines({ stdout: b.stdout, check: 'services' })).toEqual([
        `  fail  services: tunnel mode, but nothing answers on 127.0.0.1:${shutPort}; fix: correct tunnelPostgresPort in the hosts file; ${noDocker}`,
      ]);
      expect(b.status).toBe(1);
      expect(b.stdout).toEndWith('not ready: machine-b\n');
    } finally {
      open.close();
    }
  });

  it('fails a local-mode machine whose Docker is not usable, or missing', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({ target: 'tester@machine-a', env: { FAKE_DOCKER: 'down' } });
    remoteEnv({
      target: 'tester@machine-b',
      env: { PATH: binWithout({ tool: 'docker' }) },
    });
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          machine({ name: 'machine-b', clonePath: remote }),
        ],
      },
    });

    const a = run({ args: ['machine-a'] });
    const b = run({ args: ['machine-b'] });

    const noDocker = "a machine without Docker can't take workers until #1217";
    expect(a.status).toBe(1);
    expect(checkLines({ stdout: a.stdout, check: 'services' })).toEqual([
      `  fail  services: local mode, but Docker is not usable: Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?; fix: start Docker and let this user reach its socket; ${noDocker}`,
    ]);
    expect(b.status).toBe(1);
    expect(checkLines({ stdout: b.stdout, check: 'services' })).toEqual([
      `  fail  services: local mode, but docker is not on the login shell's PATH; fix: install Docker there; ${noDocker}`,
    ]);
  });

  it('warns on a dev port another stack holds, naming the fix, in local mode only', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({
      target: 'tester@machine-a',
      env: { FAKE_LISTENING: '22 1025 8025', FAKE_DOCKER_PS: '' },
    });
    writeHosts({
      content: {
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          {
            ...machine({ name: 'machine-b', clonePath: remote }),
            services: 'tunnel',
            tunnelPostgresPort: 1,
          },
        ],
      },
    });

    // This machine runs the repository's own stack; its ports are not a clash.
    const result = run({
      env: {
        FAKE_LISTENING: '22 5444 8025',
        FAKE_DOCKER_PS:
          '0.0.0.0:5444->5432/tcp, [::]:5444->5432/tcp\n0.0.0.0:8025->8025/tcp',
      },
    });

    expect(checkLines({ stdout: result.stdout, check: 'dev ports' })).toEqual([
      '  pass  dev ports: none is held by another stack',
      "  warn  dev ports: 1025 (mailpit), 8025 (mailpit) held by another stack; fix: stop what holds 1025, 8025 (ss -ltnp names it), or db:start's containers can't bind there",
    ]);
    expect(result.stdout).toContain(
      'machine-a (tester@machine-a)\n  pass  reachable',
    );
    expect(result.stdout).toContain('ready with warnings: machine-a\n');
  });

  it('says a machine at 75% load cannot start a worker, fails one at 85%, and prints the cap', () => {
    const remote = cloneChurch({ name: 'remote' });
    remoteEnv({ target: 'tester@machine-a', env: { FAKE_LOAD: '3.00' } });
    remoteEnv({
      target: 'tester@machine-b',
      env: { FAKE_MEM_AVAILABLE: '2400000000' },
    });
    remoteEnv({ target: 'tester@machine-c', env: { FAKE_LOAD: '3.40' } });
    writeHosts({
      content: {
        local: { name: 'desk', services: 'local', workerCap: 3 },
        machines: [
          machine({ name: 'machine-a', clonePath: remote }),
          machine({ name: 'machine-b', clonePath: remote }),
          machine({ name: 'machine-c', clonePath: remote }),
        ],
      },
    });

    const result = run();

    expect(result.status).toBe(1);
    expect(checkLines({ stdout: result.stdout, check: 'load' })).toEqual([
      loadPass({ workerCap: 3 }),
      "  warn  load: CPU 75%, memory 25%, worker cap 2: can't start a worker at or above 70%; fix: wait for the load to drop below 70% before placing a worker there",
      '  fail  load: CPU 10%, memory 85%, worker cap 2: at or above the 80% ceiling; fix: move or stop work there until the load drops below 80%',
      '  fail  load: CPU 85%, memory 25%, worker cap 2: at or above the 80% ceiling; fix: move or stop work there until the load drops below 80%',
    ]);
    expect(result.stdout).toEndWith(
      [
        'ready: desk',
        'ready with warnings: machine-a',
        'not ready: machine-b, machine-c',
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
