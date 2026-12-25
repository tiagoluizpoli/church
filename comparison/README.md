# Comparison harness (prototype, never merged)

Lives on `prototype/modules-comparison` only (#1535).

## Path inventory (#1563)

`inventory/<journey>.yaml` holds one tree per journey; `inventory/personas.yaml`
names the eight personas and their dev-seed users; `inventory/REVIEW.md` is generated
for the owner's review.

Each journey file has `journey` (= file name), `title`, `area`, `summary`, `routes`,
optional `notes`, optional `approved` (`YYYY-MM-DD`, the day the owner approved its tree;
REVIEW.md ticks its box), and `tree`: a list of branches. A branch has `when` (plain
words), optional `personas` (keys from `personas.yaml`) and exactly one of `branches`
(more branches) or `leaf`. A leaf has `id` (`<journey>.<kebab>[.<kebab>…]`, unique; the
behaviour log refers to it as `journey:<id>`), `outcome` and `coverage`: `harness`,
`not-compared` or `{spec, test}`, where `spec` is relative to `apps/web` and `test` is
the full Playwright title (describe titles joined by ` › `).

`not-compared` marks a path too hard to reproduce with seeded data and clicks: a
transient failure ("Algo deu errado", a request that fails or gets no answer,
reconnecting), throttling ("Tentativas demais"), or a race (another tab or admin acted
first, something changed or expired while a page or dialog was open, a double tap). It
stays in the inventory, needs a one-line `reason`, counts as covered for the coverage
check (#1564) and is not run by the journeys lane. Only a `harness` leaf is moved there,
never one an E2E test covers; when unsure, it stays `harness`.

```sh
bun comparison/src/inventory.ts           # check ids, personas, E2E tests; print counts
bun comparison/src/inventory.ts --review  # same, then regenerate inventory/REVIEW.md
cd comparison && bun test                 # unit tests, and tsc --noEmit over the harness
```

The E2E check lists tests with `playwright test --list` in `apps/web`, so it needs the
workspace's dependencies installed but no database or running app.

## Spreading a run (#1562)

`src/distribute.ts` `distributeRun` replaces `run.ts`'s local unit loop. It prepares this
PC first (each machine seeds its own side templates on its own Postgres), then `src/queue.ts` hands
units to the machines in `src/hosts.ts` over ssh (plain scripts in a login shell; the
laptop in `zsh -lic`) and copies each unit's results back to
`~/.cache/church-comparison/runs/<run>/units/<id>`, the same path on every machine.

- **Harness copies are per commit.** The machine `run.ts` runs on uses its own checkout
  (the worktree it was started from) as the harness. Every machine reached over ssh runs
  from `~/.cache/church-comparison/harnesses/<harness commit>` (`harnessDir` in
  `src/distribute.ts`): runs at different commits never share a copy, so a PR run from
  the PC can't swap the harness under a worker's own run on the laptop, and runs at the
  same commit reuse it. Prepare and each unit touch `.last-used` in the copy; prepare
  then removes copies of other commits unused for a day that no process runs in
  (`pruneHarnessesScript`). The old single copy, `~/.cache/church-comparison/harness`,
  is no longer used: remove it (`git worktree remove --force`) once no older run uses it.

- Before each unit the queue probes the machine (`src/capacity.ts`): 1-minute load per
  core and `(MemTotal - MemAvailable) / MemTotal`. The PC takes a unit below 70% CPU
  and 80% memory, the laptop and homelab below 80%. Load is the only limit: no machine
  has a fixed number of units. After a start, a machine takes nothing more until that
  unit settles into its probe (`settleMs`, 60 s, or sooner if it ends), so a burst of
  starts can't overshoot the caps; a ceiling of cores/2 units (`safetyCeiling` in
  `src/hosts.ts`) only guards against probe lag. The homelab takes no unit while a
  `validate` gate or a `modules` deploy runs there (`pgrep -f`; a deploy is Dokploy's
  `docker compose -p <church-modules app> … up`, `MODULES_DEPLOY` in `src/hosts.ts`).
  A machine without usable Docker keeps its databases on the shared Postgres (the probe
  reports it): at most 4 such journeys (`SHARED_POSTGRES_JOURNEY_LIMIT`) run at once
  across machines; journeys on a machine's own Postgres have no such limit.
- A machine that can't be reached or prepared is dropped for the run, and its unit
  goes back to the queue, so a run completes on the PC alone.
- Each machine keeps one baseline worktree at `~/.cache/church-comparison/baseline`,
  built once at `modules-baseline` (`src/baseline.ts`: `baselineReadyScript` /
  `markBuiltScript`); only the branch side is built per run.
- **Harness units take priority over worker gates.** While a run uses a machine it holds
  `~/.local/state/church-comparison/harness.lock` there (`run=<id> pid=<holder> since=<time>`),
  created atomically (`ln`) when the machine is prepared and removed when the run ends,
  fails or is interrupted (`lockScript` / `releaseScript` in `src/distribute.ts`, which
  also stop the sides it served). The pid is the run's holder there (`startHolder`), a
  shell that lives as long as `run.ts` (or its ssh client) reads it; a lock whose holder
  fails `kill -0` is stale, and the next run replaces it. Before starting a worker gate
  (`validate`, `validate:affected`, e2e) on a machine, check
  `test -e ~/.local/state/church-comparison/harness.lock` there and wait while it exists.
  The gates themselves don't check it: that hook would change repo tooling on
  `develop-modules`, which this prototype branch never touches.
- **One run at a time.** Runs share each machine's baseline worktree and
  `harness.lock`, so
  `run.ts` (also when `pr-run.ts` or `watch-pr.ts` starts it) takes
  `~/.local/state/church-comparison/run.lock` on the PC first (`run=<id> pid=<pid>`,
  `src/run-lock.ts`). A second run logs `queued behind run <id>` and waits; a lock whose
  pid is gone is taken over. A side's prepare removes another run's branch worktree only
  when that machine's `harness.lock` no longer names its run.
- `src/databases.ts` owns every harness database: `comparison_<run>_<side>_<template|screens|journey_N>`
  on a throwaway Postgres on the machine running them (`ensureLocalServer`: Docker
  container `church-comparison-postgres`, `postgres:18-alpine` on `127.0.0.1:55432`,
  no fsync, gone when it stops; started by prepare when absent), never on the homelab's
  shared Postgres. A side's `db:reseed:dev` fills its development database there (its
  `DATABASE_URL` pointed at the loopback copy), which becomes the run's template; the
  screens lane serves a copy (`CREATE DATABASE … TEMPLATE` refuses a template with open
  sessions) and each journey slot of the warm pool its own copy. Each machine drops the
  run's databases when it ends, fails or is interrupted (`releaseScript`). A machine
  where `docker info` fails (no Docker, or not in its group) falls back to the shared
  Postgres as before (`comparisonServerUrl`,
  logged once), seeding the side worktree's own development database; `--sweep`
  refuses there, since the shared server holds other machines' runs.

```sh
bun comparison/src/databases.ts --prove  # one template copy on this machine's Postgres, then cleanup
bun comparison/src/databases.ts --sweep  # drop every comparison_ database here (after a killed run)
```

## Screens lane (#1561)

Every route of the branch's route tree, for every persona of `inventory/personas.yaml`, on
desktop (1440×900) and phone (412×915), in pt-BR, America/Sao_Paulo and reduced motion,
compared pixel by pixel between `modules-baseline` and a commit.

```sh
bun comparison/src/run.ts --ref <commit> [--hosts pc,laptop,homelab]   # spread over the machines, report; exit 0 = pass
# `pc` is the machine run.ts runs on, and --hosts must include it (#1941): the report
# reads both sides from its disk. To run on the laptop or homelab alone, start run.ts
# there with `--hosts pc`.
bun comparison/src/prepare-side.ts --side <baseline|branch> --ref <commit> --anchor <YYYY-MM-DD> --run <id> --out <dir>
bun comparison/src/prepare-side.ts --stop <side.json>
bun comparison/src/run-unit.ts --lane screens --persona <key> --viewport <desktop|phone> \
  --baseline <side.json> --branch <side.json> --out <dir> [--keep]
bun comparison/src/report.ts --units <dir>... --log <log> --routes <routeTree.gen.ts> --out <dir> [--commit <sha>]
cd comparison && bun test
```

- **Sides** (`src/prepare-side.ts`): the worktree (`~/.cache/church-comparison/baseline`, or
  `runs/<run>/branch`) is bootstrapped with its own `worktree:bootstrap`, seeded with its own
  `db:reseed:dev --anchor` (which only targets the worktree's `church_…_dev`), copied into
  the run's template and from there into the screens database (`src/databases.ts`). The web
  app is built once per commit (`vite build`, served by `vite preview`); the API runs from
  source against the screens database. Both run with `TZ=America/Sao_Paulo`.
- **Routes** (`src/routes.ts`): `FileRoutesByTo` of each side's `routeTree.gen.ts`. A logged
  `move:` compares the old path on the baseline with the new one on the branch.
- **Parameters** (`src/params.ts`): one seeded entity per persona, read from the baseline's
  screens database (the recipe derives ids, so both sides share them): the persona's own
  where it has one in its Active Church, else that Church's first, else Igreja Semente's.
- **Capture** (`src/capture.ts`): sign in and select the Active Church over the API, open the
  route (to `domcontentloaded`, never `load`, which Google's embed can hold up; also the
  journeys' `open`), wait for network idle, fonts and `aria-busy`, grow the viewport to the shell's
  scroll height, then screenshot until two in a row match (one that never does is still
  compared, flagged `unstable` in unit.json and listed under "Unstable captures" in the
  report and PR comment, never a failure). Compared with Playwright's PNG
  comparator (threshold 0.2, `maxDiffPixels: 0`). Volatile regions go in `MASKS`; a
  flickering screen gets a mask or a settle wait, never a looser threshold.
- **Decision** (`src/decision.ts`): a differing screen needs a `route:` key; a route only one
  side has needs `new:`/`removed:`; a branch route a unit did not capture needs `new:` or
  `removed:`; a failed capture always fails; units rendered on different São Paulo days make
  the run invalid. Personas with no seed user are listed as pending.
- **Persona Users** (`src/seed-personas.ts`): a side whose `development` recipe lacks the two
  Users added for #1561 (`modules-baseline`) gets them inserted into its template, same ids
  and data, so both sides render the same people.
- **Seeded objects** (`src/side-objects.ts`): only the machine that seeds a template uploads its
  objects (the Church logo) into its own `church-<host>-<side>` bucket; a machine that reuses the
  template copies each missing logo from another machine's bucket of the same side.

## Journeys lane (#1564)

Every inventory leaf with `coverage: harness` gets one journey: a typed script of steps,
run on both sides and compared screen by screen after every step.

```sh
bun comparison/src/run.ts --ref <commit> --lanes journeys --journey <leaf id>  # just these
bun comparison/src/run.ts --ref <commit> --lanes journeys                     # full: every journey
bun comparison/src/run.ts --ref <commit> --base origin/develop-modules        # both lanes, affected journeys
bun comparison/src/run.ts --ref <commit> --baseline <commit>                  # compare two commits (default baseline: modules-baseline)
bun comparison/src/coverage.ts [--strict]                                     # the coverage check alone
```

### How to add a journey

1. Pick a leaf in `inventory/<journey>.yaml` whose coverage is `harness`, e.g.
   `sign-out.church-lobby`.
2. Create the file its id names: `journeys/<journey>/<rest of the id>.ts`, so
   `journeys/sign-out/church-lobby.ts`; `browse-people.admin.ministry` is
   `journeys/browse-people/admin.ministry.ts`. The file's path is the registration: no list
   to edit, and the coverage check counts it at once. Shared helpers go in files named
   `_<name>.ts`, which are not journeys.
3. Default-export the script:

   ```ts
   import { act, defineJourney, navigate, wait } from '@/journey';

   export default defineJourney({
     persona: 'church-owner', // a key of inventory/personas.yaml; signed in, Church selected
     // viewport: 'phone',    // desktop unless the leaf is about the phone layout
     steps: [
       navigate('/app/ministries'),
       act('press Novo ministério', ({ page }) =>
         page.getByRole('button', { name: 'Novo ministério' }).click(),
       ),
       wait('the toast closes', ({ page }) =>
         page.getByText('Ministério criado').first().waitFor({ state: 'detached' }),
       ),
     ],
   });
   ```

   Steps: `navigate(path)`, `act(name, fn)`, `wait(name, fn)` and `signInAs(persona)`; each
   `fn` gets `{ page, side, open, signIn, api }` (Playwright's page; `api(path, { method,
   data })` calls the side's API as the persona, for setup the seed lacks). Name steps in
   plain words, unique in the journey: the report names a difference by journey and step.
   Find elements by role and visible pt-BR text, as a person would. End an act on what the next screen
   needs (`waitForURL`, a text): the screen is captured right after, once it settles.
   A toast closes on a timer, so wait for it to go before the capture (or it flickers).
4. Run it on `modules-baseline` against itself until it gives 0 differences (push the
   branch first; the other machines run the harness from a copy at HEAD):
   `bun comparison/src/run.ts --ref modules-baseline --lanes journeys --journey <id> --hosts pc`.
   Never loosen a threshold for a flicker: add a wait or a mask (`MASKS` in `src/capture.ts`).
5. `cd comparison && bun test` checks every journey file covers a `harness` leaf, loads and
   type-checks (`tsc --noEmit -p comparison`).

### How it works

- **Warm pool** (`src/pool.ts`): per machine and run, one browser (`launchServer`, which
  each journey connects to) and per side one API server per journey slot, slots added
  on demand (the queue's admission bounds them), started from the side's worktree on a
  free port of the side's API host (`startServer` in `src/prepare-side.ts`). A journey claims a free slot
  (`slot-<n>.claim`, freed when its process ends, also when killed); before it starts,
  the slot's server stops, its database (`comparison_<run>_<side>_journey_<n>`) is
  dropped and copied again from the side's template, and a new server boots on it. A
  server kept across the reset showed the template's state before the app's boot-time
  work (the elapsed-Cycle poller, #1588) for up to a minute, so the sides differed. The
  browser stays warm. The run's release stops the pool and drops its databases
  (`pool.ts --release <run>`).
- **Proof run**: when the branch is the baseline's commit (`--ref modules-baseline`), only
  the baseline side is prepared and its side.json plays both (`proofRun` in
  `src/distribute.ts`): each journey runs twice on it, on two servers and two fresh
  databases, and the captures are compared, which proves the journey repeats itself.
  Two commits run as before.
- **Runner** (`src/run-journey.ts`, through `run-unit.ts --lane journey`): each side plays
  on its pool slot. The browser still
  calls the side's usual API origin; Playwright sends those requests on to the journey's
  port, so origins, cookies and pages are the screens lane's. The persona signs in over
  the API. Steps run in lockstep, each on both sides, then both screens are captured
  (`captureSettled` in `src/capture.ts`) and compared with the screens lane's comparator.
  A step that throws stops the journey.
- **Report**: each differing or failing step is listed with its baseline, branch and diff
  images, in report.md and in the PR comment. `journey:<leaf id>` log keys explain a
  journey's steps (`*` matches any part, as in `journey:browse-people.*`). A step that
  fails on both sides is the script's fault (`journey-broken`) and is never explained. A
  selected journey with no result fails the run.
- **Affected selection** (`src/journey-selection.ts`): a PR run (`pr-run.ts` passes
  `--base origin/<PR base>`) takes only the journeys whose screens or server code the PR
  touched, through `validate:affected`'s own planner (`classifyChanges`, loaded from the
  branch's checkout): the PR's changes since the base select specs through JOURNEY_MAP; a
  journey runs when the PR changed one of its screen files (its inventory journey's
  `routes`) or a spec it maps to (its screen files' specs and its E2E leaves' specs). An
  unmapped production change runs every journey. Without `--base` every journey runs.
- **Queue**: journey units follow the screens units through the same queue
  (`src/queue.ts`), under the same load-only admission (`src/capacity.ts`) and
  `harness.lock`.
- **Coverage** (`src/coverage.ts`, run with the journeys lane): a named E2E test missing on
  the branch, a `not-compared` leaf without its reason, or a journey file for a leaf that
  is not `harness` fails the run. A `harness` leaf without a journey is a gap: counted and
  reported, and fails the run (`GAPS_FAIL_BY_DEFAULT` is on since every leaf has its
  journey; `--no-strict-coverage` turns it off for a run).

## PR runs (#1565)

```sh
bun comparison/src/watch-pr.ts --pr <n> [--interval 60]  # the coordinator's trigger
bun comparison/src/pr-run.ts --pr <n> [--commit <sha>]   # one run, report on the PR
```

- **Trigger** (`src/watch-pr.ts`): polls `gh pr view` and `gh pr checks`. When
  "Develop Gate (Fast + Affected)" passes on a head commit not yet run, it starts
  `pr-run.ts` for it. A new push cancels the running run at once; the new head starts once
  its own gate passes. It stops when the PR is merged or closed. Plain scripts, no agents.
- **Run** (`src/pr-run.ts`): resolves the PR's head commit, fetches `refs/pull/<n>/head`
  and the PR's base, runs `run.ts --ref <commit> --base origin/<base>` (the screens lane,
  then the journeys the PR affects) and writes the result into the PR's one comment, found again by the hidden marker
  `<!-- church-comparison-report -->` and updated in place: RUNNING when it starts, then
  PASS/FAIL/INVALID with the commit checked and the unexplained and explained differences,
  or CANCELLED/ERROR. Exits 0 only on a pass.
- **Cancel and restart** (`src/pr-runs.ts`): each PR's running run is recorded in
  `~/.local/state/church-comparison/pr-runs/<pr>.json` (commit, pid, outcome). A run for a
  newer commit sends the old one SIGTERM (SIGKILL after two minutes); `pr-run.ts` passes it
  on to `run.ts`, which stops its servers and drops its databases. A second start for the
  commit already running is refused.
- **Images** (`src/pr-images.ts`): the baseline, branch and diff images of each difference
  are pushed to the orphan branch `comparison-report-images` (worktree at
  `~/.cache/church-comparison/report-images`) under `pr-<n>/<commit>/<persona>-<viewport>/`,
  and the comment links their `raw.githubusercontent.com` URLs. Each PR keeps only its
  latest run's folder. The repo is public, so the images are too; they show dev-seed data only.

**Cleanup after the landing**, together with this prototype branch:

```sh
git push origin --delete comparison-report-images
git worktree remove --force ~/.cache/church-comparison/report-images
rm -rf ~/.local/state/church-comparison
```
