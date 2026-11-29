import { spawnSync } from 'node:child_process';

/**
 * The shared wrapper-tree reader (#1288): resolves a wrapper issue into the
 * tickets a run must build, through GitHub's REST API only (`gh api`, with
 * `{owner}/{repo}` filled in by `gh` from the current clone). A child with
 * sub-issues of its own is a spec and is replaced by its tickets; a child the
 * wrapper body's intro list marks "isolated" stays in the tree, marked.
 */

const ISSUES = 'repos/{owner}/{repo}/issues';
/** GitHub caps a parent at 100 sub-issues, so one page holds them all. */
const PAGE = 'per_page=100';

export type IssueState = 'open' | 'closed';

export interface IssueRef {
  number: number;
  state: IssueState;
}

export interface WrapperTicket extends IssueRef {
  title: string;
  /** The spec child this ticket came from, if any. */
  spec?: number;
  isolated: boolean;
  /** Native blocked-by edges: the ticket's own, then its spec's. */
  blockedBy: IssueRef[];
}

export interface WrapperSpec extends IssueRef {
  tickets: number[];
}

export interface WrapperTree {
  wrapper: number;
  /** In wrapper order, each spec's tickets in the spec's order. */
  tickets: WrapperTicket[];
  specs: WrapperSpec[];
}

interface RestIssue {
  number: number;
  title: string;
  state: IssueState;
  body?: string | null;
  // biome-ignore lint/style/useNamingConvention: GitHub's response field
  sub_issues_summary?: { total: number };
  // biome-ignore lint/style/useNamingConvention: GitHub's response field
  issue_dependencies_summary?: {
    // biome-ignore lint/style/useNamingConvention: GitHub's response field
    total_blocked_by: number;
  };
}

interface GhApiInput {
  endpoint: string;
}

function ghApi<T>({ endpoint }: GhApiInput): T {
  const result = spawnSync('gh', ['api', endpoint], { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`gh api ${endpoint} failed: ${result.stderr.trim()}`);
  }
  return JSON.parse(result.stdout) as T;
}

interface IssueNumberInput {
  number: number;
}

function subIssues({ number }: IssueNumberInput): RestIssue[] {
  return ghApi({ endpoint: `${ISSUES}/${number}/sub_issues?${PAGE}` });
}

interface BlockersInput {
  issue: RestIssue;
}

function blockersOf({ issue }: BlockersInput): IssueRef[] {
  const summary = issue.issue_dependencies_summary;
  if (summary !== undefined && summary.total_blocked_by === 0) return [];
  const blockers = ghApi<RestIssue[]>({
    endpoint: `${ISSUES}/${issue.number}/dependencies/blocked_by?${PAGE}`,
  });
  return blockers.map(({ number, state }) => ({ number, state }));
}

const INTRO_ITEM = /^\s*[-*]\s+#(\d+)\b/;
const ISOLATED = /\bisolated\b/i;

interface BodyInput {
  body: string;
}

/** Children whose intro-list item (`- #<n>…`, before the first `## `) says "isolated". */
export function isolatedChildren({ body }: BodyInput): Set<number> {
  const isolated = new Set<number>();
  for (const line of body.split('\n')) {
    if (line.startsWith('## ')) break;
    const item = INTRO_ITEM.exec(line);
    if (item?.[1] !== undefined && ISOLATED.test(line)) {
      isolated.add(Number(item[1]));
    }
  }
  return isolated;
}

interface ReadInput {
  wrapper: number;
}

export function readWrapperTree({ wrapper }: ReadInput): WrapperTree {
  const { body } = ghApi<RestIssue>({ endpoint: `${ISSUES}/${wrapper}` });
  const isolated = isolatedChildren({ body: body ?? '' });
  const tickets: WrapperTicket[] = [];
  const specs: WrapperSpec[] = [];

  for (const child of subIssues({ number: wrapper })) {
    const childIsolated = isolated.has(child.number);
    const childBlockers = blockersOf({ issue: child });
    const isSpec = (child.sub_issues_summary?.total ?? 0) > 0;
    if (!isSpec) {
      tickets.push({
        number: child.number,
        title: child.title,
        state: child.state,
        isolated: childIsolated,
        blockedBy: childBlockers,
      });
      continue;
    }
    const specTickets = subIssues({ number: child.number });
    specs.push({
      number: child.number,
      state: child.state,
      tickets: specTickets.map(({ number }) => number),
    });
    for (const ticket of specTickets) {
      const ownBlockers = blockersOf({ issue: ticket });
      tickets.push({
        number: ticket.number,
        title: ticket.title,
        state: ticket.state,
        spec: child.number,
        isolated: childIsolated,
        blockedBy: [...ownBlockers, ...childBlockers],
      });
    }
  }
  return { wrapper, tickets, specs };
}
