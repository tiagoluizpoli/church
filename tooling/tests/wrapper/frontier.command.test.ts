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
 * Drives the real `wrapper:frontier` script in a temporary clone with a bare
 * `origin`, with `gh` replaced on PATH by a fake that serves recorded REST
 * responses and logs every call.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const FRONTIER = resolve(REPO_ROOT, 'tooling/wrapper/frontier.ts');
const WRAPPER = 900;
const INTEGRATION = `spec/${WRAPPER}-ticket-batch`;
const ISSUES = 'repos/{owner}/{repo}/issues';

let sandbox: string;
let bin: string;
let clone: string;
let responses: Record<string, unknown>;

interface Issue {
  number: number;
  title: string;
  state?: 'open' | 'closed';
  /** Sub-issues of a spec child. */
  tickets?: Issue[];
  /** Numbers of the issues blocking this one. */
  blockedBy?: number[];
}

interface ServeInput {
  body?: string;
  children: Issue[];
}

const allIssues = new Map<number, Issue>();

function restIssue(issue: Issue) {
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state ?? 'open',
    // biome-ignore lint/style/useNamingConvention: GitHub's response field
    sub_issues_summary: { total: issue.tickets?.length ?? 0 },
    // biome-ignore lint/style/useNamingConvention: GitHub's response field
    issue_dependencies_summary: {
      // biome-ignore lint/style/useNamingConvention: GitHub's response field
      total_blocked_by: issue.blockedBy?.length ?? 0,
    },
  };
}

function remember(issues: Issue[]): void {
  for (const issue of issues) {
    allIssues.set(issue.number, issue);
    remember(issue.tickets ?? []);
  }
}

/** Records the REST answers for a wrapper whose sub-issues are `children`. */
function serve({ body = '', children }: ServeInput): void {
  remember(children);
  responses[`${ISSUES}/${WRAPPER}`] = { number: WRAPPER, body };
  responses[`${ISSUES}/${WRAPPER}/sub_issues?per_page=100`] =
    children.map(restIssue);
  for (const issue of allIssues.values()) {
    if (issue.tickets) {
      responses[`${ISSUES}/${issue.number}/sub_issues?per_page=100`] =
        issue.tickets.map(restIssue);
    }
    if (issue.blockedBy) {
      const blockers = issue.blockedBy.map((number) => {
        const blocker = allIssues.get(number);
        return blocker
          ? restIssue(blocker)
          : { number, title: `Outside #${number}`, state: 'open' };
      });
      responses[
        `${ISSUES}/${issue.number}/dependencies/blocked_by?per_page=100`
      ] = blockers;
    }
  }
  writeFileSync(join(sandbox, 'responses.json'), JSON.stringify(responses));
}

function git(args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd: clone, encoding: 'utf8' },
  ).trim();
}

interface BranchInput {
  name: string;
  /** Pushed to origin and deleted here. */
  originOnly?: boolean;
}

/** A branch off the integration branch with one commit of its own. */
function branch({ name, originOnly = false }: BranchInput): void {
  git(['checkout', '-q', '-b', name, INTEGRATION]);
  git(['commit', '-q', '--allow-empty', '-m', `work on ${name}`]);
  git(['checkout', '-q', INTEGRATION]);
  if (originOnly) {
    git(['push', '-q', 'origin', name]);
    git(['branch', '-q', '-D', name]);
  }
}

interface MergeInput {
  name: string;
}

function mergeIntoIntegration({ name }: MergeInput): void {
  git(['checkout', '-q', INTEGRATION]);
  git(['merge', '-q', '--no-ff', '-m', `Merge ${name}`, name]);
}

interface RunInput {
  args?: string[];
}

function run({ args = [] }: RunInput = {}) {
  return spawnSync(process.execPath, [FRONTIER, String(WRAPPER), ...args], {
    cwd: clone,
    encoding: 'utf8',
    env: {
      FAKE_GH_DIR: sandbox,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      HOME: sandbox,
      PATH: bin,
    },
  });
}

function ghCalls(): string[] {
  return readFileSync(join(sandbox, 'gh.log'), 'utf8').trimEnd().split('\n');
}

const FAKE_GH = `
import { appendFileSync, readFileSync } from 'node:fs';
const dir = process.env.FAKE_GH_DIR;
const args = process.argv.slice(2);
appendFileSync(dir + '/gh.log', args.join(' ') + '\\n');
const responses = JSON.parse(readFileSync(dir + '/responses.json', 'utf8'));
const endpoint = args[0] === 'api' ? args[args.length - 1] : undefined;
if (endpoint === undefined || !(endpoint in responses)) {
  console.error('fake gh: no response for ' + args.join(' '));
  process.exit(1);
}
console.log(JSON.stringify(responses[endpoint]));
`;

beforeEach(() => {
  sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'church-frontier-')));
  bin = join(sandbox, 'bin');
  clone = join(sandbox, 'church');
  const origin = join(sandbox, 'origin.git');
  responses = {};
  allIssues.clear();
  mkdirSync(bin);
  symlinkSync(Bun.which('git') as string, join(bin, 'git'));
  const fakeGh = join(bin, 'gh');
  writeFileSync(fakeGh, `#!${process.execPath}\n${FAKE_GH}`);
  chmodSync(fakeGh, 0o755);

  execFileSync('git', ['init', '-q', '--bare', '-b', 'develop', origin]);
  execFileSync('git', ['init', '-q', '-b', 'develop', clone]);
  git(['remote', 'add', 'origin', origin]);
  git(['commit', '-q', '--allow-empty', '-m', 'init']);
  git(['checkout', '-q', '-b', INTEGRATION]);
  git(['push', '-q', 'origin', 'develop', INTEGRATION]);
});

afterEach(() => {
  rmSync(sandbox, { force: true, recursive: true });
});

describe('wrapper:frontier', () => {
  it('lists a dependent ready once its open blocker is merged into the integration branch', () => {
    serve({
      children: [
        { number: 901, title: 'Blocker A' },
        { number: 902, title: 'Dependent B', blockedBy: [901] },
      ],
    });
    branch({ name: 'feat/901-blocker-a' });
    mergeIntoIntegration({ name: 'feat/901-blocker-a' });

    const result = run();

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      [
        `Wrapper #${WRAPPER}, integration branch ${INTEGRATION}`,
        'landed       #901 Blocker A',
        'ready        #902 Dependent B',
        'ready: #902',
        '',
      ].join('\n'),
    );
    expect(ghCalls().every((call) => call.startsWith('api repos/'))).toBe(true);
  });
});
