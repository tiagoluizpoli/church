import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { ROOT } from '@/baseline';
import type { Finding } from '@/decision';
import type { ImageSide } from '@/pr-comment';

/**
 * Report images live on one orphan branch of this repo (#1565), so the PR
 * comment links them and GitHub serves them. Each PR keeps only its latest
 * run's folder. After the landing, delete the branch:
 *
 *   git push origin --delete comparison-report-images
 */

export const IMAGES_BRANCH = 'comparison-report-images';

type Where = Pick<
  Finding,
  'persona' | 'viewport' | 'route' | 'journey' | 'step'
>;

function slug(route: string) {
  const trimmed = route.replace(/^\/+|\/+$/g, '');
  return trimmed ? trimmed.replaceAll('/', '-') : 'root';
}

/** The image's path on the images branch. */
export function imageTarget(input: {
  pr: number;
  commit: string;
  finding: Where;
  side: ImageSide;
}): string {
  const { persona, viewport, route, journey, step } = input.finding;
  const folder = `pr-${input.pr}/${input.commit.slice(0, 12)}`;
  if (journey) {
    const index = String(step?.index ?? 0).padStart(2, '0');
    return `${folder}/journeys/${journey}/${index}.${input.side}.png`;
  }
  return `${folder}/${persona}-${viewport}/${slug(route)}.${input.side}.png`;
}

export function imageUrl(input: { repo: string; target: string }): string {
  return `https://raw.githubusercontent.com/${input.repo}/${IMAGES_BRANCH}/${input.target}`;
}

function git(args: string[], cwd: string, allowFail = false) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0 && !allowFail) {
    throw new Error(`git ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result.status === 0;
}

/** The images branch's own worktree, created on first use. */
function imagesWorktree(repoDir: string) {
  const worktree = path.join(homedir(), ROOT, 'report-images');
  if (!existsSync(path.join(worktree, '.git'))) {
    git(['worktree', 'prune'], repoDir);
    const remote = git(['fetch', '-q', 'origin', IMAGES_BRANCH], repoDir, true);
    mkdirSync(path.dirname(worktree), { recursive: true });
    if (remote) {
      git(
        ['worktree', 'add', '-q', '-B', IMAGES_BRANCH, worktree, 'FETCH_HEAD'],
        repoDir,
      );
    } else {
      git(
        ['worktree', 'add', '-q', '--orphan', '-b', IMAGES_BRANCH, worktree],
        repoDir,
      );
    }
  }
  return worktree;
}

export interface PublishInput {
  repoDir: string;
  pr: number;
  commit: string;
  /** Each image: its file on this machine and its path on the branch. */
  images: { source: string; target: string }[];
}

/** Replaces the PR's folder on the images branch and pushes it. */
export function publishImages(input: PublishInput) {
  if (input.images.length === 0) return;
  const worktree = imagesWorktree(input.repoDir);
  for (let attempt = 1; ; attempt++) {
    if (git(['fetch', '-q', 'origin', IMAGES_BRANCH], worktree, true)) {
      git(['reset', '-q', '--hard', 'FETCH_HEAD'], worktree);
    }
    const prFolder = path.join(worktree, `pr-${input.pr}`);
    rmSync(prFolder, { recursive: true, force: true });
    for (const { source, target } of input.images) {
      const destination = path.join(worktree, target);
      mkdirSync(path.dirname(destination), { recursive: true });
      cpSync(source, destination);
    }
    git(['add', '-A', '.'], worktree);
    git(
      [
        'commit',
        '-q',
        '--no-verify',
        '--allow-empty',
        '-m',
        `chore: report images for #${input.pr} at ${input.commit.slice(0, 12)}`,
      ],
      worktree,
    );
    if (
      git(
        ['push', '-q', '--no-verify', 'origin', `HEAD:${IMAGES_BRANCH}`],
        worktree,
        true,
      )
    ) {
      return;
    }
    // Another PR's run pushed first: start again from its commit.
    if (attempt >= 3) throw new Error(`could not push ${IMAGES_BRANCH}`);
  }
}
