import { type Finding, whereOf } from '@/decision';
import type { Report } from '@/report';
import {
  countsLine,
  coverageSection,
  journeysSection,
  UNSTABLE_SHOWN,
  unstableSection,
} from '@/report-text';

/**
 * The PR comment a run posts (#1565): one comment per PR, found again by this
 * hidden marker and updated in place.
 */

export const COMMENT_MARKER = '<!-- church-comparison-report -->';

/** GitHub refuses comments over 65536 characters; stay well under it. */
export const COMMENT_LIMIT = 60_000;

const SIDES = ['baseline', 'branch', 'diff'] as const;
export type ImageSide = (typeof SIDES)[number];

export interface CommentInput {
  report: Report;
  /** `owner/name`, for the commit link. */
  repo: string;
  run: string;
  /** Where the owner opens a finding's image; undefined when it has none. */
  imageUrl: (finding: Finding, side: ImageSide) => string | undefined;
}

function commitLink(repo: string, commit: string | null) {
  if (!commit) return 'unknown';
  return `[\`${commit.slice(0, 12)}\`](https://github.com/${repo}/commit/${commit})`;
}

function line(finding: Finding, input: CommentInput) {
  const where = whereOf(finding);
  const why = finding.explainedBy
    ? ` — ${finding.explainedBy.change} (${finding.explainedBy.child}, \`${finding.explainedBy.key}\`)`
    : '';
  const error = finding.error ? ` — ${finding.error}` : '';
  const images = SIDES.flatMap((side) => {
    if (!finding.images?.[side]) return [];
    const url = input.imageUrl(finding, side);
    return url ? [`[${side}](${url})`] : [];
  }).join(' · ');
  return `- **${finding.kind}** ${where}${why}${error}${images ? ` — ${images}` : ''}`;
}

function section(
  title: string,
  findings: Finding[],
  input: CommentInput,
  budget: number,
) {
  const head = [`### ${title} (${findings.length})`, ''];
  if (findings.length === 0) return [...head, 'None.', ''];
  const lines: string[] = [];
  let used = 0;
  for (const finding of findings) {
    const next = line(finding, input);
    if (used + next.length + 1 > budget) break;
    lines.push(next);
    used += next.length + 1;
  }
  const left = findings.length - lines.length;
  return [
    ...head,
    ...lines,
    ...(left > 0
      ? [`- …and ${left} more ${title.toLowerCase()}; see the run's report.md`]
      : []),
    '',
  ];
}

function verdictOf(report: Report) {
  if (report.invalid) return 'INVALID';
  return report.pass ? 'PASS' : 'FAIL';
}

/** The comment for a finished run. */
export function renderComment(input: CommentInput): string {
  const { report } = input;
  const verdict = verdictOf(report);
  const head = [
    COMMENT_MARKER,
    `## Comparison harness: ${verdict === 'PASS' ? '✅' : '❌'} ${verdict}`,
    '',
    `Commit checked: ${commitLink(input.repo, report.commit)} against \`modules-baseline\` (run \`${input.run}\`).`,
    '',
    countsLine(report),
    ...(report.invalid ? ['', `**Invalid:** ${report.invalid}`] : []),
    ...journeysSection(report),
    ...coverageSection(report),
    ...unstableSection(report, UNSTABLE_SHOWN),
    '',
  ];
  const tail = [
    '### Pending personas',
    '',
    ...(report.pending.length
      ? report.pending.map((reason) => `- ${reason}`)
      : ['None.']),
    '',
    '<sub>Updated in place by `comparison/src/pr-run.ts`. A clean report for the final head commit is required before merging.</sub>',
    '',
  ];
  const fixed = [...head, ...tail].join('\n').length + 400;
  // Unexplained differences come first and get most of the room.
  const room = COMMENT_LIMIT - fixed;
  const unexplained = section(
    'Unexplained',
    report.unexplained,
    input,
    room * 0.75,
  );
  const usedUnexplained = unexplained.join('\n').length;
  const explained = section(
    'Explained',
    report.explained,
    input,
    room - usedUnexplained,
  );
  return [...head, ...unexplained, ...explained, ...tail].join('\n');
}

export interface StatusInput {
  state: 'running' | 'cancelled' | 'error';
  commit: string;
  repo: string;
  detail?: string;
}

/** The comment while a run goes on, or when it ended without a report. */
export function renderStatus(input: StatusInput): string {
  const title = {
    running: '⏳ RUNNING',
    cancelled: '⏹️ CANCELLED',
    error: '⚠️ ERROR',
  }[input.state];
  return [
    COMMENT_MARKER,
    `## Comparison harness: ${title}`,
    '',
    `Commit: ${commitLink(input.repo, input.commit)} against \`modules-baseline\`.`,
    ...(input.detail ? ['', input.detail] : []),
    '',
    '<sub>Updated in place by `comparison/src/pr-run.ts`. Not a clean report: this commit may not merge yet.</sub>',
    '',
  ].join('\n');
}

export interface IssueComment {
  id: number;
  body?: string | null;
  user?: { login: string } | null;
}

/** The id of this login's marked comment, if it wrote one. */
export function findOwnComment(
  comments: IssueComment[],
  login: string,
): number | undefined {
  return comments.find(
    (comment) =>
      comment.user?.login === login &&
      (comment.body ?? '').startsWith(COMMENT_MARKER),
  )?.id;
}
