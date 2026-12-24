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
 * Drives the real `wrapper:cleanup` script from a temporary clone of a bare
 * `origin`. `gh` is a fake serving recorded REST responses; `ssh` is a fake
 * that runs the remote command here, as ssh would on the remote machine, so
 * a "remote machine" is another temporary clone; `bun` is a fake that
 * answers `bun run db:prune` with a recorded report.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const CLEANUP = resolve(REPO_ROOT, 'tooling/wrapper/cleanup.ts');
const WRAPPER = 900;
const INTEGRATION = `spec/${WRAPPER}-ticket-batch`;
const ISSUES = 'repos/{owner}/{repo}/issues';
const PULLS = 'repos/{owner}/{repo}/pulls';
const HOSTS_FILE = 'church-hosts.json';
// GitHub's snake_case response fields.
const SUB_ISSUES_SUMMARY = 'sub_issues_summary';
const DEPENDENCIES_SUMMARY = 'issue_dependencies_summary';
const TOTAL_BLOCKED_BY = 'total_blocked_by';
const HEADER_DRY = `Wrapper #${WRAPPER} cleanup: dry run; --apply deletes`;
const HEADER_APPLY = `Wrapper #${WRAPPER} cleanup: --apply`;
const DB_PRUNE_LOCAL = [
  '  db:prune (dry run) exited 0:',
  '    db:prune: no stale worktree databases or buckets',
];

let sandbox: string;
let bin: string;
let origin: string;
let local: string;
let responses: Record<string, unknown>;

interface GitInput {
  cwd?: string;
  args: string[];
}

function git({ cwd = local, args }: GitInput): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd, encoding: 'utf8' },
  ).trim();
}

interface Ticket {
  number: number;
  title: string;
}

interface ServeInput {
  tickets: Ticket[];
}

function restIssue({ number, title }: Ticket) {
  return {
    number,
    title,
    state: 'open',
    [SUB_ISSUES_SUMMARY]: { total: 0 },
    [DEPENDENCIES_SUMMARY]: { [TOTAL_BLOCKED_BY]: 0 },
  };
}

function writeResponses(): void {
  writeFileSync(join(sandbox, 'responses.json'), JSON.stringify(responses));
}

/** Records the REST answers for a wrapper whose sub-issues are `tickets`. */
function serve({ tickets }: ServeInput): void {
  responses[`${ISSUES}/${WRAPPER}`] = {
    number: WRAPPER,
    title: 'Wrapper: test',
    state: 'open',
    body: '',
  };
  responses[`${ISSUES}/${WRAPPER}/sub_issues?per_page=100`] =
    tickets.map(restIssue);
  writeResponses();
}

interface PullInput {
  branch: string;
  pulls: { number: number; state: 'open' | 'closed' }[];
}

/** Records the pull requests whose head is `branch`. */
function servePulls({ branch, pulls }: PullInput): void {
  const head = `{owner}:${encodeURIComponent(branch)}`;
  responses[`${PULLS}?head=${head}&state=all&per_page=100`] = pulls;
  writeResponses();
}

interface BranchInput {
  cwd?: string;
  name: string;
  /** Merged into develop-modules on origin, as a merged PR would be. */
  merged?: boolean;
  /** Pushed to origin. */
  pushed?: boolean;
}

/** A branch off develop-modules with one commit of its own. */
function branch({
  cwd = local,
  name,
  merged = false,
  pushed = false,
}: BranchInput): void {
  git({ cwd, args: ['checkout', '-q', '-b', name, 'develop-modules'] });
  git({
    cwd,
    args: ['commit', '-q', '--allow-empty', '-m', `work on ${name}`],
  });
  if (pushed) git({ cwd, args: ['push', '-q', 'origin', name] });
  git({ cwd, args: ['checkout', '-q', 'develop-modules'] });
  if (merged) {
    git({ cwd, args: ['merge', '-q', '--no-ff', '-m', `Merge ${name}`, name] });
    git({ cwd, args: ['push', '-q', 'origin', 'develop-modules'] });
  }
}

interface CloneInput {
  name: string;
}

/** Another machine's clone of origin, reached through the fake ssh. */
function remoteClone({ name }: CloneInput): string {
  const path = join(sandbox, name);
  execFileSync('git', ['clone', '-q', '-b', 'develop-modules', origin, path]);
  return path;
}

interface MachineInput {
  name: string;
  clonePath: string;
  /** A shared machine uses the shared services host (ADR-0018). */
  services?: 'local' | 'shared';
}

interface HostsInput {
  machines: MachineInput[];
}

function writeHosts({ machines }: HostsInput): void {
  const content = {
    machines: machines.map(({ name, clonePath, services = 'local' }) => ({
      name,
      ssh: `user@${name}`,
      clonePath,
      services,
      workerCap: 1,
    })),
  };
  writeFileSync(join(local, '.git', HOSTS_FILE), JSON.stringify(content));
}

interface HeadsInput {
  cwd?: string;
}

function heads({ cwd = local }: HeadsInput = {}): string[] {
  return git({
    cwd,
    args: ['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads/'],
  })
    .split('\n')
    .filter((line) => line !== '');
}

function originHeads(): string[] {
  return git({
    cwd: origin,
    args: ['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/heads/'],
  })
    .split('\n')
    .filter((line) => line !== '');
}

interface RunInput {
  args?: string[];
}

function run({ args = [] }: RunInput = {}) {
  const result = spawnSync(
    process.execPath,
    [CLEANUP, String(WRAPPER), ...args],
    {
      cwd: local,
      encoding: 'utf8',
      env: {
        FAKE_DIR: sandbox,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        HOME: sandbox,
        PATH: bin,
      },
    },
  );
  return {
    status: result.status,
    stdout: result.stdout.replaceAll(sandbox, '<sandbox>'),
    stderr: result.stderr.replaceAll(sandbox, '<sandbox>'),
  };
}

function calls(tool: string): string[] {
  try {
    const log = readFileSync(join(sandbox, `${tool}.log`), 'utf8');
    return log.split('\0').filter((call) => call !== '');
  } catch {
    return [];
  }
}

const FAKE_GH = `
import { appendFileSync, readFileSync } from 'node:fs';
const dir = process.env.FAKE_DIR;
const args = process.argv.slice(2);
appendFileSync(dir + '/gh.log', args.join(' ') + '\\0');
const responses = JSON.parse(readFileSync(dir + '/responses.json', 'utf8'));
const endpoint = args[0] === 'api' ? args[args.length - 1] : undefined;
if (endpoint === undefined || !(endpoint in responses)) {
  console.error('fake gh: no response for ' + args.join(' '));
  process.exit(1);
}
console.log(JSON.stringify(responses[endpoint]));
`;

// ssh joins its remote arguments with spaces and hands them to the remote
// user's shell; the fake does the same, here.
const FAKE_SSH = `#!/bin/sh
dir="$FAKE_DIR"
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
target="$1"
shift
printf '%s\\0' "$target" >> "$dir/ssh.log"
if [ -f "$dir/unreachable" ] && grep -qxF "$target" "$dir/unreachable"; then
  echo "ssh: Could not resolve hostname \${target#*@}: Name or service not known" >&2
  exit 255
fi
exec /bin/sh -c "$*"
`;

// Answers \`bun run db:prune\` as a dry run with nothing stale, naming the
// clone it ran in; FAKE_DIR/prune-<dir name> overrides the report.
const FAKE_BUN = `#!/bin/sh
[ "$*" = "run db:prune" ] || { echo "fake bun: unexpected $*" >&2; exit 2; }
printf '%s\\0' "$PWD" >> "$FAKE_DIR/bun.log"
report="$FAKE_DIR/prune-\${PWD##*/}"
if [ -f "$report" ]; then cat "$report"; exit 0; fi
echo "db:prune: no stale worktree databases or buckets"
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
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-cleanup-')));
  bin = join(sandbox, 'bin');
  origin = join(sandbox, 'origin.git');
  local = join(sandbox, 'church');
  responses = {};
  mkdirSync(bin);
  for (const tool of ['git', 'bash', 'sh', 'cat', 'grep']) {
    symlinkSync(Bun.which(tool) as string, join(bin, tool));
  }
  fake({ name: 'gh', script: `#!${process.execPath}\n${FAKE_GH}` });
  fake({ name: 'ssh', script: FAKE_SSH });
  fake({ name: 'bun', script: FAKE_BUN });

  execFileSync('git', [
    'init',
    '-q',
    '--bare',
    '-b',
    'develop-modules',
    origin,
  ]);
  execFileSync('git', ['init', '-q', '-b', 'develop-modules', local]);
  git({ args: ['remote', 'add', 'origin', origin] });
  git({ args: ['commit', '-q', '--allow-empty', '-m', 'init'] });
  git({ args: ['push', '-q', '-u', 'origin', 'develop-modules'] });
  serve({
    tickets: [
      { number: 901, title: 'Merged ticket' },
      { number: 902, title: 'Unmerged ticket' },
    ],
  });
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('wrapper:cleanup', () => {
  it('deletes a merged ticket branch here and on origin with --apply', () => {
    branch({ name: 'feat/901-merged', merged: true, pushed: true });

    const result = run({ args: ['--apply'] });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        'this machine (here)',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual(['develop-modules']);
    expect(originHeads()).toEqual(['develop-modules']);
  });

  it('keeps an unmerged ticket branch and lists it with its reason', () => {
    branch({ name: 'feat/901-merged', merged: true });
    branch({ name: 'fix/902-unmerged', pushed: true });

    const result = run({ args: ['--apply'] });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  keep          fix/902-unmerged (not merged into origin/develop-modules)',
        'this machine (here)',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        '  keep          fix/902-unmerged (not merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual(['develop-modules', 'fix/902-unmerged']);
    expect(originHeads()).toEqual(['develop-modules', 'fix/902-unmerged']);
  });

  it('deletes nothing in a dry run and says what --apply would delete', () => {
    branch({ name: 'feat/901-merged', merged: true, pushed: true });
    branch({ name: 'fix/902-unmerged' });

    const result = run();

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_DRY,
        'origin',
        '  would delete  feat/901-merged (merged into origin/develop-modules)',
        'this machine (here)',
        '  would delete  feat/901-merged (merged into origin/develop-modules)',
        '  keep          fix/902-unmerged (not merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual([
      'develop-modules',
      'feat/901-merged',
      'fix/902-unmerged',
    ]);
    expect(originHeads()).toEqual(['develop-modules', 'feat/901-merged']);
  });

  it('leaves branches outside the run alone, merged or not', () => {
    branch({ name: 'feat/950-other-wrapper', merged: true, pushed: true });
    branch({ name: 'chore/tidy-up', merged: true });

    const result = run({ args: ['--apply'] });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  branches      none of the run',
        'this machine (here)',
        '  branches      none of the run',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual([
      'chore/tidy-up',
      'develop-modules',
      'feat/950-other-wrapper',
    ]);
    expect(originHeads()).toEqual([
      'develop-modules',
      'feat/950-other-wrapper',
    ]);
  });

  it('deletes the integration branch once develop-modules contains it', () => {
    git({ args: ['checkout', '-q', '-b', INTEGRATION, 'develop-modules'] });
    git({ args: ['commit', '-q', '--allow-empty', '-m', 'batch'] });
    git({ args: ['push', '-q', 'origin', INTEGRATION] });
    git({ args: ['checkout', '-q', 'develop-modules'] });
    git({ args: ['merge', '-q', '--no-ff', '-m', 'Merge batch', INTEGRATION] });
    git({ args: ['push', '-q', 'origin', 'develop-modules'] });

    const result = run({ args: ['--apply'] });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        `  deleted       ${INTEGRATION} (merged into origin/develop-modules)`,
        'this machine (here)',
        `  deleted       ${INTEGRATION} (merged into origin/develop-modules)`,
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(originHeads()).toEqual(['develop-modules']);
  });

  it('gives a machine reached over ssh the same treatment', () => {
    branch({ name: 'feat/901-merged', merged: true });
    const server = remoteClone({ name: 'example-server-clone' });
    const mergedTip = git({ args: ['rev-parse', 'feat/901-merged'] });
    git({ cwd: server, args: ['branch', 'feat/901-merged', mergedTip] });
    branch({ cwd: server, name: 'fix/902-unmerged' });
    writeHosts({ machines: [{ name: 'example-server', clonePath: server }] });

    const dry = run();

    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain(
      [
        'example-server (user@example-server)',
        '  would delete  feat/901-merged (merged into origin/develop-modules)',
        '  keep          fix/902-unmerged (not merged into origin/develop-modules)',
      ].join('\n'),
    );
    expect(heads({ cwd: server })).toEqual([
      'develop-modules',
      'feat/901-merged',
      'fix/902-unmerged',
    ]);

    const result = run({ args: ['--apply'] });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  branches      none of the run',
        'this machine (here)',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        'example-server (user@example-server)',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        '  keep          fix/902-unmerged (not merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        '  db:prune (dry run) exited 0:',
        '    db:prune: no stale worktree databases or buckets',
        '',
      ].join('\n'),
    );
    expect(heads({ cwd: server })).toEqual([
      'develop-modules',
      'fix/902-unmerged',
    ]);
    // Dry run: inventory and db:prune; --apply adds the deletion and its check.
    expect(calls('ssh')).toEqual(Array(6).fill('user@example-server'));
  });

  it('reports each machine’s extra worktrees and db:prune dry run, deleting neither', () => {
    branch({ name: 'feat/901-merged', merged: true });
    git({
      args: [
        'worktree',
        'add',
        '-q',
        join(sandbox, 'wt-901'),
        'feat/901-merged',
      ],
    });
    git({
      args: ['worktree', 'add', '-q', '--detach', join(sandbox, 'wt-probe')],
    });
    const server = remoteClone({ name: 'example-server-clone' });
    git({
      cwd: server,
      args: [
        'worktree',
        'add',
        '-q',
        '-b',
        'fix/902-unmerged',
        join(sandbox, 'example-server-wt-902'),
      ],
    });
    writeHosts({ machines: [{ name: 'example-server', clonePath: server }] });
    writeFileSync(
      join(sandbox, 'prune-example-server-clone'),
      [
        'db:prune: 1 stale worktree database',
        '  church_old_ticket_dev',
        'Run with -- --apply to drop them.',
        '',
      ].join('\n'),
    );

    const result = run({ args: ['--apply'] });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  branches      none of the run',
        'this machine (here)',
        '  keep          feat/901-merged (checked out in <sandbox>/wt-901)',
        '  worktree      <sandbox>/wt-901 (feat/901-merged)',
        '  worktree      <sandbox>/wt-probe (detached)',
        ...DB_PRUNE_LOCAL,
        'example-server (user@example-server)',
        '  keep          fix/902-unmerged (checked out in <sandbox>/example-server-wt-902)',
        '  worktree      <sandbox>/example-server-wt-902 (fix/902-unmerged)',
        '  db:prune (dry run) exited 0:',
        '    db:prune: 1 stale worktree database',
        '      church_old_ticket_dev',
        '    Run with -- --apply to drop them.',
        '',
      ].join('\n'),
    );
    // Machines are asked in parallel, so either may be logged first.
    expect(calls('bun').sort()).toEqual([local, server].sort());
    expect(heads()).toEqual(['develop-modules', 'feat/901-merged']);
    expect(
      git({ args: ['worktree', 'list', '--porcelain'] })
        .split('\n')
        .filter((text) => text.startsWith('worktree ')),
    ).toHaveLength(3);
  });

  // In shared mode db:prune selects only this machine's prefixed databases.
  it('runs the db:prune dry run on a shared-mode machine too', () => {
    const shared = remoteClone({ name: 'shared-clone' });
    writeHosts({
      machines: [{ name: 'shared', clonePath: shared, services: 'shared' }],
    });

    const result = run();

    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_DRY,
        'origin',
        '  branches      none of the run',
        'this machine (here)',
        '  branches      none of the run',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        'shared (user@shared)',
        '  branches      none of the run',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(calls('bun').sort()).toEqual([local, shared].sort());
  });

  it('deletes a throwaway branch whose pull request is closed and keeps the rest', () => {
    branch({ name: 'tmp/closed-proof', pushed: true });
    branch({ name: 'throwaway/open-proof' });
    branch({ name: 'throwaway/no-pr' });
    branch({ name: 'tmp/merged-proof', merged: true });
    servePulls({
      branch: 'tmp/closed-proof',
      pulls: [{ number: 41, state: 'closed' }],
    });
    servePulls({
      branch: 'throwaway/open-proof',
      pulls: [
        { number: 42, state: 'closed' },
        { number: 43, state: 'open' },
      ],
    });
    servePulls({ branch: 'throwaway/no-pr', pulls: [] });

    const result = run({ args: ['--apply'] });

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  deleted       tmp/closed-proof (PR #41 closed)',
        'this machine (here)',
        '  keep          throwaway/no-pr (not merged into origin/develop-modules, and it has no pull request)',
        '  keep          throwaway/open-proof (not merged into origin/develop-modules, and PR #43 is open)',
        '  deleted       tmp/closed-proof (PR #41 closed)',
        '  deleted       tmp/merged-proof (merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual([
      'develop-modules',
      'throwaway/no-pr',
      'throwaway/open-proof',
    ]);
    // Only unmerged throwaway branches are looked up, once each.
    expect(calls('gh').filter((call) => call.includes('/pulls'))).toEqual(
      ['throwaway/no-pr', 'throwaway/open-proof', 'tmp/closed-proof'].map(
        (name) =>
          `api ${PULLS}?head={owner}:${encodeURIComponent(name)}&state=all&per_page=100`,
      ),
    );
    expect(originHeads()).toEqual(['develop-modules']);
  });

  it('reports a machine it cannot reach, still cleans the others and exits 1', () => {
    branch({ name: 'feat/901-merged', merged: true });
    writeHosts({
      machines: [{ name: 'example-server', clonePath: '~/church' }],
    });
    writeFileSync(join(sandbox, 'unreachable'), 'user@example-server\n');

    const result = run({ args: ['--apply'] });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe(
      [
        HEADER_APPLY,
        'origin',
        '  branches      none of the run',
        'this machine (here)',
        '  deleted       feat/901-merged (merged into origin/develop-modules)',
        '  worktrees     none besides the clone',
        ...DB_PRUNE_LOCAL,
        'example-server (user@example-server)',
        '  unreachable   ssh: Could not resolve hostname example-server: Name or service not known',
        '',
      ].join('\n'),
    );
    expect(heads()).toEqual(['develop-modules']);
  });
});
