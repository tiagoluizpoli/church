# Machines may share one homelab service host

## Status

accepted; amended 2026-11-30 by
[#1334](https://github.com/tiagoluizpoli/church/issues/1334): a machine names
each shared service, instead of one host on the local stack's ports.

## Context

[ADR-0005](0005-worktree-scoped-development-and-test-environments.md) gives
every development machine its own Compose stack (PostgreSQL, RustFS, Mailpit)
on `127.0.0.1`. Orchestrated runs now spread workers over three machines (PC,
homelab, laptop). Each runs the same stack, the homelab's Mailpit clashes with
the deployed dev Mailpit on port 8025, and the laptop has no Docker at all.
[Issue #1217](https://github.com/tiagoluizpoli/church/issues/1217) holds the
agreed plan.

## Decision

- **Local stays the default.** A machine opts in by setting
  `CHURCH_SHARED_DATABASE_URL` in `church-shared.env`. If it is unset,
  behaviour is exactly what ADR-0005 describes, and CI is unaffected.
  Removing the value is the way back. `docker-compose.yml` and
  `db:start`/`db:stop`/`db:down` stay.
- **Shared mode covers all three services and every database purpose**
  (`dev`, `int`, `e2e`). The machine names each service with its own host,
  port and credentials: a PostgreSQL server URL, a storage endpoint and key,
  and an SMTP host and port. In shared mode every one of them is required.
  Nothing assumes the local stack's ports (5444, 9000) or its default
  credentials. #1325 first pointed one host at those ports, which on the
  homelab reached the repository's own Compose containers rather than its
  real dev services.
- **The shared credentials are not administrative.** The database role has
  `CREATEDB` and owns only the databases it creates, so no command may rely on
  superuser rights: a forced drop ends only that role's sessions, and
  `btree_gist` is a trusted extension that a database owner can install. Its
  one extra grant is `SET` on `session_replication_role`, which test database
  resets need (`GRANT SET ON PARAMETER session_replication_role TO
  church_worktrees;`, PostgreSQL 15+). The
  storage key reaches only `church-*` buckets, and listing them for prune
  needs only `ListAllMyBuckets`.
- **In shared mode, no command starts local containers.**
- **Names carry the machine.** In shared mode, database and bucket names include
  `CHURCH_MACHINE` (for example `church_pc_develop_dev`). Without it, the same
  branch on two machines, or the three primary checkouts, would claim the same
  databases. Local mode keeps the ADR-0005 names.
- **A machine cleans up only its own prefix.** Prune and worktree removal never
  touch another machine's databases or buckets, because a machine cannot see
  the other machines' worktrees. Removing another machine's leftovers takes an
  explicit `--machine` flag.
- **No automatic fallback.** When the database server or storage is
  unreachable, commands fail, name what failed, and give the switch
  command. Going local is the owner's choice. A
  silent fallback would create a second, diverging set of databases.
- **The repository does not own the shared services.** It only points at
  them. On the homelab they are `pg-shared-db` (role `church_worktrees`,
  port 5432 on `lunalabs-local.taild1f914.ts.net`), RustFS at
  `https://storage.lunalabs.duckdns.org` (user `church-worktrees`), and the
  dev Mailpit's SMTP on `lunalabs-local.taild1f914.ts.net:1025`. One inbox
  serves every machine.
- **Credentials live only in each machine's ignored `church-shared.env`,**
  never in the repository. The data is disposable, but the role and key are
  scoped so that a leaked one reaches only worktree databases and `church-*`
  buckets.

## Considered Options

- **SSH tunnels that make the homelab look like `127.0.0.1`:** rejected. It is
  hidden plumbing on each machine, and it holds local ports that clash once the
  machine runs its own stack again.
- **Fall back to local containers when the homelab is down:** rejected for the
  divergence described above.
- **A cross-machine gate lock:** not needed. Each machine keeps its own
  validate slot.
