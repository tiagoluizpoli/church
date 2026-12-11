import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { now } from '@church/time';
import { runPath } from '@/baseline';
import { type Finding, unitHolds } from '@/decision';
import { gh, repoName, viewPr } from '@/gh';
import {
  findOwnComment,
  type ImageSide,
  type IssueComment,
  renderComment,
  renderStatus,
} from '@/pr-comment';
import { imageTarget, imageUrl, publishImages } from '@/pr-images';
import { claimRun, finishRun, type Outcome } from '@/pr-runs';
import { loadUnits, type Report } from '@/report';

/**
 * One harness run for a PR (#1565):
 *
 *   bun comparison/src/pr-run.ts --pr <n> [--commit <sha>]
 *
 * Resolves the PR's head commit (or takes `--commit`), cancels the PR's
 * running run if it checks another commit, runs `run.ts --ref <commit> --base
 * origin/<PR base>` (both lanes; affected journeys only), puts
 * the differences' images on the images branch and writes the report into
 * the PR's one marked comment, updated in place. Exits 0 only on a pass.
 */

function upsertComment(input: { repo: string; pr: number; body: string }) {
  const login = gh(['api', 'user', '-q', '.login']).trim();
  const comments = gh([
    'api',
    '--paginate',
    `repos/${input.repo}/issues/${input.pr}/comments`,
    '--jq',
    '.[] | {id, body, user: {login: .user.login}}',
  ])
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as IssueComment);
  const id = findOwnComment(comments, login);
  const payload = JSON.stringify({ body: input.body });
  if (id) {
    gh(
      [
        'api',
        '-X',
        'PATCH',
        `repos/${input.repo}/issues/comments/${id}`,
        '--input',
        '-',
      ],
      {
        input: payload,
      },
    );
  } else {
    gh(
      [
        'api',
        '-X',
        'POST',
        `repos/${input.repo}/issues/${input.pr}/comments`,
        '--input',
        '-',
      ],
      {
        input: payload,
      },
    );
  }
}

/**
 * Runs run.ts, echoing its output, and returns its exit code and run id. The
 * journeys lane takes only the journeys the PR's changes since its base affect.
 */
async function runHarness(input: {
  commit: string;
  base: string;
  onChild: (child: Bun.Subprocess) => void;
}) {
  const { commit, base, onChild } = input;
  const child = Bun.spawn(
    [
      'bun',
      path.join(import.meta.dir, 'run.ts'),
      '--ref',
      commit,
      '--base',
      base,
    ],
    {
      stdout: 'pipe',
      stderr: 'inherit',
    },
  );
  onChild(child);
  let run: string | undefined;
  const decoder = new TextDecoder();
  for await (const chunk of child.stdout) {
    const text = decoder.decode(chunk);
    process.stdout.write(text);
    run ??= /^run (\S+):/m.exec(text)?.[1];
  }
  return { code: await child.exited, run };
}

function commentFor(input: {
  report: Report;
  repo: string;
  run: string;
  pr: number;
  commit: string;
}) {
  const runDir = path.join(homedir(), runPath({ run: input.run }));
  const units = loadUnits([path.join(runDir, 'units')]);
  const dirOf = (finding: Finding) =>
    units.find(({ unit }) => unitHolds(unit, finding))?.dir;
  const images: { source: string; target: string }[] = [];
  const targets = new Map<string, string>();
  const keyOf = (finding: Finding, side: ImageSide) =>
    `${finding.journey ?? ''}|${finding.step?.index ?? ''}|${finding.persona}|${finding.viewport}|${finding.route}|${side}`;
  for (const finding of [
    ...input.report.unexplained,
    ...input.report.explained,
  ]) {
    const dir = dirOf(finding);
    for (const side of ['baseline', 'branch', 'diff'] as const) {
      const file = finding.images?.[side];
      if (!dir || !file || !existsSync(path.join(dir, file))) continue;
      const target = imageTarget({
        pr: input.pr,
        commit: input.commit,
        finding,
        side,
      });
      images.push({ source: path.join(dir, file), target });
      targets.set(keyOf(finding, side), target);
    }
  }
  publishImages({
    repoDir: process.cwd(),
    pr: input.pr,
    commit: input.commit,
    images,
  });
  return renderComment({
    report: input.report,
    repo: input.repo,
    run: input.run,
    imageUrl: (finding, side) => {
      const target = targets.get(keyOf(finding, side));
      return target ? imageUrl({ repo: input.repo, target }) : undefined;
    },
  });
}

async function main() {
  const { values } = parseArgs({
    options: { pr: { type: 'string' }, commit: { type: 'string' } },
  });
  const pr = Number(values.pr);
  if (!Number.isInteger(pr) || pr <= 0) {
    console.error('usage: pr-run.ts --pr <n> [--commit <sha>]');
    process.exit(2);
  }
  const repo = repoName();
  const view = viewPr(pr);
  const commit = values.commit ?? view.headRefOid;
  const base = `origin/${view.baseRefName}`;
  const claim = await claimRun({ pr, commit, pid: process.pid });
  if (!claim.claimed) {
    console.log(
      `#${pr}: a run for ${commit.slice(0, 12)} is already going (pid ${claim.running.pid})`,
    );
    return;
  }
  if (claim.cancelled) {
    console.log(
      `#${pr}: cancelled the run for ${claim.cancelled.commit.slice(0, 12)}`,
    );
  }
  let child: Bun.Subprocess | undefined;
  let cancelled = false;
  const stopChild = () => {
    cancelled = true;
    // run.ts stops its servers and drops its databases on SIGTERM.
    child?.kill('SIGTERM');
  };
  process.on('SIGTERM', stopChild);
  process.on('SIGINT', stopChild);
  const finish = (outcome: Outcome, body: string) => {
    upsertComment({ repo, pr, body });
    finishRun({ pr, pid: process.pid, outcome });
    console.log(`#${pr}: ${outcome} for ${commit.slice(0, 12)}`);
    process.exit(outcome === 'pass' ? 0 : 1);
  };
  try {
    upsertComment({
      repo,
      pr,
      body: renderStatus({
        state: 'running',
        commit,
        repo,
        detail: `Started ${now()}.`,
      }),
    });
    // The commit may exist only on the PR's branch; the base names what it changed.
    spawnSync(
      'git',
      [
        'fetch',
        '-q',
        'origin',
        `refs/pull/${pr}/head`,
        `+refs/heads/${view.baseRefName}:refs/remotes/${base}`,
      ],
      { stdio: 'inherit' },
    );
    const { code, run } = await runHarness({
      commit,
      base,
      onChild: (spawned) => {
        child = spawned;
        if (cancelled) spawned.kill('SIGTERM');
      },
    });
    if (cancelled) {
      return finish(
        'cancelled',
        renderStatus({
          state: 'cancelled',
          commit,
          repo,
          detail:
            'A newer commit was pushed; its run starts when its Develop Gate passes.',
        }),
      );
    }
    const reportFile =
      run && path.join(homedir(), runPath({ run }), 'report', 'report.json');
    if (!run || !reportFile || !existsSync(reportFile)) {
      return finish(
        'error',
        renderStatus({
          state: 'error',
          commit,
          repo,
          detail: `run.ts exited ${code} without a report${run ? ` (run \`${run}\`)` : ''}. Rerun with \`bun comparison/src/pr-run.ts --pr ${pr}\`.`,
        }),
      );
    }
    const report = JSON.parse(readFileSync(reportFile, 'utf8')) as Report;
    return finish(
      report.pass ? 'pass' : 'fail',
      commentFor({ report, repo, run, pr, commit }),
    );
  } catch (error) {
    if (!cancelled) {
      return finish(
        'error',
        renderStatus({
          state: 'error',
          commit,
          repo,
          detail: `pr-run failed: ${String(error)}`,
        }),
      );
    }
    finishRun({ pr, pid: process.pid, outcome: 'cancelled' });
    process.exit(1);
  }
}

if (import.meta.main) await main();
