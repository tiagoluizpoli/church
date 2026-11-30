import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { activeWorktreeIdentities } from '../../worktree/local-env';
import {
  pruneScope,
  selectStaleBuckets,
  selectStaleDatabases,
} from '../../worktree/prune-databases';
import { SHARED_VALUES_FILE } from '../../worktree/shared-values';

/**
 * Which databases `db:prune` selects, and which worktrees it counts as
 * active; listing and dropping run against a real server in
 * packages/db/tests/drop-databases.test.ts.
 */

const REPO_ROOT = resolve(import.meta.dir, '../../..');
const PRUNE_SCRIPT = resolve(REPO_ROOT, 'tooling/worktree/prune-databases.ts');
const LOCAL_ENV_SCRIPT = resolve(REPO_ROOT, 'tooling/worktree/local-env.ts');
const SERVICES_HOST = 'services.example.ts.net';
const LAPTOP = { host: SERVICES_HOST, machine: 'laptop' };
const PC = { host: SERVICES_HOST, machine: 'pc' };

/** The machine marks shared-mode bootstrap writes, by database. */
function marks(machine: string, ...databases: string[]): Map<string, string> {
  return new Map(databases.map((database) => [database, machine]));
}

describe('selectStaleDatabases', () => {
  const activeIdentities = new Set(['develop', 'feature_a']);

  it('selects the databases of worktrees that are no longer active', () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_feature_a_dev',
          'church_feature_a_int',
          'church_feature_a_e2e',
          'church_gone_dev',
          'church_gone_int',
          'church_gone_e2e',
        ],
        activeIdentities,
      }),
    ).toEqual(['church_gone_dev', 'church_gone_int', 'church_gone_e2e']);
  });

  it("keeps every database an active worktree owns, such as its tests' scratch databases", () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_feature_a_provision_test_dev',
          'church_feature_a_drop_test_int',
          'church_feature_a__w1_int',
          'church_gone_drop_test_int',
          'church_gone__w1_int',
        ],
        activeIdentities,
      }),
    ).toEqual(['church_gone_drop_test_int', 'church_gone__w1_int']);
  });

  it("removes a killed run's per-run clone, named after a process id", () => {
    expect(
      selectStaleDatabases({
        databases: ['church_gone__w48213_int', 'church_feature_a__w48213_int'],
        activeIdentities,
      }),
    ).toEqual(['church_gone__w48213_int']);
  });

  it("keeps the primary checkout's databases", () => {
    expect(
      selectStaleDatabases({
        databases: ['church', 'church_develop_int', 'church_develop_e2e'],
        activeIdentities,
      }),
    ).toEqual([]);
  });

  it('never selects church or databases outside the worktree namespace', () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church',
          'church_test',
          'church_gone',
          'church_gone_prod',
          'postgres',
          'template1',
          'other_gone_dev',
        ],
        activeIdentities: new Set(),
      }),
    ).toEqual([]);
  });
});

describe('selectStaleDatabases on a shared services host in local mode', () => {
  it('never selects a database a shared-mode machine marked', () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_pc_foo_dev',
          'church_pc_foo_int',
          'church_gone_dev',
        ],
        machineMarks: marks('pc', 'church_pc_foo_dev', 'church_pc_foo_int'),
        activeIdentities: new Set(['develop']),
      }),
    ).toEqual(['church_gone_dev']);
  });
});

describe('selectStaleDatabases in shared mode', () => {
  const activeIdentities = new Set(['develop', 'feature_a']);

  it("selects only this machine's stale prefixed databases", () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_laptop_develop_dev',
          'church_laptop_feature_a_dev',
          'church_laptop_feature_a__w1_int',
          'church_laptop_gone_dev',
          'church_laptop_gone__w1_int',
        ],
        machineMarks: marks(
          'laptop',
          'church_laptop_develop_dev',
          'church_laptop_feature_a_dev',
          'church_laptop_feature_a__w1_int',
          'church_laptop_gone_dev',
          'church_laptop_gone__w1_int',
        ),
        activeIdentities,
        services: LAPTOP,
      }),
    ).toEqual(['church_laptop_gone_dev', 'church_laptop_gone__w1_int']);
  });

  it("never selects another machine's or an unprefixed database", () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_pc_gone_dev',
          'church_laptop2_gone_dev',
          'church_gone_dev',
          'church_gone__w1_int',
          'church',
        ],
        machineMarks: marks('pc', 'church_pc_gone_dev'),
        activeIdentities,
        services: LAPTOP,
      }),
    ).toEqual([]);
  });

  it("never selects an unmarked look-alike of this machine's prefix or another machine's mark", () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_laptop_local_dev',
          'church_laptop_moved_dev',
          'church_laptop_gone_dev',
        ],
        machineMarks: new Map([
          ['church_laptop_moved_dev', 'pc'],
          ['church_laptop_gone_dev', 'laptop'],
        ]),
        activeIdentities,
        services: LAPTOP,
      }),
    ).toEqual(['church_laptop_gone_dev']);
  });

  it("selects only the named machine's prefix for --machine", () => {
    expect(
      selectStaleDatabases({
        databases: [
          'church_pc_develop_dev',
          'church_pc_gone_int',
          'church_laptop_gone_dev',
          'church_gone_dev',
          'church_pc_unmarked_dev',
        ],
        machineMarks: new Map([
          ['church_pc_develop_dev', 'pc'],
          ['church_pc_gone_int', 'pc'],
          ['church_laptop_gone_dev', 'pc'],
        ]),
        activeIdentities: new Set(),
        services: PC,
      }),
    ).toEqual(['church_pc_develop_dev', 'church_pc_gone_int']);
  });
});

describe('selectStaleBuckets', () => {
  it('selects the buckets of worktrees that are no longer active', () => {
    expect(
      selectStaleBuckets({
        buckets: [
          'church-develop',
          'church-feature-a',
          'church-gone',
          'church-gone--1a2b3c4d',
        ],
        activeIdentities: new Set(['develop', 'feature_a']),
        staleDatabases: ['church_gone_dev'],
      }),
    ).toEqual(['church-gone', 'church-gone--1a2b3c4d']);
  });

  it('never selects a bucket outside the worktree namespace', () => {
    expect(
      selectStaleBuckets({
        buckets: ['backups', 'other-gone'],
        activeIdentities: new Set(),
        staleDatabases: [],
      }),
    ).toEqual([]);
  });

  it('keeps hand-made church- buckets that no worktree identity produced', () => {
    expect(
      selectStaleBuckets({
        buckets: [
          'church-unspecified',
          'church-uploads',
          'church-Shared',
          'church-a--b',
          'church-x--1a2b3c4',
          'church-x--1A2B3C4D',
          'church-x_y',
          'church-',
        ],
        activeIdentities: new Set(),
        staleDatabases: ['church_unspecified_dev'],
      }),
    ).toEqual([]);
  });

  it('selects a readable-name bucket only with a stale database of that worktree', () => {
    expect(
      selectStaleBuckets({
        buckets: ['church-feature-b', 'church-uploads'],
        activeIdentities: new Set(),
        staleDatabases: ['church_feature_b_int'],
      }),
    ).toEqual(['church-feature-b']);
  });
});

describe('selectStaleBuckets on a shared services host in local mode', () => {
  it("keeps the buckets of a shared-mode machine's marked databases, hashed or not", () => {
    expect(
      selectStaleBuckets({
        buckets: ['church-pc-foo', 'church-pc-long--1a2b3c4d', 'church-gone'],
        activeIdentities: new Set(),
        staleDatabases: ['church_gone_dev'],
        markedOutDatabases: [
          'church_pc_foo_dev',
          'church_pc_long__1a2b3c4d_dev',
        ],
      }),
    ).toEqual(['church-gone']);
  });
});

describe('selectStaleBuckets in shared mode', () => {
  it("selects only this machine's stale prefixed buckets", () => {
    expect(
      selectStaleBuckets({
        buckets: [
          'church-laptop-develop',
          'church-laptop-feature-a',
          'church-laptop-gone',
          'church-laptop-other--1a2b3c4d',
        ],
        activeIdentities: new Set(['develop', 'feature_a']),
        staleDatabases: ['church_laptop_gone_dev'],
        services: LAPTOP,
      }),
    ).toEqual(['church-laptop-gone', 'church-laptop-other--1a2b3c4d']);
  });

  it("never selects another machine's or an unprefixed bucket", () => {
    expect(
      selectStaleBuckets({
        buckets: [
          'church-pc-gone',
          'church-pc-gone--1a2b3c4d',
          'church-laptop2-gone--1a2b3c4d',
          'church-gone',
          'church-gone--1a2b3c4d',
        ],
        activeIdentities: new Set(),
        staleDatabases: ['church_pc_gone_dev', 'church_gone_dev'],
        services: LAPTOP,
      }),
    ).toEqual([]);
  });

  it("selects only the named machine's prefix for --machine", () => {
    expect(
      selectStaleBuckets({
        buckets: ['church-pc-gone', 'church-laptop-gone', 'church-gone'],
        activeIdentities: new Set(),
        staleDatabases: ['church_pc_gone_dev'],
        services: PC,
      }),
    ).toEqual(['church-pc-gone']);
  });
});

describe('activeWorktreeIdentities', () => {
  let sandbox: string;
  let primary: string;

  function git(args: string[]): void {
    execFileSync('git', args, { cwd: primary, stdio: 'ignore' });
  }

  interface WorktreeInput {
    branch: string;
  }

  function addWorktree(input: WorktreeInput): string {
    const root = join(sandbox, `repo.${input.branch}`);
    git(['worktree', 'add', '-q', '-b', input.branch, root]);
    return root;
  }

  beforeEach(() => {
    sandbox = mkdtempSync(join(tmpdir(), 'church-prune-'));
    primary = join(sandbox, 'repo');
    execFileSync('git', ['init', '-q', '-b', 'develop', primary]);
    // CI runners have no Git identity.
    git([
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'init',
    ]);
  });

  afterEach(() => {
    rmSync(sandbox, { recursive: true, force: true });
  });

  it('counts the primary and every linked worktree, bootstrapped or not', () => {
    const bootstrapped = addWorktree({ branch: 'feature-a' });
    execFileSync('bun', [LOCAL_ENV_SCRIPT], {
      cwd: bootstrapped,
      stdio: 'ignore',
    });
    addWorktree({ branch: 'feature-b' });

    expect(activeWorktreeIdentities({ cwd: primary })).toEqual(
      new Set(['develop', 'feature_a', 'feature_b']),
    );
  });

  it('keeps the persisted identity of a worktree whose branch was renamed', () => {
    const root = addWorktree({ branch: 'feature-a' });
    execFileSync('bun', [LOCAL_ENV_SCRIPT], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['branch', '-m', 'feature-renamed'], { cwd: root });

    expect(activeWorktreeIdentities({ cwd: root })).toEqual(
      new Set(['develop', 'feature_a', 'feature_renamed']),
    );
  });

  it('stops counting a worktree whose directory was deleted', () => {
    const root = addWorktree({ branch: 'feature-a' });
    execFileSync('bun', [LOCAL_ENV_SCRIPT], { cwd: root, stdio: 'ignore' });
    rmSync(root, { recursive: true, force: true });

    expect(activeWorktreeIdentities({ cwd: primary })).toEqual(
      new Set(['develop']),
    );
  });

  it('can leave out the worktree it runs in', () => {
    const root = addWorktree({ branch: 'feature-a' });
    execFileSync('bun', [LOCAL_ENV_SCRIPT], { cwd: root, stdio: 'ignore' });
    addWorktree({ branch: 'feature-b' });

    expect(
      activeWorktreeIdentities({ cwd: root, excludeCurrent: true }),
    ).toEqual(new Set(['develop', 'feature_b']));
  });

  it('ignores a hand-written .env.local', () => {
    const root = addWorktree({ branch: 'feature-a' });
    writeFileSync(join(root, '.env.local'), 'CHURCH_WORKTREE=forged\n');

    expect(activeWorktreeIdentities({ cwd: primary })).toEqual(
      new Set(['develop', 'feature_a']),
    );
  });
});

describe('db:prune', () => {
  let sandbox: string;
  let primary: string;

  interface PruneInput {
    argv: string[];
  }

  function runPrune(input: PruneInput): ReturnType<typeof spawnSync> {
    return spawnSync('bun', [PRUNE_SCRIPT, ...input.argv], {
      cwd: primary,
      encoding: 'utf8',
    });
  }

  function shareServices(): void {
    writeFileSync(
      join(primary, '.git', SHARED_VALUES_FILE),
      `CHURCH_SERVICES_HOST=${SERVICES_HOST}\nCHURCH_MACHINE=laptop\n`,
    );
  }

  beforeEach(() => {
    sandbox = mkdtempSync(join(tmpdir(), 'church-prune-'));
    primary = join(sandbox, 'repo');
    execFileSync('git', ['init', '-q', '-b', 'develop', primary]);
    execFileSync(
      'git',
      [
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
      { cwd: primary, stdio: 'ignore' },
    );
    execFileSync(
      'git',
      ['worktree', 'add', '-q', '-b', 'feature-a', `${primary}.feature-a`],
      { cwd: primary, stdio: 'ignore' },
    );
  });

  afterEach(() => {
    rmSync(sandbox, { recursive: true, force: true });
  });

  it('refuses an unknown argument before touching PostgreSQL', () => {
    const result = spawnSync('bun', [PRUNE_SCRIPT, '--aply'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--aply');
  });

  it('refuses an unknown argument beside --machine before touching PostgreSQL', () => {
    shareServices();

    const result = runPrune({ argv: ['--machine', 'pc', '--aply'] });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--aply');
  });

  it('refuses --machine without a slug or with a malformed one', () => {
    shareServices();

    for (const argv of [['--machine'], ['--machine', 'Bad-Slug']]) {
      const result = runPrune({ argv });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('--machine');
    }
  });

  it('refuses --machine in local mode', () => {
    const result = runPrune({ argv: ['--machine', 'pc'] });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('CHURCH_SERVICES_HOST');
  });

  it("scopes local mode to every unprefixed worktree database and this repository's worktrees", () => {
    expect(pruneScope({ argv: [], cwd: primary })).toEqual({
      apply: false,
      services: undefined,
      activeIdentities: new Set(['develop', 'feature_a']),
    });
  });

  it("scopes shared mode to this machine's prefix and its local worktrees", () => {
    shareServices();

    expect(pruneScope({ argv: ['--apply'], cwd: primary })).toEqual({
      apply: true,
      services: LAPTOP,
      activeIdentities: new Set(['develop', 'feature_a']),
    });
  });

  it("scopes --machine to that machine's prefix, where no local worktree is active", () => {
    shareServices();

    expect(pruneScope({ argv: ['--machine', 'pc'], cwd: primary })).toEqual({
      apply: false,
      services: PC,
      activeIdentities: new Set(),
    });
  });

  it('keeps the local worktrees active for --machine naming this machine', () => {
    shareServices();

    expect(pruneScope({ argv: ['--machine', 'laptop'], cwd: primary })).toEqual(
      {
        apply: false,
        services: LAPTOP,
        activeIdentities: new Set(['develop', 'feature_a']),
      },
    );
  });
});
