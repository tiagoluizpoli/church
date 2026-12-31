import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  isWholeLocalRun,
  parseArguments,
  recordedTier,
} from '../../validation/affected';
import {
  findReusablePass,
  readWorkingTree,
  recordPass,
} from '../../validation/gate-pass';

let repo: string;
let dir: string;
const BASE = 'merge-base-a';

const git = (...args: string[]) => {
  const { exitCode, stderr } = Bun.spawnSync(['git', ...args], { cwd: repo });
  if (exitCode !== 0) throw new Error(stderr.toString());
};

const commitFile = ({ content }: { content: string }) => {
  writeFileSync(join(repo, 'file.txt'), content);
  git('add', 'file.txt');
  git('commit', '-q', '-m', 'change');
};

/** Records a pass of the given tier for the tree checked out right now. */
const pass = ({ tier }: { tier: 'affected' | 'no-docker' | 'validate' }) => {
  const tree = readWorkingTree({ cwd: repo });
  if (!tree) throw new Error('expected a readable tree');
  // validate checks everything, so it records no base.
  const base = tier === 'validate' ? undefined : BASE;
  recordPass({ base, cwd: repo, dir, tier, tree });
};

const find = ({
  base = BASE,
  tier,
}: {
  base?: string;
  tier: 'affected' | 'no-docker' | 'validate';
}) => findReusablePass({ base, cwd: repo, dir, tier });

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'gate-pass-repo-'));
  dir = mkdtempSync(join(tmpdir(), 'gate-pass-state-'));
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  commitFile({ content: 'one' });
});
afterEach(() => {
  rmSync(repo, { force: true, recursive: true });
  rmSync(dir, { force: true, recursive: true });
});

describe('gate pass reuse', () => {
  /** Records what a passed `validate:affected` run with these flags records. */
  const passRun = ({ args }: { args: string[] }) =>
    pass({ tier: recordedTier(parseArguments({ args })) });

  it('reuses an affected --skip-e2e pass for validate:no-docker on the same tree', () => {
    passRun({ args: ['--skip-e2e'] });

    expect(find({ tier: 'no-docker' })).not.toBeNull();
  });

  it('does not reuse an affected --skip-e2e pass on another tree', () => {
    passRun({ args: ['--skip-e2e'] });
    commitFile({ content: 'two' });

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('does not reuse an affected --skip-e2e pass for the full affected gate, which also runs E2E', () => {
    passRun({ args: ['--skip-e2e'] });

    expect(find({ tier: 'affected' })).toBeNull();
  });

  it('reuses an affected pass for an equal or weaker gate on the same tree', () => {
    pass({ tier: 'affected' });

    expect(find({ tier: 'no-docker' })?.tier).toBe('affected');
    expect(find({ tier: 'affected' })?.tier).toBe('affected');
    expect(find({ tier: 'validate' })).toBeNull();
  });

  it('does not reuse a weaker pass for a stronger gate', () => {
    pass({ tier: 'no-docker' });

    expect(find({ tier: 'affected' })).toBeNull();
  });

  it('keeps the stronger pass when a weaker gate passes the same tree later', () => {
    pass({ tier: 'validate' });
    pass({ tier: 'no-docker' });

    expect(find({ tier: 'affected' })?.tier).toBe('validate');
  });

  it('validates again after an uncommitted edit', () => {
    pass({ tier: 'affected' });
    writeFileSync(join(repo, 'file.txt'), 'edited');

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('validates again with an untracked file present', () => {
    pass({ tier: 'affected' });
    writeFileSync(join(repo, 'new.txt'), 'new');

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('validates again after an amend changes the tree', () => {
    pass({ tier: 'affected' });
    writeFileSync(join(repo, 'file.txt'), 'amended');
    git('commit', '-q', '-a', '--amend', '--no-edit');

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('validates again against a different merge-base', () => {
    pass({ tier: 'affected' });

    expect(find({ base: 'merge-base-b', tier: 'no-docker' })).toBeNull();
  });

  it('reuses a validate pass whatever the merge-base', () => {
    pass({ tier: 'validate' });

    expect(find({ base: 'merge-base-b', tier: 'affected' })?.tier).toBe(
      'validate',
    );
  });

  it('validates again when the recorded pass is malformed', () => {
    const tree = readWorkingTree({ cwd: repo });
    const path = join(dir, 'gate-passes', `${tree}-${BASE}.json`);
    mkdirSync(join(dir, 'gate-passes'));
    writeFileSync(path, JSON.stringify({ tier: 'affected' }));

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('records nothing when the tree changed while the gate ran', () => {
    const tree = readWorkingTree({ cwd: repo });
    if (!tree) throw new Error('expected a readable tree');
    commitFile({ content: 'two' });
    recordPass({ base: BASE, cwd: repo, dir, tier: 'affected', tree });

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('records nothing when an uncommitted edit lands while the gate ran', () => {
    writeFileSync(join(repo, 'file.txt'), 'validated');
    const tree = readWorkingTree({ cwd: repo });
    if (!tree) throw new Error('expected a readable tree');
    writeFileSync(join(repo, 'file.txt'), 'edited mid-run');
    recordPass({ base: BASE, cwd: repo, dir, tier: 'affected', tree });
    writeFileSync(join(repo, 'file.txt'), 'validated');

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('reads HEAD tree for a clean working copy', () => {
    const { stdout } = Bun.spawnSync(['git', 'rev-parse', 'HEAD^{tree}'], {
      cwd: repo,
    });

    expect(readWorkingTree({ cwd: repo })).toBe(stdout.toString().trim());
  });

  it('reuses a pass recorded on a dirty tree once that content is committed', () => {
    writeFileSync(join(repo, 'file.txt'), 'validated');
    writeFileSync(join(repo, 'new.txt'), 'untracked');
    pass({ tier: 'affected' });
    git('add', '-A');
    git('commit', '-q', '-m', 'validated work');

    expect(find({ tier: 'no-docker' })?.tier).toBe('affected');
  });

  it('validates again when the commit differs from the validated content', () => {
    writeFileSync(join(repo, 'file.txt'), 'validated');
    pass({ tier: 'affected' });
    commitFile({ content: 'something else' });

    expect(find({ tier: 'no-docker' })).toBeNull();
  });

  it('ignores ignored files in the tree hash', () => {
    writeFileSync(join(repo, '.gitignore'), 'build/\n');
    git('add', '.gitignore');
    git('commit', '-q', '-m', 'ignore build');
    pass({ tier: 'affected' });
    mkdirSync(join(repo, 'build'));
    writeFileSync(join(repo, 'build', 'out.js'), 'generated');

    expect(find({ tier: 'no-docker' })?.tier).toBe('affected');
  });

  it('leaves the real index untouched', () => {
    writeFileSync(join(repo, 'new.txt'), 'untracked');
    readWorkingTree({ cwd: repo });
    const { stdout } = Bun.spawnSync(['git', 'status', '--porcelain'], {
      cwd: repo,
    });

    expect(stdout.toString().trim()).toBe('?? new.txt');
  });
});

describe('which runs may reuse or record a pass', () => {
  const wholeRun = ({ args, ci }: { args: string[]; ci?: string }) =>
    isWholeLocalRun({ argumentsResult: parseArguments({ args }), ci });

  it('allows a plain local run of either tier', () => {
    expect(wholeRun({ args: [] })).toBe(true);
    expect(wholeRun({ args: ['--no-docker'] })).toBe(true);
  });

  it('allows a local run that skips only E2E', () => {
    expect(wholeRun({ args: ['--skip-e2e'] })).toBe(true);
  });

  it('refuses a CI run', () => {
    expect(wholeRun({ args: [], ci: 'true' })).toBe(false);
  });

  it.each([
    [['--dry-run']],
    [['--only-e2e']],
    [['--daily-gate']],
    [['--base', 'origin/develop']],
    [['--e2e', 'tests/a.spec.ts']],
  ])('refuses a narrowed or widened run: %p', (args) => {
    expect(wholeRun({ args })).toBe(false);
  });
});
