# Deployments

How a revision reaches a deployed environment. Development is automatic:
every push to `develop` that passes CI deploys to the homelab
([deploy-development.yml](../../.github/workflows/deploy-development.yml)).
While the modules effort runs, every push to `develop-modules` deploys the
same way to the `modules` target (see [the modules target](#the-modules-target)).
Staging follows published release candidates, and a published stable
release promotes the verified candidate to production
([releases.md](releases.md)).

Nothing here configures live infrastructure. Set up the environment first
([deployment/README.md](../../deployment/README.md),
[backups.md](backups.md), [email-delivery.md](../deployment/email-delivery.md)).

## What a develop push does

1. **CI** runs its `Fast Gate` job on the pushed revision (`ci.yml`).
2. **Required checks** (`bun run deploy:checks`) wait for `Fast Gate` on that
   revision. A failed check fails the workflow and nothing deploys. If
   `develop` has already moved past the revision, it is skipped as obsolete
   and the newer push deploys instead.
3. **Images** are built at the revision (`APP_REVISION` = its SHA), pushed to
   `ghcr.io/<owner>/church-server` and `church-web`, and selected by digest
   (`image@sha256:…`), never by tag.
4. **Rollout** (`bun run deploy:rollout`), in the `development` GitHub
   Environment, one at a time (concurrency group `deploy-development`):
   1. refuses a Dokploy compose that is not source type **Raw**, whose
      `CHURCH_ENVIRONMENT` is not `development`, or whose `DATABASE_URL` does
      not connect as role `church_development` to database
      `church_development` (a URL copied from another environment);
   2. takes the required pre-deployment backup (`backup.ts create`). A failed
      backup stops here;
   3. writes the revision's compose file (`compose.yml` +
      `compose.mailpit.yml`) and the two digests (`SERVER_IMAGE`,
      `WEB_IMAGE`) to the Dokploy compose, keeping its other variables;
   4. asks Dokploy to deploy, then waits until Dokploy reports the
      deployment **done**. Acceptance alone is not success. Compose first
      replaces the `server` and `web` containers, so the previous ones are
      gone. Then `migrate` runs the migration preflights and the pending
      migrations once, and only then the new `server` and `web` start. The
      site is down while `migrate` runs. A failed preflight or migration
      fails the Dokploy deployment: the new containers are created and never
      start. If it is certain that nothing was applied, the rollout **puts the
      previous version back** and still fails; otherwise the site stays down.
      See [after a failed migration](#after-a-failed-migration);
   5. waits until `<PUBLIC_ORIGIN>/revision.txt` and `/api/health` both
      report the revision and the API answers HTTP 2xx with status and
      database `ok`. A still healthy old container does not count;
   6. reports the URL, revision and both digests in the log and the job
      summary, and records them as a GitHub deployment in
      `verified-development`, the list [rollback](rollback.md) picks from.
      The GitHub deployment for the revision succeeds only then.

   Before the backup it also refuses while an earlier Dokploy deployment of
   the compose is still running, for example after a timed-out job.

No step seeds, provisions a Church, creates users or deletes data.

## Serialization and cancellation

Deployments, migrations and rollbacks for one environment share the
concurrency group `deploy-<environment>`. A newer push never cancels a
running deployment. It replaces only a deployment still waiting in the queue,
which is how obsolete development revisions are skipped.

Do not cancel a running deploy job, and never cancel the Dokploy deployment
itself. Cancelling the job does not stop Dokploy, which keeps migrating and
starting containers without the health verification. If a job was cancelled
anyway, check the Dokploy deployment log and `/api/health`, then push again or
re-run the workflow.

## Migrations

- Prefer schema changes the previous application version still runs against,
  such as adding nullable columns or tables first and removing old ones in a
  later release, and mark them `-- rollback-compatible: <why>`.
  [Rollback](rollback.md) redeploys earlier images without undoing
  migrations, and refuses to cross a deployed migration without that mark.
- Never edit an applied migration. A migration that needs a data check
  before it runs gets a read-only preflight in
  `packages/db/src/deployment-preflight.ts`, which runs only while that
  migration is pending. Today this covers `0028` (see
  [backend guidance](../agents/backend.md)). A collision stops the deployment
  before any migration runs. Fix the rows as that guidance says, then deploy
  again.

### After a failed migration

The run fails in every case, and its message says which of these happened:

| `migrate` | What the rollout does | Site |
| --- | --- | --- |
| exits 3: it failed, and certainly nothing was applied | deploys the previous environment, images and compose file of the Dokploy compose again, and waits for their health | the previous version is running |
| exits 3, but there is no previous version to put back | nothing | down |
| exits 3, and putting back fails too | nothing more; the message names the two previous digests | down |
| exits with any other code: a lost connection or a killed process, for example | nothing: a migration may have been applied | down |
| the deployment's log names no failure of `migrate`, or can't be read | nothing: it can't tell | may be down |

All pending migrations run in one transaction, so an error PostgreSQL answers
with rolls all of them back. That holds only while no migration file has a
`COMMIT` of its own; a test keeps it so. "Previous version" means what the
Dokploy compose named before the rollout, and only if its last deployment ended
**done**. All environments work this way. A [rollback](rollback.md) puts
nothing back.

**The reason** is in `migrate`'s log: the migration's name and PostgreSQL's
message. Putting back replaces that container, so look in Loki
([logs](observability.md#logs-loki-through-alloy)):

```logql
{environment="staging", service="migrate"} |= "✖"
```

If the previous version is running, fix the cause and deploy again. If the site
is down:

1. Unless `migrate` exited 3, find out whether the migrations were applied:
   compare `select created_at from drizzle.__drizzle_migrations order by
   created_at` with the `when` values in the previous revision's
   `packages/db/src/migrations/meta/_journal.json`. If they were, don't go back
   to the previous images; fix forward.
2. If nothing was applied, either fix the cause and deploy again, or put the
   previous `SERVER_IMAGE` and `WEB_IMAGE` digests back in the Dokploy compose's
   environment and deploy there. The previous `migrate` finds nothing pending
   and the previous application starts.

Roll Back is not another way when a migration of that deployment isn't marked
`-- rollback-compatible:`. It refuses, even though the migration rolled back,
because it reads what was deployed, not what was applied.

### The Access Roles migrations (0104 to 0108)

They move admins and Ministry leaders into `access_grant`
([#1543](https://github.com/tiagoluizpoli/church/issues/1543)). Nothing of the
previous version may run while they run: a change it makes then is lost, and an
admin invitation accepted then is used up without making anybody admin. A
deployment takes care of that. Whoever runs them by hand stops the previous
server first.

For an environment whose data matters:

1. **Rehearse.** Restore its latest backup into an empty, separate database, as
   in the [restore exercise](backups.md#restore-exercise-before-the-production-launch),
   and run the migrations there. They stop on data they don't expect; fix those
   rows before the real deployment.
2. **Write down the two running digests**, `SERVER_IMAGE` and `WEB_IMAGE`, from
   Dokploy or the summary of the last deployment, in case the rollout can't put
   them back. The deployment overwrites them in Dokploy.
3. **Deploy as usual.**
4. **If a migration fails**, see
   [after a failed migration](#after-a-failed-migration); Roll Back refuses here.
   PostgreSQL's message in `migrate`'s log starts with `access_grant copy:` and
   names the Church or Ministry.

## Development setup checklist

The `development` GitHub Environment needs:

| Name | Kind | Value |
| --- | --- | --- |
| `DOKPLOY_URL` | variable | the homelab Dokploy URL |
| `DOKPLOY_API_KEY` | secret | Dokploy API key |
| `DOKPLOY_COMPOSE_ID` | variable | id of the development Compose application |
| `CHURCH_BACKUP_ID` | variable | development pre-deployment backup id ([backups.md](backups.md)) |
| `PUBLIC_ORIGIN` | variable | e.g. `https://church-dev.example.org` |
| `TS_OAUTH_CLIENT_ID` | secret | Tailscale OAuth client allowed to create `tag:ci` auth keys |
| `TS_OAUTH_SECRET` | secret | that client's secret |

The homelab is reachable only on its LAN, so the deploy job (and a development
rollback) first joins the tailnet as `tag:ci` with `--accept-routes`. The
homelab must advertise a subnet route covering its LAN address, and the
tailnet policy must let `tag:ci` reach it on port 443.

The Dokploy Compose application must use source type **Raw** with
auto-deploy off, Isolated Deployment on, and the domain routed to service
`web`, port `8080`. Its environment holds the runtime inputs from
[deployment/README.md](../../deployment/README.md), including
`CHURCH_ENVIRONMENT=development` and `MAILPIT_TAILSCALE_IP`. The deployment
overwrites `SERVER_IMAGE` and `WEB_IMAGE`. Dokploy also needs a registry
credential that can pull the private `ghcr.io` images.

A missing variable stops the rollout with its name before Dokploy is
touched.

## The modules target

Until the [#1534](https://github.com/tiagoluizpoli/church/issues/1534) landing
removes it, the same workflow maps each pushed branch to a target:

| Branch | Target (GitHub Environment, concurrency group) | Runtime | Database | Mail |
| --- | --- | --- | --- | --- |
| `develop` | `development`, `deploy-development` | `CHURCH_ENVIRONMENT=development` | `church_development` | its own Mailpit (`compose.mailpit.yml`) |
| `develop-modules` | `modules`, `deploy-modules` | `CHURCH_ENVIRONMENT=development` | `church_modules` | development's Mailpit (`compose.shared-mailpit.yml`) |

CI runs its `Fast Gate` on a push to either branch, and the checks wait for
it on the pushed branch. The rollout for `modules` refuses a compose whose
`CHURCH_ENVIRONMENT` is not `development` or whose `DATABASE_URL` is not role
and database `church_modules`, backs up under `modules/pre-deployment`, and
records verified rollouts in `verified-modules`. The `modules` GitHub
Environment has the same variable names as `development`; its Dokploy compose
`church-modules` holds `MAILPIT_TAILSCALE_IP`. `development` keeps deploying
only from `develop`, so it shows the frozen baseline next to the live branch.

The target is seeded with the development recipe. When a migration cannot
apply to its data, reseed it: see
[the modules target](environment-reset.md#the-modules-target).

## The pilot target

A test site for Igreja da Restauração on the VPS. A push to `feat/pilot-church-seed`
deploys it the way `develop-modules` deploys `modules`: runtime
`CHURCH_ENVIRONMENT=development`, role and database `church_pilot`, bucket
`church-pilot`, backups under `pilot/pre-deployment`, verified rollouts in
`verified-pilot`. It has no Mailpit of its own: every email goes to staging's
inbox, and its Resend key is a placeholder, so none reaches a real person.

A deployment never seeds. To load the Church, or replace it along with
everything done in it, run `bun run db:seed:pilot-church:deployed` from a
checkout on the tailnet, with the pilot compose's runtime variables in the
process environment and `DATABASE_URL` pointing at the VPS's tailnet address.
It reads the people's names from `pilot-church-people.json` in the shared Git
directory, so they never enter the repository or an image.

## Running it by hand

From a checkout of the revision, with the variables above in the shell:

```sh
docker compose -f deployment/compose.yml -f deployment/compose.mailpit.yml \
  config --no-interpolate --no-normalize > /tmp/compose.yml
bun run deploy:rollout -- --environment=development --revision=<full sha> \
  --server-image=<image@sha256:…> --web-image=<image@sha256:…> \
  --compose-file=/tmp/compose.yml
```

Run it only when no workflow deployment for the environment is running.

## When it fails

| Message | Meaning | Next step |
| --- | --- | --- |
| `Required check "Fast Gate" concluded failure` | CI failed on the revision | fix and push |
| `Missing prerequisite: <NAME>` | an Environment variable or secret is not set | set it, re-run |
| `configured for CHURCH_ENVIRONMENT=…` / `must be "raw"` | wrong Dokploy target | fix `DOKPLOY_COMPOSE_ID` or the compose |
| `DATABASE_URL connects as role … to database …` | the compose points at another environment's database | set that environment's own `DATABASE_URL` (a literal URL, not a variable reference) |
| `… is still running; refusing to overlap its migrations` | an earlier Dokploy deployment has not finished | wait for it in Dokploy, then re-run |
| `Required backup … failed; nothing was deployed` | backup or its storage failed | see [backups.md](backups.md) |
| `rollout record was not saved` | verified, but recording the rollback target failed | re-run the workflow |
| `Dokploy deployment <id> ended error` | image pull, preflight, migration or startup failed; the rest of the message says whether the previous version was put back or the site is, or may be, down | see [after a failed migration](#after-a-failed-migration); for another failure, that deployment's log in Dokploy |
| `did not report it finished` | Dokploy kept running past 30 minutes | inspect Dokploy before re-running |
| `did not become healthy on <sha>: …` | the public frontend or API serves another revision, or the API's database is unavailable | check routing, containers and the server log |
