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

/** GitHub's snake_case response fields, read by name. */
const SUB_ISSUES_SUMMARY = 'sub_issues_summary';
const DEPENDENCIES_SUMMARY = 'issue_dependencies_summary';
const TOTAL_BLOCKED_BY = 'total_blocked_by';
const TOTAL = 'total';

/** An issue as this reader uses it, validated from a REST response. */
interface RestIssue extends IssueRef {
  title: string;
  body: string;
  subIssueCount: number;
  /** Undefined when GitHub omits the summary: then the edges are read. */
  blockerCount?: number;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface CountInput {
  object: Json;
  summaryKey: string;
  countKey: string;
}

/** `object[summaryKey][countKey]` when it is a number. */
function readCount({ object, summaryKey, countKey }: CountInput) {
  const summary = object[summaryKey];
  if (!isObject(summary)) return undefined;
  const count = summary[countKey];
  return typeof count === 'number' ? count : undefined;
}

interface ParseIssueInput {
  value: unknown;
  endpoint: string;
}

function parseIssue({ value, endpoint }: ParseIssueInput): RestIssue {
  if (!isObject(value)) {
    throw new Error(`gh api ${endpoint}: expected an issue object`);
  }
  const { number, title, state, body } = value;
  const validState = state === 'open' || state === 'closed';
  if (typeof number !== 'number' || typeof title !== 'string' || !validState) {
    throw new Error(
      `gh api ${endpoint}: an issue lacks number, title or state`,
    );
  }
  const subIssueCount = readCount({
    object: value,
    summaryKey: SUB_ISSUES_SUMMARY,
    countKey: TOTAL,
  });
  const blockerCount = readCount({
    object: value,
    summaryKey: DEPENDENCIES_SUMMARY,
    countKey: TOTAL_BLOCKED_BY,
  });
  return {
    number,
    title,
    state,
    body: typeof body === 'string' ? body : '',
    subIssueCount: subIssueCount ?? 0,
    blockerCount,
  };
}

interface GhApiInput {
  endpoint: string;
}

function ghApi({ endpoint }: GhApiInput): unknown {
  const result = spawnSync('gh', ['api', endpoint], { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`gh api ${endpoint} failed: ${result.stderr.trim()}`);
  }
  return JSON.parse(result.stdout);
}

function readIssue({ endpoint }: GhApiInput): RestIssue {
  const value = ghApi({ endpoint });
  return parseIssue({ value, endpoint });
}

function readIssues({ endpoint }: GhApiInput): RestIssue[] {
  const value = ghApi({ endpoint });
  if (!Array.isArray(value)) {
    throw new Error(`gh api ${endpoint}: expected a list of issues`);
  }
  return value.map((item) => parseIssue({ value: item, endpoint }));
}

interface IssueNumberInput {
  number: number;
}

function subIssues({ number }: IssueNumberInput): RestIssue[] {
  return readIssues({ endpoint: `${ISSUES}/${number}/sub_issues?${PAGE}` });
}

interface BlockersInput {
  issue: RestIssue;
}

function blockersOf({ issue }: BlockersInput): IssueRef[] {
  if (issue.blockerCount === 0) return [];
  const blockers = readIssues({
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
  const { body } = readIssue({ endpoint: `${ISSUES}/${wrapper}` });
  const isolated = isolatedChildren({ body });
  const tickets: WrapperTicket[] = [];
  const specs: WrapperSpec[] = [];

  for (const child of subIssues({ number: wrapper })) {
    const childIsolated = isolated.has(child.number);
    const childBlockers = blockersOf({ issue: child });
    const isSpec = child.subIssueCount > 0;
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
