import { spawnSync } from 'node:child_process';

/** `gh` with its output; throws on failure unless `allowFail`. */
export function gh(
  args: string[],
  options: { input?: string; allowFail?: boolean } = {},
) {
  const result = spawnSync('gh', args, {
    encoding: 'utf8',
    input: options.input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0 && !options.allowFail) {
    throw new Error(`gh ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result.stdout;
}

export interface PullRequest {
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  headRefOid: string;
  baseRefName: string;
}

export function viewPr(pr: number): PullRequest {
  return JSON.parse(
    gh(['pr', 'view', String(pr), '--json', 'state,headRefOid,baseRefName']),
  ) as PullRequest;
}

export function repoName(): string {
  return gh([
    'repo',
    'view',
    '--json',
    'nameWithOwner',
    '-q',
    '.nameWithOwner',
  ]).trim();
}
