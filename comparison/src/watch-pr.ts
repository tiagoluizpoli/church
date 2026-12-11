import path from 'node:path';
import { parseArgs } from 'node:util';
import { now } from '@church/time';
import { gh, viewPr } from '@/gh';
import { cancelRun, readRecord, runningRecord } from '@/pr-runs';

/**
 * The coordinator's trigger (#1565), no agents and no tokens:
 *
 *   bun comparison/src/watch-pr.ts --pr <n> [--interval <seconds>]
 *
 * Polls the PR. When the Develop Gate passes on a head commit not yet run,
 * starts `pr-run.ts` for it; a new push cancels the running run at once, and
 * the new head starts once its own gate passes. Exits when the PR is merged
 * or closed.
 */

export const GATE_CHECK = 'Develop Gate (Fast + Affected)';

export type Gate = 'pass' | 'fail' | 'pending';

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
}

/** The gate's state from the head commit's check runs (GitHub REST API). */
export function gateState(checks: CheckRun[]): Gate {
  const gate = checks.find((check) => check.name === GATE_CHECK);
  if (!gate || gate.status !== 'completed') return 'pending';
  return gate.conclusion === 'success' ? 'pass' : 'fail';
}

export interface WatchState {
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  head: string;
  gate: Gate;
  /** The last head commit a run was started for. */
  started?: string;
  /** The commit the running run checks, if one runs. */
  running?: string;
}

export type Action = 'start' | 'cancel' | 'wait' | 'stop';

export function nextAction(input: WatchState): Action {
  if (input.state !== 'OPEN') return 'stop';
  if (input.running && input.running !== input.head) return 'cancel';
  if (input.started === input.head) return 'wait';
  return input.gate === 'pass' ? 'start' : 'wait';
}

// The check-runs API, not `gh pr checks --json`: older gh (2.45 on this PC) lacks --json there.
function readGate(head: string): Gate {
  const output = gh(
    [
      'api',
      '--paginate',
      `repos/{owner}/{repo}/commits/${head}/check-runs`,
      '--jq',
      '.check_runs[] | {name, status, conclusion}',
    ],
    { allowFail: true },
  );
  return gateState(
    output
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as CheckRun),
  );
}

async function main() {
  const { values } = parseArgs({
    options: { pr: { type: 'string' }, interval: { type: 'string' } },
  });
  const pr = Number(values.pr);
  if (!Number.isInteger(pr) || pr <= 0) {
    console.error('usage: watch-pr.ts --pr <n> [--interval <seconds>]');
    process.exit(2);
  }
  const interval = Number(values.interval ?? 60) * 1000;
  let started = readRecord({ pr })?.commit;
  for (;;) {
    const view = viewPr(pr);
    const gate = view.state === 'OPEN' ? readGate(view.headRefOid) : 'pending';
    // A push between the two reads: look again before acting on the gate.
    if (viewPr(pr).headRefOid !== view.headRefOid) continue;
    const running = runningRecord({ pr })?.commit;
    const action = nextAction({
      state: view.state,
      head: view.headRefOid,
      gate,
      started,
      running,
    });
    const at = `${now()} #${pr} ${view.headRefOid.slice(0, 12)}`;
    if (action === 'stop') {
      console.log(`${at}: ${view.state.toLowerCase()}, done watching`);
      return;
    }
    if (action === 'cancel') {
      console.log(
        `${at}: new push, cancelling the run for ${running?.slice(0, 12)}`,
      );
      await cancelRun({ pr });
      continue;
    }
    if (action === 'start') {
      console.log(`${at}: gate passed, starting a run`);
      Bun.spawn(
        [
          'bun',
          path.join(import.meta.dir, 'pr-run.ts'),
          '--pr',
          String(pr),
          '--commit',
          view.headRefOid,
        ],
        { stdout: 'inherit', stderr: 'inherit' },
      );
      started = view.headRefOid;
    }
    await Bun.sleep(interval);
  }
}

if (import.meta.main) await main();
