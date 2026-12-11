# Comparison harness (prototype, never merged)

Lives on `prototype/modules-comparison` only (#1535).

## Path inventory (#1563)

`inventory/<journey>.yaml` holds one tree per journey; `inventory/personas.yaml`
names the eight personas and their dev-seed users; `inventory/REVIEW.md` is generated
for the owner's review.

Each journey file has `journey` (= file name), `title`, `area`, `summary`, `routes`,
optional `notes`, and `tree`: a list of branches. A branch has `when` (plain words),
optional `personas` (keys from `personas.yaml`) and exactly one of `branches` (more
branches) or `leaf`. A leaf has `id` (`<journey>.<kebab>[.<kebab>…]`, unique; the
behaviour log refers to it as `journey:<id>`), `outcome` and `coverage`: either
`harness` or `{spec, test}`, where `spec` is relative to `apps/web` and `test` is the
full Playwright title (describe titles joined by ` › `).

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
- `src/databases.ts` owns every harness database: `comparison_<run>_<side>_<template|screens|journey_N>`
  on the shared Postgres. A side seeds into its template; the screens lane serves a
  copy (`CREATE DATABASE … TEMPLATE` refuses a template with open sessions) and each
  journey gets its own copy. The run's databases are dropped when it ends, fails or is
  interrupted.

```sh
bun comparison/src/databases.ts --prove  # one template copy on the shared Postgres, then cleanup
bun comparison/src/databases.ts --sweep  # drop every comparison_ database (after a killed run)
```
