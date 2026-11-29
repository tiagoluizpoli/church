import { spawnSync } from 'node:child_process';
import {
  HOSTS_FILE,
  HostsConfigError,
  type Machine,
  readHosts,
} from '../hosts/hosts-config';
import { createRunner, type Runner, shellQuote } from '../hosts/runner';
import { gh } from './gh';
import { readWrapperTree } from './wrapper-tree';

/**
 * `bun run wrapper:cleanup <wrapper> [--apply] [--integration <branch>]`
 * (#1294): finds the branches a wrapper run left behind on origin, on this
 * machine and on every machine in the ignored hosts file (over ssh in a login
 * shell), and with `--apply` deletes the ones that are safe to delete.
 *
 * - Candidates: the wrapper tree's ticket branches (`<type>/<ticket>-<slug>`),
 *   the integration branch, and `tmp/` and `throwaway/` branches.
 * - Deleted (with `--apply`): a candidate that is an ancestor of the machine's
 *   `origin/develop` after a fetch, or a throwaway branch whose every pull
 *   request is closed. A branch checked out in a worktree is never deleted.
 *   The rest are listed with the reason each was kept.
 * - Reported, never deleted: each machine's extra worktrees and the output of
 *   `bun run db:prune`, which is a dry run without `--apply`; skipped on a
 *   `"services": "tunnel"` machine, whose PostgreSQL is shared.
 *
 * It exits 1 when a machine can't be reached or a deletion fails.
 */

const USAGE =
  'usage: bun run wrapper:cleanup <wrapper> [--apply] [--integration <branch>]';
const APPLY_FLAG = '--apply';
const INTEGRATION_FLAG = '--integration';
const DEVELOP = 'origin/develop';
const TICKET_BRANCH = /^[a-z]+\/(\d+)-/;
const THROWAWAY_PREFIXES = ['tmp/', 'throwaway/'];
const PULLS = 'repos/{owner}/{repo}/pulls';
const LABEL_WIDTH = 14;
/** Every call on one machine shares this deadline. */
const MACHINE_TIMEOUT_MS = 10 * 60 * 1000;

const MERGED = `merged into ${DEVELOP}`;
const NOT_MERGED = `not merged into ${DEVELOP}`;

interface FailInput {
  message: string;
}

function fail({ message }: FailInput): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

interface Arguments {
  wrapper: number;
  apply: boolean;
  integration: string;
}

interface ParseInput {
  argv: string[];
}

function parseArguments({ argv }: ParseInput): Arguments {
  const [first, ...rest] = argv;
  const wrapper = Number(first);
  if (!Number.isInteger(wrapper) || wrapper <= 0) fail({ message: USAGE });
  let apply = false;
  let integration = `spec/${wrapper}-ticket-batch`;
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    if (flag === APPLY_FLAG && !apply) {
      apply = true;
      continue;
    }
    const value = rest[index + 1];
    if (flag !== INTEGRATION_FLAG || value === undefined) {
      fail({ message: USAGE });
    }
    integration = value;
    index += 1;
  }
  return { wrapper, apply, integration };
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

/** The git common directory, and the primary checkout this machine is cleaned in. */
function localClone(): { commonDir: string; clonePath: string } {
  const commonDir = git({
    args: ['rev-parse', '--path-format=absolute', '--git-common-dir'],
  }).trim();
  const first =
    git({ args: ['worktree', 'list', '--porcelain'] }).split('\n')[0] ?? '';
  return { commonDir, clonePath: first.replace(/^worktree /, '') };
}

/** The clone path as a shell word, keeping a leading `~/` to the user's home. */
function cloneWord({ clonePath }: Machine): string {
  return clonePath.startsWith('~/')
    ? `"$HOME"/${shellQuote(clonePath.slice(2))}`
    : shellQuote(clonePath);
}

// Section markers in the inventory script's output.
const HEADS = '# heads';
const HEADS_MERGED = '# heads merged';
const ORIGIN = '# origin';
const ORIGIN_MERGED = '# origin merged';
const WORKTREES = '# worktrees';

/** What one clone knows, after a fetch. */
interface Inventory {
  /** Local branch → the worktree it is checked out in ('' when none). */
  heads: Map<string, string>;
  headsMerged: Set<string>;
  originHeads: Set<string>;
  originMerged: Set<string>;
  /** Worktrees other than the clone itself, as `<path> (<branch>)`. */
  extraWorktrees: string[];
}

interface MachineContext {
  machine: Machine;
  runner: Runner;
}

interface ScriptInput {
  context: MachineContext;
  script: string;
}

interface ScriptResult {
  ok: boolean;
  stdout: string;
  /** The last line of stderr, or the exit status. */
  error: string;
}

async function runInClone({
  context,
  script,
}: ScriptInput): Promise<ScriptResult> {
  const result = await context.runner.run(
    `cd ${cloneWord(context.machine)} && export GIT_TERMINAL_PROMPT=0 && ${script}`,
  );
  const lines = result.stderr.trim().split('\n');
  const last = lines[lines.length - 1]?.trim() ?? '';
  const error = result.timedOut
    ? 'timed out'
    : last || `exit status ${result.status}`;
  return { ok: result.status === 0, stdout: result.stdout, error };
}

const INVENTORY_SCRIPT = [
  'git fetch --quiet --prune origin',
  `echo ${shellQuote(HEADS)}`,
  "git for-each-ref --format='%(refname:lstrip=2)%09%(worktreepath)' refs/heads/",
  `echo ${shellQuote(HEADS_MERGED)}`,
  `git for-each-ref --format='%(refname:lstrip=2)' --merged refs/remotes/${DEVELOP} refs/heads/`,
  `echo ${shellQuote(ORIGIN)}`,
  "git for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin/",
  `echo ${shellQuote(ORIGIN_MERGED)}`,
  `git for-each-ref --format='%(refname:lstrip=3)' --merged refs/remotes/${DEVELOP} refs/remotes/origin/`,
  `echo ${shellQuote(WORKTREES)}`,
  'git worktree list --porcelain',
].join(' && ');

interface SectionsInput {
  stdout: string;
}

function sections({ stdout }: SectionsInput): Map<string, string[]> {
  const result = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('# ')) {
      current = [];
      result.set(line, current);
    } else if (line !== '') {
      current?.push(line);
    }
  }
  return result;
}

interface WorktreesInput {
  porcelain: string[];
}

/** Every worktree but the first, which is the clone itself. */
function extraWorktrees({ porcelain }: WorktreesInput): string[] {
  const worktrees: string[] = [];
  for (const line of porcelain) {
    if (line.startsWith('worktree ')) {
      worktrees.push(line.slice('worktree '.length));
    } else if (line.startsWith('branch ') && worktrees.length > 0) {
      const name = line.slice('branch refs/heads/'.length);
      worktrees[worktrees.length - 1] += ` (${name})`;
    } else if (line === 'detached' && worktrees.length > 0) {
      worktrees[worktrees.length - 1] += ' (detached)';
    }
  }
  return worktrees.slice(1);
}

interface InventoryInput {
  stdout: string;
}

function parseInventory({ stdout }: InventoryInput): Inventory {
  const parts = sections({ stdout });
  const heads = new Map<string, string>();
  for (const line of parts.get(HEADS) ?? []) {
    const [name = '', worktree = ''] = line.split('\t');
    heads.set(name, worktree);
  }
  const notHead = (name: string) => name !== 'HEAD';
  return {
    heads,
    headsMerged: new Set(parts.get(HEADS_MERGED)),
    originHeads: new Set((parts.get(ORIGIN) ?? []).filter(notHead)),
    originMerged: new Set((parts.get(ORIGIN_MERGED) ?? []).filter(notHead)),
    extraWorktrees: extraWorktrees({ porcelain: parts.get(WORKTREES) ?? [] }),
  };
}

interface CandidateRules {
  tickets: Set<number>;
  integration: string;
}

interface CandidateInput {
  rules: CandidateRules;
  name: string;
}

function isThrowaway(name: string): boolean {
  return THROWAWAY_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function isCandidate({ rules, name }: CandidateInput): boolean {
  if (name === rules.integration || isThrowaway(name)) return true;
  const ticket = TICKET_BRANCH.exec(name)?.[1];
  return ticket !== undefined && rules.tickets.has(Number(ticket));
}

interface PullRequest {
  number: number;
  state: string;
}

interface PullsInput {
  name: string;
}

/** The pull requests whose head is `name`, through GitHub's REST API. */
function pullsOf({ name }: PullsInput): PullRequest[] {
  // gh fills in `{owner}` only unencoded.
  const head = `{owner}:${encodeURIComponent(name)}`;
  const endpoint = `${PULLS}?head=${head}&state=all&per_page=100`;
  const value: unknown = JSON.parse(gh({ args: ['api', endpoint] }));
  if (!Array.isArray(value)) {
    throw new Error(`gh api ${endpoint}: expected a list of pull requests`);
  }
  return value.map((item: unknown) => {
    const { number, state } = (item ?? {}) as Record<string, unknown>;
    if (typeof number !== 'number' || typeof state !== 'string') {
      throw new Error(
        `gh api ${endpoint}: a pull request lacks number or state`,
      );
    }
    return { number, state };
  });
}

interface Verdict {
  delete: boolean;
  reason: string;
}

interface ThrowawayInput {
  pulls: PullRequest[];
}

/** An unmerged throwaway branch goes once every pull request for it is closed. */
function throwawayVerdict({ pulls }: ThrowawayInput): Verdict {
  if (pulls.length === 0) {
    return {
      delete: false,
      reason: `${NOT_MERGED}, and it has no pull request`,
    };
  }
  const open = pulls.filter(({ state }) => state !== 'closed');
  if (open.length === 0) {
    const names = pulls.map(({ number }) => `#${number}`).join(', ');
    return { delete: true, reason: `PR ${names} closed` };
  }
  const names = open.map(({ number }) => `#${number}`).join(', ');
  return { delete: false, reason: `${NOT_MERGED}, and PR ${names} is open` };
}

interface Decision {
  name: string;
  verdict: Verdict;
}

interface DecideInput {
  names: string[];
  merged: Set<string>;
  /** Branch → the worktree it is checked out in. */
  checkedOut?: Map<string, string>;
  throwaways: Map<string, Verdict>;
}

function decide({
  names,
  merged,
  checkedOut,
  throwaways,
}: DecideInput): Decision[] {
  return [...names].sort().map((name) => {
    const worktree = checkedOut?.get(name);
    if (worktree) {
      return {
        name,
        verdict: { delete: false, reason: `checked out in ${worktree}` },
      };
    }
    if (merged.has(name)) {
      return { name, verdict: { delete: true, reason: MERGED } };
    }
    const throwaway = throwaways.get(name);
    if (throwaway) return { name, verdict: throwaway };
    return { name, verdict: { delete: false, reason: NOT_MERGED } };
  });
}

interface LineInput {
  label: string;
  text: string;
}

function line({ label, text }: LineInput): string {
  return `  ${label.padEnd(LABEL_WIDTH)}${text}`;
}

interface DeleteInput {
  context: MachineContext;
  decisions: Decision[];
  apply: boolean;
  /** Deletes the branches on origin instead of in the clone. */
  onOrigin: boolean;
}

interface DeleteResult {
  lines: string[];
  failed: boolean;
}

/** Deletes the branches the decisions allow (with --apply) and reports every decision. */
async function deleteBranches({
  context,
  decisions,
  apply,
  onOrigin,
}: DeleteInput): Promise<DeleteResult> {
  if (decisions.length === 0) {
    return {
      lines: [line({ label: 'branches', text: 'none of the run' })],
      failed: false,
    };
  }
  const doomed = decisions
    .filter(({ verdict }) => verdict.delete)
    .map(({ name }) => name);
  const failures = new Map<string, string>();
  if (apply && doomed.length > 0) {
    const words = doomed.map(shellQuote).join(' ');
    const command = onOrigin
      ? `git push --quiet origin --delete ${words}`
      : `git branch --quiet -D -- ${words}`;
    const list = onOrigin
      ? 'git ls-remote --heads origin'
      : "git for-each-ref --format='%(refname:lstrip=2)' refs/heads/";
    const deletion = await runInClone({ context, script: command });
    const check = await runInClone({ context, script: list });
    const remaining = new Set(
      check.stdout
        .split('\n')
        .map((text) => text.replace(/^.*refs\/heads\//, '')),
    );
    for (const name of doomed) {
      if (!check.ok) failures.set(name, check.error);
      else if (remaining.has(name)) failures.set(name, deletion.error);
    }
  }
  const lines = decisions.map(({ name, verdict }) => {
    const failure = failures.get(name);
    if (failure !== undefined) {
      return line({ label: 'failed', text: `${name} (${failure})` });
    }
    let label = 'keep';
    if (verdict.delete) label = apply ? 'deleted' : 'would delete';
    return line({ label, text: `${name} (${verdict.reason})` });
  });
  return { lines, failed: failures.size > 0 };
}

interface MachineRun {
  context: MachineContext;
  inventory?: Inventory;
  error?: string;
}

interface InventoryRunInput {
  context: MachineContext;
}

async function inventoryOf({
  context,
}: InventoryRunInput): Promise<MachineRun> {
  const result = await runInClone({ context, script: INVENTORY_SCRIPT });
  if (!result.ok) return { context, error: result.error };
  return { context, inventory: parseInventory({ stdout: result.stdout }) };
}

interface PruneInput {
  context: MachineContext;
}

const PRUNE_SKIPPED =
  "skipped: tunnel mode shares PostgreSQL, so its dry run would list other machines' databases";

/**
 * `bun run db:prune` without `--apply`: its dry-run report. Skipped in tunnel
 * mode: db:prune knows only its own clone's worktrees, so on a shared
 * PostgreSQL it would list every other machine's databases as stale.
 */
async function pruneReport({ context }: PruneInput): Promise<string[]> {
  if (context.machine.services === 'tunnel') {
    return [line({ label: 'db:prune', text: PRUNE_SKIPPED })];
  }
  const result = await context.runner.run(
    `cd ${cloneWord(context.machine)} && bun run db:prune 2>&1`,
  );
  const status = result.timedOut ? 'timed out' : `exited ${result.status}`;
  const output = result.stdout
    .split('\n')
    .filter((text) => text.trim() !== '')
    .map((text) => `    ${text}`);
  return [`  db:prune (dry run) ${status}:`, ...output];
}

interface HeaderInput {
  machine: Machine;
}

function header({ machine }: HeaderInput): string {
  const where = machine.kind === 'local' ? 'here' : machine.ssh;
  return `${machine.name} (${where})`;
}

async function main(): Promise<void> {
  const { wrapper, apply, integration } = parseArguments({
    argv: process.argv.slice(2),
  });
  const { commonDir, clonePath } = localClone();
  let machines: Machine[];
  try {
    machines = readHosts({ commonDir, localClonePath: clonePath }).machines;
  } catch (error) {
    if (!(error instanceof HostsConfigError)) throw error;
    fail({ message: `${commonDir}/${HOSTS_FILE}: ${error.message}` });
  }
  const tree = readWrapperTree({ wrapper });
  const rules: CandidateRules = {
    tickets: new Set(tree.tickets.map(({ number }) => number)),
    integration,
  };

  const contexts = machines.map((machine) => ({
    machine,
    runner: createRunner({
      machine,
      deadline: performance.now() + MACHINE_TIMEOUT_MS,
    }),
  }));
  const runs = await Promise.all(
    contexts.map((context) => inventoryOf({ context })),
  );

  // Unmerged throwaway branches anywhere: ask GitHub once per name.
  const throwawayNames = new Set<string>();
  for (const { inventory } of runs) {
    if (!inventory) continue;
    const unmerged = [
      ...[...inventory.heads.keys()].filter(
        (name) => !inventory.headsMerged.has(name),
      ),
      ...[...inventory.originHeads].filter(
        (name) => !inventory.originMerged.has(name),
      ),
    ];
    for (const name of unmerged) {
      if (isThrowaway(name)) throwawayNames.add(name);
    }
  }
  const throwaways = new Map<string, Verdict>();
  for (const name of [...throwawayNames].sort()) {
    throwaways.set(name, throwawayVerdict({ pulls: pullsOf({ name }) }));
  }
  const candidates = (names: Iterable<string>) =>
    [...names].filter((name) => isCandidate({ rules, name }));

  let failed = false;
  const output = [
    apply
      ? `Wrapper #${wrapper} cleanup: ${APPLY_FLAG}`
      : `Wrapper #${wrapper} cleanup: dry run; ${APPLY_FLAG} deletes`,
  ];

  const [here] = runs;
  if (here?.inventory) {
    const decisions = decide({
      names: candidates(here.inventory.originHeads),
      merged: here.inventory.originMerged,
      throwaways,
    });
    const result = await deleteBranches({
      context: here.context,
      decisions,
      apply,
      onOrigin: true,
    });
    failed ||= result.failed;
    output.push('origin', ...result.lines);
  }

  const reports = await Promise.all(
    runs.map(async ({ context, inventory, error }) => {
      const lines = [header(context)];
      if (!inventory) {
        lines.push(line({ label: 'unreachable', text: error ?? '' }));
        return { lines, failed: true };
      }
      const decisions = decide({
        names: candidates(inventory.heads.keys()),
        merged: inventory.headsMerged,
        checkedOut: inventory.heads,
        throwaways,
      });
      const result = await deleteBranches({
        context,
        decisions,
        apply,
        onOrigin: false,
      });
      lines.push(...result.lines);
      if (inventory.extraWorktrees.length === 0) {
        lines.push(
          line({ label: 'worktrees', text: 'none besides the clone' }),
        );
      }
      for (const worktree of inventory.extraWorktrees) {
        lines.push(line({ label: 'worktree', text: worktree }));
      }
      lines.push(...(await pruneReport({ context })));
      return { lines, failed: result.failed };
    }),
  );
  for (const report of reports) {
    output.push(...report.lines);
    failed ||= report.failed;
  }
  console.log(output.join('\n'));
  if (failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  fail({ message });
});
