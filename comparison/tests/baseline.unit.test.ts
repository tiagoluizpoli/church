import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'bun:test';
import { BUILT_STAMP, baselineReadyScript, markBuiltScript } from '@/baseline';

const repo = mkdtempSync(path.join(tmpdir(), 'comparison-baseline-'));
afterAll(() => rmSync(repo, { recursive: true, force: true }));

function sh(script: string) {
  const result = Bun.spawnSync(['bash', '-c', script], { cwd: repo });
  return result.stdout.toString().trim();
}

sh(`git init -q . && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m one
git tag modules-baseline`);

const ready = () => sh(baselineReadyScript({ path: repo }));

describe('baseline worktree', () => {
  test('is not ready until it was built', () => {
    expect(ready()).toBe('missing');
  });

  test('is ready once built at modules-baseline', () => {
    sh(markBuiltScript({ path: repo }));
    expect(ready()).toBe('ready');
  });

  test('is not ready when HEAD moved off modules-baseline', () => {
    sh('git -c user.name=t -c user.email=t@t commit -q --allow-empty -m two');
    expect(ready()).toBe('missing');
  });

  test('is not ready when the stamp names another commit', () => {
    sh('git checkout -q modules-baseline');
    writeFileSync(path.join(repo, BUILT_STAMP), 'deadbeef\n');
    expect(ready()).toBe('missing');
  });

  test('a missing directory is not ready', () => {
    expect(sh(baselineReadyScript({ path: path.join(repo, 'nope') }))).toBe(
      'missing',
    );
  });
});
