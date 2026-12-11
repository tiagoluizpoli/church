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
cd comparison && bun test                 # the reader's unit test
```

The E2E check lists tests with `playwright test --list` in `apps/web`, so it needs the
workspace's dependencies installed but no database or running app.

## Spreading a run (#1562)

`src/distribute.ts` `distributeRun` replaces `run.ts`'s local unit loop. It prepares this
PC first (so each side's template database is seeded once), then `src/queue.ts` hands
units to the machines in `src/hosts.ts` over ssh (plain scripts in a login shell; the
laptop in `zsh -lic`) and copies each unit's results back to
`~/.cache/church-comparison/runs/<run>/units/<id>`, the same path on every machine.

- Before each unit the queue probes the machine (`src/capacity.ts`): 1-minute load per
  core and `(MemTotal - MemAvailable) / MemTotal`. The PC takes a unit below 70% CPU
  and 80% memory, the laptop and homelab below 80%. Each machine has `slots` (most
  units at once); the homelab has one, and takes none while a `validate` gate or a
  `modules` deploy runs there (`pgrep -f`). At most 4 journeys (`journeyLimit`) run
  against the shared Postgres at once, across all machines.
- A machine that can't be reached or prepared is dropped for the run, and its unit
  goes back to the queue, so a run completes on the PC alone.
- Each machine keeps one baseline worktree at `~/.cache/church-comparison/baseline`,
  built once at `modules-baseline` (`src/baseline.ts`: `baselineReadyScript` /
  `markBuiltScript`); only the branch side is built per run.
- **Harness units take priority over worker gates.** While a run uses a machine it holds
  `~/.local/state/church-comparison/harness.lock` there (`run=<id> since=<time>`), written
  when the machine is prepared and removed when the run ends, fails or is interrupted
  (`lockScript` / `releaseScript` in `src/distribute.ts`, which also stop the sides it
  served). Before starting a worker gate (`validate`, `validate:affected`, e2e) on a
  machine, check `test -e ~/.local/state/church-comparison/harness.lock` there and wait
  while it exists. The gates themselves don't check it: that hook would change repo
  tooling on `develop-modules`, which this prototype branch never touches. A lock whose
  run has no `run.ts` left on the PC is stale and can be removed.
- `src/databases.ts` owns every harness database: `comparison_<run>_<side>_<template|screens|journey_N>`
  on the shared Postgres. A side seeds into its template; the screens lane serves a
  copy (`CREATE DATABASE … TEMPLATE` refuses a template with open sessions) and each
  journey gets its own copy. The run's databases are dropped when it ends, fails or is
  interrupted.

```sh
bun comparison/src/databases.ts --prove  # one template copy on the shared Postgres, then cleanup
bun comparison/src/databases.ts --sweep  # drop every comparison_ database (after a killed run)
```

## Screens lane (#1561)

Every route of the branch's route tree, for every persona of `inventory/personas.yaml`, on
desktop (1440×900) and phone (412×915), in pt-BR, America/Sao_Paulo and reduced motion,
compared pixel by pixel between `modules-baseline` and a commit.

```sh
bun comparison/src/run.ts --ref <commit> [--hosts pc,laptop,homelab]   # spread over the machines, report; exit 0 = pass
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
  route, wait for network idle, fonts and `aria-busy`, grow the viewport to the shell's
  scroll height, then screenshot until two in a row match. Compared with Playwright's PNG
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

## PR runs (#1565)

```sh
bun comparison/src/watch-pr.ts --pr <n> [--interval 60]  # the coordinator's trigger
bun comparison/src/pr-run.ts --pr <n> [--commit <sha>]   # one run, report on the PR
```

- **Trigger** (`src/watch-pr.ts`): polls `gh pr view` and `gh pr checks`. When
  "Develop Gate (Fast + Affected)" passes on a head commit not yet run, it starts
  `pr-run.ts` for it. A new push cancels the running run at once; the new head starts once
  its own gate passes. It stops when the PR is merged or closed. Plain scripts, no agents.
- **Run** (`src/pr-run.ts`): resolves the PR's head commit, fetches `refs/pull/<n>/head`,
  runs `run.ts --ref <commit>` (which runs the screens lane, and the journeys lane once it
  exists) and writes the result into the PR's one comment, found again by the hidden marker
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
