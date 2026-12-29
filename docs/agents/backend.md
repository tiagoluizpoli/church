# Church Backend

Load for backend, API, database, security, tenancy, or infrastructure work.

- Keep application-specific domain logic, routers, and services in
  `apps/server` (`@church/server`). Shared packages contain generic concerns
  only.
- File code by Module, then by layer
  ([ADR-0024](../adr/0024-code-is-filed-by-module-first.md)):
  `src/modules/<module>/{api,application,domain,infrastructure}/`, plumbing every
  Module uses in `src/shared/` with the same layers, wiring in `src/main/` and
  `src/scripts/`. Layer paths below, such as `domain/contracts/`, are inside a
  Module's folder or `shared/`. A paid Module may import Core, never the other
  way round; `bun run validate:boundaries` enforces it by path
  ([folder rules](tooling.md#boundary-guard)). Add no index file that
  re-exports several Modules.
- Preserve the Clean Architecture boundary between domain, persistence, and
  infrastructure. Use Fastify/OpenAPI/orval at API boundaries, Zod for runtime
  validation, and Drizzle for database access.
- When a strict and a loose validation rule both work, use the strict one and
  make fixtures realistic (real RFC UUIDs). Review flags any weakening "because
  the strict rule would break existing fixtures".
- Outbox delivery facts are frozen at enqueue and rendered later. When you add
  or rename a field in a delivery-facts or email payload shape, rows enqueued
  before the deploy still carry the old shape: treat a missing required fact as
  skip-and-log (never invent a value), and cover an old-shape row in the outbox
  integration suite.
  A kind whose facts can stop being true sets `rereadsFacts`: every attempt
  then reads them again, and `gone` skips the row (#1913).
- The hourly job `outbox.prune-sent` deletes a sent row after 30 days, unless
  an inbox Notification or an invitation's delivery still needs it. It empties a
  failed row 30 days after its last try (#2076), 500 rows a run: the address, the
  prepared email, the message data and who it names go, and `last_error` keeps
  only the kind of failure and its code. The status, the outcomes and the payload
  keys listed in `emptied-message.ts` stay. A query that reads another payload key
  of a failed row adds it to that list, and a new failure sentence of ours joins
  `OWN_REASONS` there; anything else goes. `payload.emptiedAt` marks the row, and
  `claimPending` never takes a marked one.
- Enforce Church tenancy with `church_id`. Keep credential-sensitive work on
  the server.
- Functions, methods, constructors and function types take at most one
  parameter: a named object type. Transaction handles, signals and options go
  inside it. Inline object types are not allowed, as required by the
  [constitution](../../.specify/memory/constitution.md) VII.
  `bun run validate:named-parameters` enforces it.
- Server config is passed in by the composition root as the `config` field of
  the constructor's named object. A root-built class never imports `appConfig`
  from `@church/app-config`.
- A class reads the config values it uses once, in the constructor, into named
  `private readonly` fields. Methods use those fields, and the class does not
  keep the whole `config`.
- Domain functions never read config. Their DI-built caller destructures the
  values and passes them as named params (for example `policy`).
- Only the composition root (`main/di/`), container-less scripts
  and seeds import `@church/app-config` (or any subpath) directly.
- Rules the server and web must answer identically (Church Slug, Social Link
  detection) live in `@church/domain-rules`; any layer, the domain included,
  may import it (constitution, Shared domain rules package).
- Select backend and test specialist skills when their descriptions fit the
  identified work.

## Contracts and composition

Owner rule. `bun run lint` and `validate:affected` fail on an `interface` or
`type` declared in a server implementation file
([the server types guard](tooling.md#server-types)).

- An implementation file holds only implementation. Each type has one home:
  - An application class: its public inputs and outputs, private helper inputs,
    result shapes and `...Dependencies` bag go in
    `domain/contracts/application/<name>.ts`.
  - A repository: `domain/contracts/infrastructure/<name>.repository.ts`.
    Drizzle row and query types cannot enter the domain, so they sit in the
    repository's sibling `.types.ts`.
  - Any other adapter: what callers see goes in
    `domain/contracts/infrastructure/<name>.ts`. A type that names a
    third-party client stays beside the adapter in its `.types.ts`.
  - HTTP shapes (`api/`) and composition-root shapes (`main/`): a sibling
    `.types.ts`, unless a domain contract already covers them. `api/dtos/`
    holds the schemas and their types.
- Each application class implements its `I<Name>`. Repository and other
  infrastructure contracts keep their names without the `I`
  (`ChurchRepository`, `EmailSender`). Controllers implement
  `FastifyController` (`api/contracts/fastify-controller.ts`).
- A controller guards its routes with `registerActiveChurchPreValidation`,
  never a bare `preValidation` hook: it also declares the hook's 409. A
  refusal sent before a handler runs is declared through `declareRefusals`
  and a shared set in `api/dtos/error-response.dto.ts`, where the hook or
  check applies, never code by code on each route.
- Build each class once in the composition root (`main/di/`) and inject it,
  typed by its contract. A class never constructs another injectable class.
  Reads that several modules share become a small injected reader with its own
  contract.
- A contract imports another contract by its full alias, such as
  `@/shared/domain/contracts/infrastructure/transaction-context`. Biome's
  domain-layer rule allows only import paths that contain `domain`.
- Pure domain rules sit in their Module's `domain/services/`, grouped by
  domain concept (`planning/`, `invitations/`), and each rule's types sit in a
  sibling `<rule>.types.ts`, never in an application contract. A rule gets its
  own folder inside a concept only at three or more files.
- A rule takes the entities themselves. Behaviour that belongs to one entity is
  a method on it, such as `Shift.overlaps`; a type that only copies an
  entity's fields is the smell that points there.

## Permissions

Who may do what is declared, then asked through `AuthorityService`
([ADR-0009](../adr/0009-authorization-rules-only-gatekeeper-over-module-facts.md),
[ADR-0023](../adr/0023-access-roles-are-module-owned-bundles.md)). Never check a
role by hand. Each Module declares its own in
`src/modules/<module>/domain/permissions/`. Example: Scheduling's
`scheduling:usual-setup.change`, which lets a leader save their Ministry's Usual
setup.

1. **The record**, in `scheduling-access.ts`: what the question is asked about. No
   record, no permission.

   ```ts
   'scheduling:usual-setup.change': MinistryScoped;
   ```

2. **The permission**, in `scheduling-permissions.ts`. `kind` is `read` or
   `change` (a `POST` that only previews is a read). `source: 'grant'` is a
   management permission: the Owner and an Admin hold it with no line of their
   own (`withheldFrom: ['admin']` leaves it to the Owner, as for bills).
   `source: 'fact'` is a serving or own permission: only the automatic roles,
   Volunteer and Member, can hold it.

   ```ts
   'scheduling:usual-setup.change': { kind: 'change', source: 'grant' },
   ```

3. **The other roles that hold it**, in the same file under `holds`, with the
   condition on the record. Conditions use equality, `in` and empty, never "not
   equal". A paid Module adds to Core's roles here; Core never names a paid
   Module's permission.

   ```ts
   'ministry-leader': { 'scheduling:usual-setup.change': inMinistry },
   ```

4. **The operation**, one line per `operationId` in `scheduling-operations.ts`: a
   permission, or the reason it needs none. It enforces nothing: the controller
   or the application class still asks.

   ```ts
   saveUsualSetupBlock: { permission: 'scheduling:usual-setup.change' },
   ```

5. **Who holds it**, one row in `tests/main/di/permission-catalog.test.ts`, and
   rows in the authorization matrix. The matrix folder fails an operation without
   a line, a permission no operation uses, and a line the request didn't ask.

A new Module also joins `main/di/permission-catalog.ts` and its `.types.ts`, and
its operations join the two lists in `tests/http/authorization-matrix/`
(`declared-operations.test.ts`, `asked-permissions.ts`).

**A Module that is off.** Each Church's paid Modules are on or off in
`church_module`, one row per Church and Module, keyed by the prefix its
permissions carry (`scheduling`). A Module with no row is off; Core (`core`)
and Billing (`billing`) are always on and have no row. `createChurch` in
`packages/db/src/tenancy.ts` writes Scheduling on in its own transaction, so
provisioning, init-system, the seeds and the fixtures all get it: never write a
Church another way. A test that builds a caller by hand says which Modules are
on (`churchMembership.modulesOn`).

- The state is a fact of the caller, read in the Church Membership query
  (`DrizzleAuthorityActorResolver`): one request reads it once, with no query
  of its own. A check inside a transaction reads the caller again, so it sees
  the current state.
- `AuthorityService` is the only gate. It builds access without the
  permissions of a Module that is off (the catalog's generic `keep`
  condition; `@lunalabs/permissions` names no Module), for decisions, list
  filters and the rules in the capabilities answer, and refuses `MODULE_OFF`
  after the Church Membership checks and before the permission and the record.
  Roles and grants are never touched.
- A locked Module (spec #1552, `locked_since`) is on and read-only. The same
  gate, after `MODULE_OFF`, refuses each of its `change` permissions as
  `MODULE_LOCKED` (the declaration's `kind`) and leaves them out of access;
  its `read` permissions stay. Every `is_on` reader treats it as on: never
  read `locked_since` to hide anything. The caller's lock facts
  (`modulesLocked`, `modulesLockWaiting`) are read in the same membership
  statement; the capabilities answer sends them as `moduleLocks`.
- Three Scheduling places read `locked_since` to refuse or drop, never to
  hide: `guardOpen` refuses `openCycle` with `MODULE_LOCKED` (read inside
  Open's transaction; Open's advisory lock does not exclude the Lock's Church
  row lock, so an Open already past the guard finishes); an archive with a
  Configuração padrão use answers 409 `SCHEDULING_READ_ONLY` with every
  blocker and removes nothing; and `KINDS_DROPPED_WHILE_LOCKED` names the
  Notification kinds that need the Module on and unlocked when sent. Every
  other kind needs it on, locked or not.
- Every guard in `api/auth/permission-access.ts` answers 403 `MODULE_OFF`
  through `refusalOf`, also where it would answer 404, and `MODULE_LOCKED`
  the same way. An application class that turns a refusal into an error of its
  own passes them on as `ModuleOffError` and `ModuleLockedError`.
- The capabilities answer lists the Modules that are on (`modulesOn`), so the
  browser can tell "off" from "not yours".
- `DbChurchModuleManager` is the only writer of a Module's state after
  `createChurch`, through the repository's cleared saves; the retention job
  writes only its marks, through `writeRetention`, with no clearance. Every change
  takes the Church lock first (`ChurchAccessRepository.lockChurch`) and decides
  from what it reads after it: the state, the caller's permission and the time.
  Each writes its one `identity_audit` row in the same transaction, except a
  turn-off the job applies after the User who asked for it is gone: it writes
  none. A cancel never writes `is_on`, and asking for `on` never cancels a
  turn-off that waits.
- A turn-off waits while a time block of the Church is running, at most
  [the platform's longest wait](../operations/module-turn-off.md); the timed job
  `modules.apply-turn-offs` applies it. Its latest time is set once, by whoever
  first finds it due (the request, Billing's command, or the job's first due
  run, with a conditional write under the Church lock), and never moved.
- An off Module's data is kept for the retention period, then deleted
  ([runbook](../operations/module-data-retention.md), spec #1555). One rule,
  `decideRetention`, gives the dates and what is due; `modules.retain-off-data`
  asks it before and again under the Church lock, writes only the retention
  marks (`writeRetention`, the one write of `church_module` that needs no
  clearance), and has Billing queue the warnings through
  `IModuleSwitchBilling.queueRetentionWarning`. A warning counts when the
  Owner's bell is stored: the kind's `onInboxStored` answer runs in the bell's
  transaction and must be safe to run twice. A Module takes part through a
  `ModuleRetentionShare` and a `retention` mark on each table it declares;
  test 1 fails on a switchable Module's table without one.
- The deletion (ADR-0030) runs only from that job, once the rule, read again
  under the Church lock, the calendar lock and the share's own locks, answers
  "delete". It calls the Module's `IModuleRetentionDeletionShare`
  (`main/di/retention-deletion-shares.ts`, which names the same Modules as
  `RETENTION_SHARES`), then `saveDataDeleted` writes `data_deleted_at` and one
  `module_data_deleted` audit row, all in one transaction. A Module's deletion
  share is written so: `lock` takes the Module's own row locks in the order
  every other path takes them; `delete` runs the Module's own statements, each
  with the Church in its own WHERE (also where a join already gives it), and
  returns how many rows each step removed, added or reset; it never calls a
  save path, and it touches no Core row. Outside its own tables it removes
  only its Module's own kinds of Notifications and outbox rows (the outbox
  rows through the outbox repository).
- Billing drives a Lock and an automatic turn-off through Core's commands
  (`ModuleLockCommands`: `requestLock`, `unlock`, `turnOffAutomatically`),
  in Billing's own transaction, which may already hold the Church lock. They
  write through the repository with a clearance and no actor, so no audit row.
  The job applies a waiting Lock as it applies a turn-off, never over one, and
  tells Billing once per change (`onTurnOffApplied` with its kind,
  `onLockApplied`). An automatic turn-off clears the Lock when it applies.
- The switch asks Billing through `IModuleSwitchBilling`, which Billing
  implements (`BillingModuleSwitch`) and the composition root injects; Core
  imports nothing from Billing. Every question is asked under the Church lock,
  in the change's transaction: `mayTurnOn` (yes, or no with a reason that is
  the API's refusal code; one "no" refuses the whole request),
  `findEarliestTurnOff` (the earliest a turn-off asked for at `at` may apply;
  later than now, it waits, at most the longest wait after it, and the job
  asks again with the request's time) and `onTurnedOn` (after the Module is
  written on; a failure undoes the turn-on). Billing's first answers are yes,
  now and nothing.
- **Issue first ([ADR-0029](../adr/0029-a-bill-is-issued-before-any-change-to-a-churchs-modules.md)).**
  Before any write to a Church's Modules (a turn-on, a turn-off asked for,
  cancelled or applied), the manager asks `beforeModulesChange` once per
  request, under the lock and before `mayTurnOn`. Billing issues the missing
  Bill of the month that has started and answers ready, or not ready with
  `BILL_PRICE_MISSING`; then nothing is written and the route answers 409 (the
  job leaves the turn-off waiting). Only on ready does
  `DbChurchModuleManager.clearBeforeChange` mint a `ModulesChangeClearance`,
  and every save of `ChurchModuleRepository` needs it, for the same Church and
  transaction, but for the retention marks, which change no Module. `bun run validate:module-writes` refuses a write of
  `church_module` anywhere else, a change of the Church's time zone, and a
  clearance minted anywhere else. A new path that changes Modules goes through
  the manager. The job `billing.issue-bills` runs the same issuing step for
  every Church, whatever its Modules' state, like every billing job.
- The question "does this Church get a Bill for month X?" lives in Billing
  (`getsBill`, spec #1554); issuing, the next-Bill calculation, the notices and
  the Billing Profile alert ask it, and nothing else decides a free month.
- `RunningTimeBlockReader` (`IRunningTimeBlockReader`) answers whether any block
  of a Church runs at an instant, for whoever asks. A Module that Ministries
  serve names itself on `IServedModule.module` and answers their Prep and
  Wrap-up minutes in `listWorkingMinutes`; Core asks only the Modules that are on.
- Every answer a Module gives Core names its Module in `module`: the calendar,
  Ministry Membership, Home and Ministry review extension points. Core hides by
  it, with `isModuleOn({ module, modulesOn })`, and never names Scheduling, with
  one exception: the Church picker's area (`SCHEDULING_AREA`) has the Module's
  name.
  Home and the review are only display, so a Module that is off isn't asked.
  The calendar and membership changes keep applying whatever the state, and only
  what they would show is left out
  ([ADR-0022](../adr/0022-modules-depend-one-way.md)). A request passes the
  state it already has (`requestModulesOn`); a membership change reads the state
  again in its own transaction, as a transfer does the former Church's.
- The archive blockers extension point is the one place an off Module's data
  is changed, an owner-decided exception to "an off Module's data is kept"
  until retention deletes it, which #1555 decided (#1355; spec #1550 section
  14). A Role or Sector used only in a Configuração
  padrão would otherwise stay unarchivable until the Module is turned on, and
  paid for. So Core tells each answer whether its Module is on (`moduleOn`);
  while Scheduling is off it answers its UsualSetup headcounts as `removable`,
  and an archive with `confirmRemoval` drops those lines through
  `removeRoleUses`/`removeSectorUses` in the archive's transaction. Blockers,
  such as a future Shift, still refuse whatever the state.
- A Module's Notifications are dropped while it is off: each of its kinds
  answers the outbox's `isStillWanted`, asked at every delivery attempt, for the
  Church the message belongs to. "No" settles the message as skipped for good.
  `SchedulingNotificationKinds` gives every Scheduling kind the answer in one
  place. A Core Notification is still sent, without the Module's facts.

**Reading access in SQL.** Use the conditions in
`modules/core/infrastructure/repositories/access-conditions.ts`
(`isChurchAdmin`, `isChurchOwner`, `leadsMinistry`), never the grant table. They
avoid a trap that made everyone an admin with no error, and it has two ways in:

- In a select from one table, drizzle drops the table names of columns written in
  a raw fragment of the select list, so `access_grant.user_id = member.user_id`
  becomes `user_id = user_id`, which is always true. A condition is therefore a
  complete `exists` subquery made with the query builder.
- A subquery over the same table as the caller's compares the column with itself
  even when it is complete. Every inner table therefore has a name of its own
  (`alias(member, 'access_granted_member')`).

Test a new condition in a select from one table where **somebody else** holds the
access and the caller must get "no".

**Filtering a list.** A list shows only the rows the caller may see through
`permissionFilter({ access, permission, table, columns })` in
`modules/core/infrastructure/repositories/permission-filter.ts`, in its `where`,
join or count. `columns` names the table's columns for the catalog's `churchId`
and `ministryId`. It is the only code that turns conditions into SQL, and the only
importer of `@ucast/*`. Nothing held gives `false`, an empty list.

- Never negate it. Where the Ministry column is empty, a leader's filter is NULL:
  a `where` hides the row, as it should, but `not(...)` hides it too.
- An answer in the select list leaves the repository as a real true or false
  (`coalesce(..., false)`), never NULL.
- Rows with no Ministry column (people in no Ministry, admin invitations) are not
  filtered in SQL: ask the gatekeeper once with `ministryId: null`, then add those
  rows or leave them out.

**An answer about one record comes with the record; everything else asks the
rules.** What may be done to one row (`canResend`, `canEditRoles`,
`canChangeMinistryAccess`, …) is worked out on the server and sent beside it. The
browser asks the rules in the capabilities answer for the rest
([frontend](frontend.md)).

**Lock first, then ask.** Never put a condition in a select that locks rows
(`.for(...)`): it can answer from before the wait. Lock, then ask in a new
statement.

**Writing grants.** Only the functions in `packages/db/src/access-grants.ts` write
the grant table, and they ask nobody's permission: the caller asks first. A
Ministry Leader grant also needs the person's Ministry Membership locked, or
written in the same transaction. The callers allowed today, and the guard that
keeps all this, are in [tooling](tooling.md#access-reads-guard).

## List queries

Owner rules: the backend owns ordering and filtering.

- Every list query ends in a total `ORDER BY`: its last key is the `id`
  tiebreaker (`.orderBy(asc(role.name), asc(role.id))`), so equal sort values
  still come back in one fixed order. An ordered `.limit(1)` read ends in the
  id too. Never sort on the client or in application code. The only exception
  is one documented where the sort happens.
- List filters, search and counts are query parameters applied in SQL. Loading
  rows and then filtering them in memory is a smell.
- `bun run lint` and `validate:affected` flag a Drizzle select in
  `infrastructure/` that can return several rows and has no `.orderBy()`, or
  whose `.orderBy()` does not end in an `id` column
  ([the list-order guard](tooling.md#list-order)). A read whose order does not
  matter says why on a one-line `// list-order: <reason>` comment. Examples: a
  lookup by a primary or unique key, a row lock, an aggregate, or rows read
  into a `Set`, a `Map` or a write. A total order that cannot take the id
  (grouped by its keys, `DISTINCT` over its keys, a table with no `id`) names
  its unique key the same way.

## Operator commands

Every changing operator command (`src/scripts/operator.ts`) takes a required
`--reason` and writes one Operator Action, through Core's
`OperatorActionRepository`, in the transaction of its change (spec
[#1554](https://github.com/tiagoluizpoli/church/issues/1554)): a record that
can't be written undoes the change, and a change that fails or does nothing
writes none. The record is append-only, its repository's insert is the only
write (a guard test scans for any other), and it is never shown to a Church.

## Timed work

Timed work (`@lunalabs/timed-work`, spec
[#1548](https://github.com/tiagoluizpoli/church/issues/1548)) runs the app's
repeating jobs on its own loop, apart from the outbox's. A job is a
`TimedJob`: a name (`<area>.<verb-object>`), an interval from platform
configuration, and a `run`. Its `timed_job` row remembers when it last
succeeded, so a restart runs nothing early. A job is one file, plus one entry
in the job list of `main/di/composition-root.ts`. Its rules (the `TimedJob`
doc comment has them in general words):

- **Safe to run twice.** A run past its limit may still be working when the
  next one starts.
- **Small batches.** Ten minutes is the limit for every job. A job that can
  grow with the number of Churches works in small batches and leaves the rest
  for its next run. Three exceptions read batch after batch in one run. Applying
  Modules' turn-offs: one that still waits for a running block stays in the
  list, and must not hide those behind it. Completing due Ownership
  Transfers. A transfer whose time has come may not wait for
  a later run, and each has its own transaction, because "a failing one never
  blocks another Church's" (spec
  [#1544](https://github.com/tiagoluizpoli/church/issues/1544)). And counting
  off Modules' data towards deletion (`modules.retain-off-data`, spec #1555): a
  warning due today must not wait for a later run, and an off Module that
  waits stays in the list. And clearing a year-old name from the logs
  (`logs.clear-expired-names`): it runs once a day, so a backlog left for the
  next run would keep names for days past their year (spec
  [#1545](https://github.com/tiagoluizpoli/church/issues/1545), section 11).
  Without a reason like that, leave the rest for the next run.
- **Check again.** It reads the current state when it runs, and does nothing
  if it isn't needed.
- **Module state.** Timed work never checks it; the job does. A paid Module's
  job picks only Churches where its Module is on. Under the Billing Lock, a
  job that only informs still runs, and one that starts new work doesn't.
  Legal, retention and billing jobs never filter: every billing job runs
  whatever the Module's state, on or off.

A job that keeps failing tells the owner. At its 5th failure in a row
(`timedWork.reportAfterFailures`) the runner sends one `TimedJobFailedError`
report tagged `timed_job` and `timed_job_error`, and from then on writes
`[TimedWork] job <name> failed <n> times in a row: <error name>` at error level
for each failure. A lost run counts too. The row, the line and the report get
the same name from one function, never the message; the report never carries
the job's error. The Grafana rule is in
[alerting](../operations/alerting.md).

## Migrations come from drizzle

Change the schema in `packages/db/src/schema`, then run `bun run db:generate`
(`-- --custom --name=<slug>` for a data migration, which drizzle cannot write).
Never write or edit a generated migration's SQL by hand. The one sanctioned
addition is the `-- rollback-compatible:` or `-- rollback-incompatible:` line
below, added when the file is created.

Tables live in one folder per Module under `packages/db/src/schema/`: `core/`,
`scheduling/`, and one per Supporting Module that owns tables
(`notifications/`, `email/`, `permissions/`,
`timed-work/`). Each file holds one Module's tables, because the
boundary guard reads a table's Module from its folder. `schema/index.ts`
re-exports every file, so `@church/db` imports never name the folder.

Every new table needs its Account deletion marks (spec
[#1545](https://github.com/tiagoluizpoli/church/issues/1545)): `delete`,
`anonymise`, `log` or `stays`, in its Module's declaration in
`src/modules/<module>/domain/person-data/` (a Supporting Module's in Core's
`supporting-modules-person-data.ts`), listed in `main/di/person-data.ts`. Test 1
(`tests/integration/person-data-marks.integration.test.ts`) fails on a table,
link to a Person, JSON column or text column beside such a link that nobody
marks, on a link marked `anonymise` or `log` that still cascades, and on a
link marked `stays`. The one exception is `operator_action.operator_id`, the
Platform Operator's User, which can't be deleted: it may be `stays` only while
its link is on delete restrict (#1554).

An empty `identity_audit.actor_id` reads as a person who deleted their account
(#1774). The one exception: an empty actor on `module_data_deleted` is the
retention job (#1555); the column's comment says so too.

A hand edit is a last resort, for SQL drizzle cannot produce or run. Before
making one, exhaust the drizzle path: split the change across releases, reorder
the schema change, or make it a custom migration. If none works, stop and ask
the owner (a worker asks its coordinator, which asks the owner) with the file,
the generated SQL, the replacement, and why drizzle cannot do it. The owner
decides. Record an approved edit in a comment at the top of the file and in
the PR's decisions.

Example: 0079 recreates `invitation_revocation_reason` instead of drizzle's
`ALTER TYPE … ADD VALUE`. drizzle's migrator (drizzle-orm 0.45) runs every
pending migration in one transaction, Postgres refuses a new enum value before
its transaction commits, and 0080 uses the value in the same rollout. The
drizzle-only alternative was shipping 0080 a release later. The owner approved
the rewrite for #1427 on 2026-12-06, as an exception.

## Rollback-compatible migrations

Prefer migrations the previous application still runs against (add nullable
columns or tables first, drop in a later release). Every new migration's SQL
file declares on its own line, when you create it, exactly one of:

- `-- rollback-compatible: <why the previous application still works>`;
- `-- rollback-incompatible: <why>`, for a deliberate drop, rename, new
  `NOT NULL` without a default or tightened constraint the previous
  application can violate. Never claim compatibility for those.

`deploy:rollback` refuses to roll an environment back past any deployed
migration that does not declare `-- rollback-compatible:`, so an incompatible
one blocks rollback as a missing line does
([rollback runbook](../operations/rollback.md)). `bun run
validate:migration-rollback` (`tooling/validation/migration-rollback-guard.ts`,
part of `lint` and `validate:affected`) fails a migration after 0093 that
declares neither, both, or one without a reason. Migrations 0000 to 0093 were
applied before the guard and are never checked; never raise that bound, and
never add a marker to an applied migration.

`bun run validate:no-migration` (`tooling/validation/no-migration-guard.ts`,
part of `lint` and `validate:affected`) runs `drizzle-kit generate` with the
package's config into a scratch copy of the committed migration history and
fails if it would write anything. A change to tables commits its generated
migration in the same change, so the check stays clean.

## Deployment preflight: migration 0028

Migration `0028_noisy_gunslinger` creates the unique index
`template_time_block_template_label_idx` on `(template_id, lower(label))`. It
does not trim labels, diagnose duplicates or repair data, and the journal
alone does not show whether a target has it. This applies only to a deployment
where 0028 is still pending; never rewrite the historical migration. Deployed
environments run the collision query automatically in the `migrate` service
(`packages/db/src/deployment-preflight.ts`) and stop on a collision. Before
such a deployment, identify the target and revision, compare the ledger with
the branch journal, check the index definition and validity, and run this
read-only check:

```sql
SELECT template_id, lower(label) AS normalized_label,
       count(*) AS duplicates, array_agg(id ORDER BY id) AS block_ids
FROM template_time_block
GROUP BY template_id, lower(label)
HAVING count(*) > 1;
```

- Already recorded with a valid unique index: nothing to do.
- Pending, no collisions: block writes between preflight and index creation,
  then verify the migration succeeded.
- Collisions: stop that deployment and get an owner-approved, row-specific
  label fix that keeps TemplateTimeBlock identity and UsualSetup references,
  then repeat the preflight. No blind deletion or deduplication.

Migration `0052_ministry_default_direction_all_out` flips existing `all_in`
Ministries to `all_out`; it is repeat-safe and leaves the staffing of open
Cycles alone. Running it against a deployment is a separate, authorized step.
