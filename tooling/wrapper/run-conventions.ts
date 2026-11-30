import { spawnSync } from 'node:child_process';

/**
 * The wrapper-run conventions every `wrapper:` git script shares: how a
 * ticket branch is named, which integration branch a run merges into (and
 * its `--integration` override), and how git is called.
 */

/** A ticket branch, `<type>/<ticket>-<slug>`; the first group is the ticket. */
export const TICKET_BRANCH = /^[a-z]+\/(\d+)-/;
export const INTEGRATION_FLAG = '--integration';

export interface WrapperArguments {
  wrapper: number;
  /** `spec/<wrapper>-ticket-batch`, unless `--integration <branch>` names another. */
  integration: string;
  /** The switches given, each at most once. */
  switches: Set<string>;
}

export interface WrapperArgumentsInput {
  argv: string[];
  /** Thrown as the error's message when the arguments don't parse. */
  usage: string;
  /** Flags without a value the script accepts, such as `--apply`. */
  switches?: string[];
}

/**
 * `<wrapper> [--integration <branch>] [switch…]`, in any order after the
 * wrapper number; each flag at most once.
 */
export function parseWrapperArguments({
  argv,
  usage,
  switches: allowed = [],
}: WrapperArgumentsInput): WrapperArguments {
  const [first, ...rest] = argv;
  const wrapper = Number(first);
  if (!Number.isInteger(wrapper) || wrapper <= 0) throw new Error(usage);
  let integration: string | undefined;
  const switches = new Set<string>();
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index] ?? '';
    if (allowed.includes(flag) && !switches.has(flag)) {
      switches.add(flag);
      continue;
    }
    const value = rest[index + 1];
    if (
      flag !== INTEGRATION_FLAG ||
      value === undefined ||
      integration !== undefined
    ) {
      throw new Error(usage);
    }
    integration = value;
    index += 1;
  }
  return {
    wrapper,
    integration: integration ?? `spec/${wrapper}-ticket-batch`,
    switches,
  };
}

export interface GitInput {
  args: string[];
}

/** git here; a failure throws, naming the command and git's error. */
export function git({ args }: GitInput): string {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }
  return result.stdout;
}
