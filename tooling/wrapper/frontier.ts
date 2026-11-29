import { spawnSync } from 'node:child_process';
import {
  type IssueRef,
  readWrapperTree,
  type WrapperTicket,
} from './wrapper-tree';

/**
 * `bun run wrapper:frontier <wrapper> [--integration <branch>]` (#1290):
 * prints each ticket of a wrapper as landed, in progress, ready or blocked.
 *
 * - Landed: the issue is closed, or a `<type>/<ticket>-<slug>` branch (here
 *   or on origin) is merged into the integration branch: its tip is an
 *   ancestor of the integration branch but not on its first-parent line, so
 *   a branch just cut from the integration branch does not count.
 * - In progress: not landed, and such a branch exists here or on origin.
 * - Ready: neither, and every blocked-by edge points at a landed issue.
 * - Blocked: the rest, naming the blockers not yet landed.
 *
 * Git and GitHub are the only state; it fetches origin first.
 */

const USAGE =
  'usage: bun run wrapper:frontier <wrapper> [--integration <branch>]';
const INTEGRATION_FLAG = '--integration';
const LOCAL = 'refs/heads/';
const ORIGIN = 'refs/remotes/origin/';
const TICKET_BRANCH = /^[a-z]+\/(\d+)-/;
const STATUS_WIDTH = 13;

type Status = 'landed' | 'in progress' | 'ready' | 'blocked';

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

interface GitInput {
  args: string[];
}

function git({ args }: GitInput): string {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail({ message: `git ${args.join(' ')} failed: ${result.stderr.trim()}` });
  }
  return result.stdout;
}

interface LinesInput {
  text: string;
}

function lines({ text }: LinesInput): string[] {
  return text.split('\n').filter((line) => line !== '');
}

interface Arguments {
  wrapper: number;
  integration: string;
}

interface ParseInput {
  argv: string[];
}

function parseArguments({ argv }: ParseInput): Arguments {
  const [first, ...rest] = argv;
  const wrapper = Number(first);
  if (!Number.isInteger(wrapper) || wrapper <= 0) fail({ message: USAGE });
  let integration = `spec/${wrapper}-ticket-batch`;
  if (rest.length > 0) {
    const [flag, value] = rest;
    if (flag !== INTEGRATION_FLAG || value === undefined || rest.length !== 2) {
      fail({ message: USAGE });
    }
    integration = value;
  }
  return { wrapper, integration };
}

/** What git knows about the run's branches, read once. */
interface BranchState {
  /** Ticket number → tips of its branches, here and on origin. */
  ticketTips: Map<number, string[]>;
  /** Commits reachable from the integration branch (here or on origin). */
  merged: Set<string>;
  /** Commits on the integration branch's first-parent line. */
  firstParent: Set<string>;
}

interface IntegrationInput {
  integration: string;
}

function readBranches({ integration }: IntegrationInput): BranchState {
  git({ args: ['fetch', '--quiet', '--prune', 'origin'] });
  const refs = lines({
    text: git({
      args: [
        'for-each-ref',
        '--format=%(refname) %(objectname)',
        LOCAL,
        ORIGIN,
      ],
    }),
  });
  const ticketTips = new Map<number, string[]>();
  const integrationRefs: string[] = [];
  for (const line of refs) {
    const [ref = '', tip = ''] = line.split(' ');
    const name = ref.startsWith(LOCAL)
      ? ref.slice(LOCAL.length)
      : ref.slice(ORIGIN.length);
    if (name === integration) {
      integrationRefs.push(ref);
      continue;
    }
    const ticket = TICKET_BRANCH.exec(name)?.[1];
    if (ticket === undefined) continue;
    const number = Number(ticket);
    ticketTips.set(number, [...(ticketTips.get(number) ?? []), tip]);
  }
  if (integrationRefs.length === 0) {
    fail({
      message: `integration branch ${integration} exists neither here nor on origin`,
    });
  }
  const merged = new Set(
    lines({ text: git({ args: ['rev-list', ...integrationRefs] }) }),
  );
  const firstParent = new Set(
    lines({
      text: git({ args: ['rev-list', '--first-parent', ...integrationRefs] }),
    }),
  );
  return { ticketTips, merged, firstParent };
}

interface LandedInput {
  issue: IssueRef;
  branches: BranchState;
}

function isLanded({ issue, branches }: LandedInput): boolean {
  if (issue.state === 'closed') return true;
  const { ticketTips, merged, firstParent } = branches;
  const tips = ticketTips.get(issue.number) ?? [];
  return tips.some((tip) => merged.has(tip) && !firstParent.has(tip));
}

interface Row {
  ticket: WrapperTicket;
  status: Status;
  waitingOn: number[];
}

function main(): void {
  const { wrapper, integration } = parseArguments({
    argv: process.argv.slice(2),
  });
  const tree = readWrapperTree({ wrapper });
  const branches = readBranches({ integration });

  const landed = new Set<number>();
  for (const ticket of tree.tickets) {
    if (isLanded({ issue: ticket, branches })) landed.add(ticket.number);
  }
  // A spec in the tree has landed once it is closed or all its tickets have.
  for (const spec of tree.specs) {
    const allTickets = spec.tickets.every((number) => landed.has(number));
    if (spec.state === 'closed' || allTickets) landed.add(spec.number);
  }
  const blockerLanded = (blocker: IssueRef) =>
    landed.has(blocker.number) || isLanded({ issue: blocker, branches });

  const rows: Row[] = tree.tickets.map((ticket) => {
    if (landed.has(ticket.number)) {
      return { ticket, status: 'landed', waitingOn: [] };
    }
    if (branches.ticketTips.has(ticket.number)) {
      return { ticket, status: 'in progress', waitingOn: [] };
    }
    const missing = ticket.blockedBy.filter(
      (blocker) => !blockerLanded(blocker),
    );
    const waitingOn = [...new Set(missing.map(({ number }) => number))];
    const status = waitingOn.length === 0 ? 'ready' : 'blocked';
    return { ticket, status, waitingOn };
  });

  console.log(`Wrapper #${wrapper}, integration branch ${integration}`);
  for (const { ticket, status, waitingOn } of rows) {
    const notes: string[] = [];
    if (waitingOn.length > 0) {
      const names = waitingOn.map((number) => `#${number}`).join(', ');
      notes.push(`waiting on ${names}`);
    }
    if (ticket.isolated) notes.push('isolated');
    const suffix = notes.length > 0 ? ` (${notes.join('; ')})` : '';
    const label = status.padEnd(STATUS_WIDTH);
    console.log(`${label}#${ticket.number} ${ticket.title}${suffix}`);
  }

  const pending = rows.filter(
    ({ ticket, status }) => !ticket.isolated && status !== 'landed',
  );
  if (pending.length === 0) {
    console.log('all landed');
    return;
  }
  const ready = rows.filter(({ status }) => status === 'ready');
  const readyList = ready.map(({ ticket }) => `#${ticket.number}`).join(', ');
  console.log(`ready: ${readyList === '' ? 'none' : readyList}`);
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  fail({ message });
}
