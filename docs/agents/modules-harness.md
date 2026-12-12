# Modules effort: harness runs, differences and stacking

Until the modules landing (#1534), every child PR into `develop-modules` is
checked by the comparison harness, which renders `modules-baseline` and the
child's head commit side by side ([spec #1535](https://github.com/tiagoluizpoli/church/issues/1535),
"Automation" and "Stacking"). The harness lives on the throwaway
`prototype/modules-comparison` branch, never in this tree; its
[README](https://github.com/tiagoluizpoli/church/blob/prototype/modules-comparison/comparison/README.md#pr-runs-1565)
documents the commands. Every coordinator running a child (an `/implement-spec`
run, a wrapper run, or by hand) follows this page.

## Starting and restarting runs

- Run the harness from a checkout of `prototype/modules-comparison` on this PC.
- Once a child's PR is open, start its watcher in a terminal that stays open:

  ```sh
  bun comparison/src/watch-pr.ts --pr <n>
  ```

  When the Develop Gate passes on the PR's head commit, the watcher starts a
  harness run at that commit. A new push cancels the running run at once, and
  the new head commit's run starts when its own gate passes. The watcher exits
  when the PR is merged or closed. It uses plain scripts, no agents and no tokens.
- To run once by hand: `bun comparison/src/pr-run.ts --pr <n>`. It refuses to
  start a second run for the commit already running.
- Each run writes its report into one PR comment, updated in place: the
  commit checked, PASS, FAIL or INVALID, and the unexplained and explained
  differences with links to their baseline, branch and diff images. The run
  covers the screens lane, and the journeys lane once it exists.

- Runs never share a machine (owner, 2026-12-12). A run refuses a machine whose
  `harness.lock` names another live run, and waits or skips it.
- Agents writing or proving journeys run the harness on their own machine only
  (`--hosts` set to that machine). Only the coordinator starts runs that use all
  three machines, and only while no agent is running one.

## When a child may merge

A child merges only after a **clean report (PASS) for its final head commit**.
A report for an older commit, a running, cancelled or failed run, or an
INVALID run (for example one that crossed midnight) does not count: push the
fix or rerun, and wait for PASS on the commit that will merge.

## Handling each unexplained difference

Look at its images, then do exactly one of these:

1. **Regression** (the child changed something it should not have): fix it in
   the child's branch and push. The push restarts the run.
2. **The child's spec forces it**: add a row to
   [`docs/modules-behaviour-changes.md`](../modules-behaviour-changes.md) in the
   same PR, with Reason `no other way` and a link to the spec line that forces
   it, and keys that explain only this difference. Push; the run restarts.
3. **Neither**: ask the owner, with the image links and what changed. Change
   nothing until they answer. If they keep the change, log it with Reason
   `owner decided` and a link to their answer; otherwise fix it as a
   regression.

The log holds only changes that `modules-baseline` does not contain yet. When
the baseline is re-snapshotted, rows whose commits are ancestors of the new
tag (`git merge-base --is-ancestor <commit> modules-baseline`) move to
[`docs/modules-behaviour-changes-in-baseline.md`](../modules-behaviour-changes-in-baseline.md),
which the harness does not read, so they cannot explain a later regression.

Never widen a key, loosen a threshold or mask a region to make a difference
go away. A screen that flickers between identical runs is a harness problem:
fix it on the prototype branch with a mask or a settle wait.

## Stacking, one deep

- Child N+1 may start on child N's branch while N's run goes on. Never stack
  deeper: N+2 waits until N has merged.
- N+1 never merges before N.
- While N's report fails, N+1 stops: no new work and no merge. Once N's fix is
  pushed (or merged), merge N's branch into N+1's branch to take the fix, and
  continue. After N merges into `develop-modules`, retarget N+1's PR to
  `develop-modules` and merge `develop-modules` into it.
- N+1 then needs its own clean report for its own final head commit.

## Gates wait for harness runs

Harness units take priority over worker gates. `bun run validate` and
`bun run validate:affected` wait, with a status line, while a harness run
holds `~/.local/state/church-comparison/harness.lock` on the machine. A lock
with no harness process left on that machine is stale and ignored
(`tooling/validation/harness-lock.ts`).

## Before the landing

- **The owner's digest.** Collect every `no other way` row of
  `docs/modules-behaviour-changes.md` into one list (change, child, spec link,
  keys) and give it to the owner to review together, before the landing PR
  merges.
- **Gate wait.** Delete `tooling/validation/harness-lock.ts`, its test and
  its call in `holdValidateLock`.
- **Report images.** The images sit on the orphan branch
  `comparison-report-images`. After the landing, delete it with the prototype
  branch, as the harness README's cleanup steps say:
  `git push origin --delete comparison-report-images`.
