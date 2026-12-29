# Test Strategy and CI Gate Policy

## Status

accepted · amended 2026-10-30 by #606 (local validation tiers) · amended
2026-12-17 by #1706 (daily gate job limits) · amended 2026-12-22 (a ticket's
check is its pull request's Develop Gate)

## Context

The full Playwright suite is expensive to run routinely and, before #121, is
not reliably green. Contributors and agents had no single seam for deriving
which browser journeys a change actually affects, so coverage decisions were
inconsistent: some changes grew new E2E specs for isolated behavior, others
skipped a journey they should have run, and CI did not reflect the intended
branch flow (task branches merge into `develop` frequently; `develop` merges
into `master`, the production branch, only when release-ready).

[#210](https://github.com/tiagoluizpoli/church/issues/210) ("Spec: Pragmatic
test strategy and CI gate policy") is the map issue that chartered this
decision and split it into implementation seams
([#211](https://github.com/tiagoluizpoli/church/issues/211)–[#222](https://github.com/tiagoluizpoli/church/issues/222)).
This ADR records the trade-offs those seams converged on.

## Decision

### One test-selection seam

`tooling/validation/affected.ts` is the single policy seam for test
selection, both locally and in CI; every local validation tier (below) plans
through it. It:

- Maps a changed workspace to the lowest test layer that can prove it
  (`test:unit`, `test:integration`), using Turbo's dependency graph so a
  change to a shared package (`@lunalabs/time`, `@church/db`, …) also re-runs
  its dependents.
- Derives affected critical browser journeys from touched production web/server
  source via a typed, version-controlled map
  (`tooling/validation/journey-map.ts`'s `JOURNEY_MAP`), instead of requiring a
  contributor to remember which E2E spec covers what.
- Falls back to `CRITICAL_SMOKE_SPEC_PATHS` (identity redemption, active-Church
  isolation, planning builder, Availability, roster publishing) whenever a
  production change has no `JOURNEY_MAP` entry, and reports the path as a
  missing mapping — so absent metadata degrades to "run the critical smoke
  set," never to silently running nothing.
- Escalates to the full E2E suite only when shared E2E infrastructure itself
  changes (`playwright.config.ts`, global setup/teardown, the shared personas
  and reset they load) — and only outside the daily gate (see below); the
  daily gate never escalates to the full suite, so a Playwright-infrastructure
  change on a task branch still gets its normal mapped/critical-journey run.

### Local validation tiers

| Script | Runs | Needs Docker | Used by |
|---|---|---|---|
| `validate:no-docker` | lint and its guards, typecheck, seed-impact check, unit tests picked by import graph (whole suite when the graph can't trace a change or reaches no test) | no | the pre-push hook, except on ticket branches |
| `validate:affected` | the above, plus integration tests and the selected browser journeys, on whole affected workspaces; unit tests picked by import graph with the same fallbacks (whole suite under `--daily-gate`, which CI passes) | yes | the Develop Gate in CI, which is the per-ticket check |
| `validate` | everything | yes | final handoff and the release gate |

- The pre-push hook runs `validate:no-docker`. Integration and browser-journey
  failures are reported by the Develop Gate on the pull request.
- The per-ticket check is the Develop Gate on the ticket's pull request into
  its `spec/**` branch or `develop-modules`, not a local run. A ticket is never
  merged there before its Develop Gate is green on the final head.
- So a push whose every ref is a ticket branch skips `validate:no-docker` and
  runs only lint and typecheck (owner, 2026-12-22: "skip it for tickets, keep
  it for the shared branches"). `spec/**`, `develop-modules`, `develop`,
  `master` and every other branch keep the full check. A name alone never
  skips it: the branch also needs its `ticketBase` git setting, and any doubt
  or error runs the full check.
- Unit tests are picked by import graph in `validate:no-docker` and `validate:affected`, by one shared rule: each
  affected workspace, and each dependent of a changed shared package, runs
  `vitest related` with the changed files that selected it, so a changed unit
  test file runs itself. A workspace runs its whole unit suite instead when
  its changes include something the graph can't trace: Vitest config, test
  setup files, env files, the workspace or root `package.json`, the lockfile,
  tsconfig, test fixtures, a deleted file, or anything outside `src/`,
  `tests/` or `seeds/`, and also when `vitest related` finds no test that
  imports its changes. Missing information widens the selection, never
  narrows it to nothing.
- CI (`validate:affected --daily-gate`) and `validate` keep whole-workspace
  selection for every layer. In `validate:affected` integration tests and
  browser journeys also keep whole affected-workspace selection; the run
  summary lists, per workspace, whether unit tests were narrowed or ran whole
  and why. CI is the only thing that blocks a merge.
- Quality argument: narrowing is safe in a local run because it is not the
  last line of defence. The Develop Gate on the pull request keeps
  whole-workspace selection, and a wrapper's final `validate`
  (whole-workspace, every layer) is the whole-suite backstop before the
  combined pull request; anything the import graph misses is caught there.

### Playwright is critical-journey-only

A critical journey proves a user-visible outcome across at least two of
browser, API, database, authentication, or real-time delivery. Deterministic
domain/utility rules, isolated component interaction, layout, and
accessibility state stay below Playwright unless they are necessary within a
retained journey (the one exception being axe-core WCAG scans, which need real
browser paint). #213–#219 classified every existing spec against this
criterion; specs that didn't qualify were deleted and their coverage moved to
unit/component tests, not merely disabled.

### Naming boundary

Playwright discovers only `*.spec.ts` files under `apps/web/tests/`. Vitest
owns `*.test.ts(x)`, including component tests. Helper files use neither
suffix. This boundary is mechanically regression-tested (#211) by asserting
Playwright's own discovery list contains only spec files, so a misnamed
Vitest file can never silently execute as (or be skipped as) an E2E test.

### Two CI gates, not one

- **Daily gate** — every task-branch → `develop` pull request, and every ticket
  → `spec/**` one. Requires the fast gate (typecheck, lint, `test:unit`,
  `test:integration`) plus
  `validate:affected --daily-gate`. Still aims at 10 minutes
  elapsed, measured in the job summary, but its two jobs stop at 20
  (`timeout-minutes: 20`, amended 2026-12-17). The non-browser job has had
  that limit since November 2026, after 10 minutes cancelled #938, without
  this ADR saying so. The browser job now has it too: a change that touches
  every area selects all 44 browser test files, and #1709 was cancelled at
  10 minutes. Never runs the full E2E suite.
- **Release gate** — `develop` → `master` pull requests. Runs complete
  validation (`bun run validate`), including the full E2E suite, as the
  `Release Gate (Complete Validation)` and `Release Gate / Integration` CI
  jobs. Pushes to `master` run no CI: only release pull requests land there,
  already validated, and releases deploy from a published GitHub release.

`master` rejects direct pushes, force pushes, and deletions (branch
protection requires a pull request; `enforce_admins` is on). Since
2026-12-01 `master` also requires `Release Gate (Complete Validation)` and
`Release Gate / Integration`, bound to GitHub Actions, so a red release gate
blocks the merge. The owner enabled this after
[#1359](https://github.com/tiagoluizpoli/church/pull/1359) showed the gate
was not blocking; [#222](https://github.com/tiagoluizpoli/church/issues/222)
built the mechanism.

`develop` already rejects direct pushes and requires its daily gate. A
routine bypass is forbidden on either branch; an emergency bypass is explicit
and followed by a repair pull request.

### Failure handling

A failing E2E spec gets exactly one automatic retry with its trace retained.
A second failure blocks the merge and starts triage standalone-first: is it a
product defect, a test defect, fixture isolation, or order dependence? Fixing
the cause (fixture isolation, deterministic ordering) is preferred over
raising the retry count or disabling the spec.

### Ownership

Every behavior change is owned by its feature contributor, who maintains the
lowest valid test layer and any affected critical journey. There is no
separate QA role or gatekeeping reviewer for test coverage; the daily gate and
the journey map are what make that ownership tractable without a human
remembering every mapping by hand.

## Consequences

- Contributors and agents pick one of three commands by what it needs:
  `validate:no-docker` (no Docker; pre-push), `validate:affected` (in CI, per
  ticket and per pull request) or `validate` (handoff and release). Each answers "what do I
  need to run for this change" instead of guessing.
- A push no longer waits on integration tests or browser journeys; those
  failures surface in the Develop Gate instead, on a ticket's pull request too.
- A `JOURNEY_MAP` entry is a claim that must stay in sync with real route/spec
  coupling; under-mapping is safe (it only widens the fallback to the critical
  smoke set) so entries are added only once verified against a real spec, but
  over-mapping (an entry outliving the spec it points to) is a live drift risk
  the map's maintainers should watch for.
- Full-suite E2E runs stay rare (full-infrastructure changes and the deferred
  release gate) rather than routine, which keeps the ~5-minute daily budget
  intact but means a `develop` → `master` promotion is the first point some
  regressions are ever caught — acceptable only because #121 gates when that
  promotion gate turns on.
- The release gate's activation is a dependency on #121, not a substitute for
  it: this policy does not itself make the full suite green, it only decides
  when to start requiring that it be.
- New Playwright specs require both the critical-journey criterion and a
  `JOURNEY_MAP` entry pointing at them, keeping the E2E budget an intentional
  decision rather than an accreting one.
