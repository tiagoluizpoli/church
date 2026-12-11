/**
 * Each machine keeps one baseline worktree, built once at `modules-baseline`
 * and reused by every run; only the branch side is built per run (#1562).
 * Paths are relative to the machine's home, so the same words work locally,
 * in a remote shell and as an scp source.
 */

export const ROOT = '.cache/church-comparison';
export const BASELINE_TAG = 'modules-baseline';
/** Written in the baseline worktree after a successful build: the built commit. */
export const BUILT_STAMP = '.comparison-built';

export type Side = 'baseline' | 'branch';

/** Remote harness copies, one per harness commit: runs at different commits
 * never share one, runs at the same commit reuse it. */
export const HARNESSES = `${ROOT}/harnesses`;
export const harnessPath = ({ ref }: { ref: string }) => `${HARNESSES}/${ref}`;
export const runPath = ({ run }: { run: string }) => `${ROOT}/runs/${run}`;

/** The side's worktree: the shared baseline, or this run's branch. */
export function sideWorktree({ side, run }: { side: Side; run: string }) {
  return side === 'baseline'
    ? `${ROOT}/baseline`
    : `${runPath({ run })}/branch`;
}

/** Prints `ready` when the worktree is at modules-baseline and was built there, else `missing`. */
export function baselineReadyScript({ path }: { path: string }) {
  return `(cd ${path} 2>/dev/null \
&& head=$(git rev-parse HEAD) \
&& [ "$head" = "$(git rev-parse -q --verify '${BASELINE_TAG}^{commit}')" ] \
&& [ "$head" = "$(cat ${BUILT_STAMP} 2>/dev/null)" ] \
&& echo ready) || echo missing`;
}

/** Run after the baseline build succeeds. */
export function markBuiltScript({ path }: { path: string }) {
  return `cd ${path} && git rev-parse HEAD > ${BUILT_STAMP}`;
}
