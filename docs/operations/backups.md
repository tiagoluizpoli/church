# Environment backups and restoration

Church backs up each environment database with Dokploy's native PostgreSQL
backups, stored on homelab S3-compatible storage reached over Tailscale.
`tooling/deployment/backup.ts` is the operator command that checks this
configuration and takes the backup that must succeed before a deployment or
reset. None of the infrastructure below exists until the separate
infrastructure step creates it. This repository supplies the command and this
runbook. It has configured nothing.

## Recovery pools

Each environment has two retention pools, and each pool is its own Dokploy
backup on that environment's PostgreSQL service:

| Environment | Pool | Dokploy prefix | Schedule | Dokploy Keep latest |
| --- | --- | --- | --- | --- |
| development | pre-deployment/reset | `development/pre-deployment` | disabled | 5 |
| staging | pre-deployment/reset | `staging/pre-deployment` | disabled | 5 |
| production | pre-deployment/reset | `production/pre-deployment` | disabled | 5 |
| production | scheduled | `production/scheduled` | enabled, daily (e.g. `0 3 * * *`) | 5 |
| modules | pre-deployment/reset | `modules/pre-deployment` | disabled | 5 |

Development, staging and modules have no scheduled cadence. Modules is
`develop-modules`' deploy target until the #1534 landing removes it. Every backup's
**Database** is that environment's own database: `church_development`,
`church_staging` or `church_production`, each owned by the role of the same
name (see [deployment/README.md](../../deployment/README.md)). Pre-deployment and reset
backups share one pool.

### Five recovery points: Dokploy's Keep latest

Dokploy writes each backup to `<bucket>/<postgres app name>/<prefix>/<timestamp>.sql.gz`.
Distinct prefixes give each environment and pool its own folder. Staging and
production share the VPS PostgreSQL service and its app name, so the prefix
is what separates them.

Every backup sets **Keep latest** to **5**. After each *successful* backup,
scheduled or on demand (`backup.manualBackupPostgres`), Dokploy deletes all
but the newest five `*.sql.gz` files in that backup's folder. A failed backup
skips that step and deletes its own partial upload. Pruning one pool never
reaches another pool's, environment's or database's files.

The one gap: if storage drops during an upload, the cleanup of the partial
file can fail too (`rclone deletefile … || true`). That partial file then
counts as one of the five until five newer backups push it out. A failed
backup already stops the deployment or reset that requested it, so the
failure is visible when it happens.

### Thirty days for pre-deployment and reset backups (W7)

A deleted account, or a Church deleted whole, must not live on in a backup
for long (spec #1545, W7). Keep latest alone cannot promise that: an
environment that is seldom deployed keeps its five pre-deployment backups for
months. So every pre-deployment or reset backup is also removed once it is
**30 days** old, in every environment that keeps one (development, staging,
production and modules). Dokploy has no age limit, so the backup bucket does it:

- The bucket carries an S3 lifecycle rule that expires objects after 30 days
  under each `<postgres app name>/<environment>/pre-deployment/` prefix,
  one rule per prefix. No rule covers `production/scheduled`: the daily pool
  stays as it was, five days of backups.
- The rule runs about once a day, so a backup may outlast its 30 days by up to
  a day. `backup:check` refuses a pre-deployment pool that still holds a backup
  older than 31 days, read from its file name, and refuses a file whose name is
  not Dokploy's timestamp, since its age cannot be told.
- A pre-deployment pool may now hold fewer than five backups, or none: after 30
  days without a deployment or reset, the environment has **no** pre-deployment
  backup. Nothing adds one in its place. `check` passes and says so. Take one
  with `backup:create` before any deployment or reset, as always. Production
  still has its daily pool. Development, staging and modules have no other
  database backup, so for them this is a real gap, reported with #1778.

How long deleted data can stay in a backup at most:

| Backup | Longest stay |
| --- | --- |
| pre-deployment/reset, every environment | 30 days, plus up to a day for the lifecycle rule |
| `production/scheduled` (daily, keep 5) | 5 days |
| app files volume (daily, keep 7) | 7 days: a deleted Church's logo files, a deleted or replaced Account photo |

After a restore, deletions made since the backup was taken come back; repeat
them from the log ([account-deletion.md](account-deletion.md#after-a-restore)).
After any restore, of files, database or both, delete every Account photo
file no User's `image` names before access is reopened (step 5 there).
Each deletion's log line must be kept **32 days**: the oldest restorable
backup's 31 days and the replay's hour of overlap. The logs keep only 30 days
(7 in development), so the deletion register keeps the lines, exported every
week ([account-deletion.md](account-deletion.md#after-a-restore)).

`check` sees a missing lifecycle rule only once a backup has outlived it: a new
environment without the rule passes for its first month. Check the rule itself
when you set the bucket up (step 3 below).

The commands still refuse Dokploy older than 0.30.0, because older versions
never clean up a failed backup's partial object. Never put other `*.sql.gz`
files in these folders. Never change an existing backup's prefix without
moving its files.

## Infrastructure inputs (separate setup step)

Verify each of these on the real hosts. Do not assume any of them:

1. **Dokploy**: version 0.30.0 or later on the homelab and the VPS
   (`GET /api/settings.getDokployVersion`).
2. **Tailscale**: the VPS and the homelab are in the same tailnet, and the VPS
   can reach the homelab S3 endpoint (`curl -I http://<homelab tailnet name>:<port>`
   from the VPS host, where the Dokploy backup container runs).
3. **S3 storage** on the homelab, for example MinIO or Garage: one bucket for
   Church backups, plus an access key limited to that bucket. Keep the
   endpoint private to the tailnet. Add the lifecycle rules of
   [thirty days](#thirty-days-for-pre-deployment-and-reset-backups-w7), one
   per pre-deployment prefix, and check them with the storage's own tool
   (for example `mc ilm rule ls` or `aws s3api get-bucket-lifecycle-configuration`).
4. **Dokploy destination** on each Dokploy instance: provider, the tailnet
   endpoint URL, bucket, region, access key and secret key. Run **Test
   connection** before you continue.
5. **Dokploy backups**: create the backups in the table above on each
   environment's PostgreSQL service and select the destination from step 4.
   Set **Keep latest** to 5. Note each backup id: it appears in the
   backup's API responses, for example in `postgres.one` under
   `backups[].backupId`.
6. **Command configuration**, declared in `tooling/deployment/.env.schema`.
   Set these per GitHub Environment, or in the operator's shell:

   | Name | Kind | Value |
   | --- | --- | --- |
   | `DOKPLOY_URL` | variable | the Dokploy instance that hosts the environment |
   | `DOKPLOY_API_KEY` | secret | a Dokploy API key |
   | `CHURCH_BACKUP_ID` | variable | the environment's pre-deployment/reset backup id |
   | `CHURCH_SCHEDULED_BACKUP_ID` | variable | production only: the scheduled backup id |

## Commands

```sh
# After setup, and whenever the backup configuration changes:
bun run backup:check -- --environment=production --database=church_production

# Before a deployment or reset. The protected operation runs only on exit 0:
bun run backup:create -- --environment=staging --database=church_staging
```

Both commands verify the following before they start anything:

- the Dokploy version;
- that the configured backup is a PostgreSQL database backup of exactly
  `--database`;
- the pool's prefix;
- that Dokploy's **Keep latest** is 5;
- that its schedule is disabled. `check` also requires production's enabled
  daily scheduled pool, and refuses a scheduled pool anywhere else.

`check` also lists each pool through Dokploy (`backup.listBackupFiles`). It
refuses a scheduled pool that holds fewer than five backups: a new production
check therefore passes only once that pool holds five, and a failing check
after that means backups need attention. It refuses a pre-deployment pool that
holds a backup past its 30 days (see
[thirty days](#thirty-days-for-pre-deployment-and-reset-backups-w7)); such a
pool may hold fewer than five, or none.

`create` exits 0 only when Dokploy's synchronous
`backup.manualBackupPostgres` call returns success. That happens after the
dump and upload succeed; Dokploy then trims the pool to five. Missing
configuration, a refused configuration, a failed backup and a request that
never completes (timeout, proxy 5xx) all exit non-zero. The request lasts as
long as the backup itself, so any proxy in front of Dokploy must allow that.

A failure prints only the Dokploy endpoint, the HTTP status and the backup
id, never Dokploy's response: a failed backup's error can quote the backup
command with the destination's S3 keys, which GitHub's log masking does not
know. Read the reason in that backup's log in Dokploy.

## Restore exercise (before the production launch)

Run this once before the first production launch, and again after any change
to storage or Dokploy. It restores into an **isolated** database and never
touches a running environment.

1. Take a fresh production backup with `backup:create`, or wait for a
   scheduled backup. Write down the source's latest migration with
   `select hash, created_at from drizzle.__drizzle_migrations order by created_at desc limit 1`
   and the row counts of a few core tables.
2. On a non-production PostgreSQL service, preferably the homelab one, create
   an empty database such as `church_restore_drill` and connect no
   application to it.
3. In Dokploy, open that service → Backups → **Restore**. Select the same
   destination and the newest file under `production/scheduled` (or
   `production/pre-deployment`), and enter `church_restore_drill` as the
   database name. Dokploy streams the file through `gunzip` into
   `pg_restore --clean --if-exists --no-owner`. You can do the same by hand
   with `rclone cat … | gunzip | pg_restore -d church_restore_drill -O --clean --if-exists`.
4. Compare the latest migration and the row counts with step 1. Record the
   date, the file name, how long the restore took and the result in the
   release notes or the issue.
5. Drop `church_restore_drill`.

### App files (VPS RustFS)

Uploaded files (Church logos and Account photos) live in the VPS RustFS buckets
`church-{development,staging,production}`, all on the `rustfs-data` volume of
the Dokploy compose `Shared/rustfs`. A Dokploy **Volume Backup** on that
compose, *rustfs-data (app files)*, archives the whole volume:

| Setting | Value |
| --- | --- |
| Volume | `compose-calculate-cross-platform-microchip-y7pcp6_rustfs-data` (the compose project prefix is required; a bare `rustfs-data` backs up an empty volume) |
| Schedule | daily `30 3 * * *`, after the 03:00 database backup |
| Stop service during backup | yes: RustFS is down for a few seconds; Cloudflare keeps serving cached logos |
| Keep latest | 7 |
| Destination | *lunalabs-backups (homelab RustFS)*, file `lunalabs-backups/compose-calculate-cross-platform-microchip-y7pcp6_rustfs/vps-rustfs-data/<volume>-<timestamp>.tar` |

The archive is RustFS's own on-disk format, not plain objects: it includes
`.rustfs.sys` (users, policies, bucket policies), so a restore brings back the
per-environment keys and the anonymous read on `public/*`. Restore it only into
`rustfs/rustfs` of the version that wrote it, started with the same
`RUSTFS_ACCESS_KEY`/`RUSTFS_SECRET_KEY` from the `Shared/rustfs` env.

Include the app files in the exercise, also in isolation:

1. Upload a probe object with an environment's app key, run the volume backup
   (**Run manually**) and download the newest `.tar` from `lunalabs-backups`.
2. Extract it into a new empty Docker volume and start the pinned
   `rustfs/rustfs` image on it with the root keys and no published port beyond
   localhost.
3. With that environment's app key, read the probe back and compare its
   sha256; confirm the key is denied on another environment's bucket and that
   the bucket policy still allows anonymous `s3:GetObject` on `public/*` only.
4. Remove the container, the volume and the probe.

Restoring over the live volume means stopping `Shared/rustfs`, restoring the
archive (Dokploy volume backup **Restore**), and starting it again. Logos
uploaded after the archive are lost; their database keys then 404.

A restore of the volume, with or without the database, also brings back the
logos of every Church deleted with an account after the archive was written.
Before access is reopened, remove the logo prefix of each Church ID in the
`[AccountDeletion] deleted` lines from one hour before the archive's timestamp,
also when the User lookup finds no account
([account-deletion.md](account-deletion.md#after-a-restore), step 4).
It brings back Account photos too: of deleted accounts, and ones living Users
removed or replaced after the archive. Before access is reopened, delete
every file under `public/users/` that no User's `image` names (step 5 there).

The dumps carry no owners or grants (`--no-owner --no-acl`). Restoring over a
real environment database therefore restores as that environment's role
(`pg_restore --role=church_<environment>`, or connected as it) so the objects
belong to it, then reruns `db:provision:environment <environment>` from
[deployment/README.md](../../deployment/README.md) to reapply its database
ownership and CONNECT restriction.

## Application rollback is not database restoration

- **Application rollback** ([rollback.md](rollback.md)) redeploys a
  previously verified image set and leaves the database as it is. It refuses
  a target the current schema is not declared compatible with. It loses no
  data.
- **Database restoration** replaces the environment database with a backup.
  It is a deliberate, separate operator action. No workflow, rollback or
  deployment restores a database or reverses a migration.

## Database restoration

Restoring discards **every write made after the chosen backup**: sign-ups,
invitations, schedules, assignments, sessions and queued email created since
then are gone, and nothing merges them back. Use it only when the data itself
is wrong (a destructive migration, a bad reset, corruption) and fixing forward
or an application rollback cannot repair it. For production, agree the loss
window with the Church before starting.

1. **Choose the backup.** List the pool folders
   (`<environment>/pre-deployment`, and for production
   `production/scheduled`) and pick the newest file taken before the damage.
   Note its timestamp: the lost window is from then until now.
2. **Verify it in isolation first.** Restore that file into an empty,
   unconnected database (`church_restore_check`) on a non-production
   service, exactly as in the [restore exercise](#restore-exercise-before-the-production-launch).
   Check that it restores without errors, that its latest migration is the
   one you expect, and that the rows you need are there and the damage is
   not. Drop it afterwards. Do not continue if this fails.
3. **Stop writes.** Make sure no deployment, rollback or reset of the
   environment is running or queued (its `deploy-<environment>` workflow
   runs). In Dokploy, stop the environment's compose so `server` and its
   outbox worker no longer write.
4. **Back up the current state** with `backup:create`, even though it holds
   the damage. It is the only copy of the writes you are about to discard.
5. **Restore** the chosen file into the environment database, connected as
   or with `--role=church_<environment>` (see above), never another
   environment's database or dump. Then rerun
   `db:provision:environment <environment>` to reapply ownership and the
   CONNECT restriction. Before step 7 starts the compose again, follow
   [after a restore](account-deletion.md#after-a-restore): its step 5 deletes
   the Account photo files no User's `image` names.
6. **Pause the retention job** before any app starts, so a Module turned on
   after the backup isn't deleted as off: set `module_retention_paused` to
   `true` with the SQL in [module data retention](module-data-retention.md#the-settings).
   Keep it paused until all of this is done
   ([steps](module-data-retention.md#after-a-database-restore)): put
   `module_retention_months` back to what it was before the restore; clear
   the retention marks of every Module that is off; once the app runs
   (step 8), compare each Church in `operator retention-status`, on or off
   and off since when, with the last known state, first the step 4 backup
   restored into the isolated check database, then the notes and logs; turn
   back on by hand in Módulos any Module that was on, and move `changed_at`
   with the runbook's statement for one off since a later moment; run the
   dry run again. Then set the pause back to `false`.
7. **Match the application to the restored schema.** Compare
   `drizzle.__drizzle_migrations` with the journals of verified revisions.
   Start the compose only with images whose migrations are all in the
   restored ledger or newer and compatible; usually redeploy the revision
   that was running when the backup was taken, through
   [Roll Back](rollback.md) or a normal deployment (whose backup and
   `migrate` then run against the restored database).
8. **Verify** `/api/health` reports the expected revision and database `ok`,
   sign in, and check the data from step 2. Then finish step 6.
9. **Record** the backup file, the lost-data window, who approved it and
   the verification result on the incident issue.

A failed migration rolls back every migration of the same deployment, so it
needs no restore: see
[after a failed migration](deployments.md#after-a-failed-migration).
