# Machines may share one homelab service host

## Status

accepted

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
  `CHURCH_SERVICES_HOST` (the homelab's full Tailscale name) in
  `church-shared.env`. If it is unset, behaviour is exactly what ADR-0005
  describes, and CI is unaffected. Removing the value is the way back.
  `docker-compose.yml` and `db:start`/`db:stop`/`db:down` stay.
- **Shared mode covers all three services and every database purpose**
  (`dev`, `int`, `e2e`), on the same ports as the local stack.
- **In shared mode, no command starts local containers.**
- **Names carry the machine.** In shared mode, database and bucket names include
  `CHURCH_MACHINE` (for example `church_pc_develop_dev`). Without it, the same
  branch on two machines, or the three primary checkouts, would claim the same
  databases. Local mode keeps the ADR-0005 names.
- **A machine cleans up only its own prefix.** Prune and worktree removal never
  touch another machine's databases or buckets, because a machine cannot see
  the other machines' worktrees. Removing another machine's leftovers takes an
  explicit `--machine` flag.
- **No automatic fallback.** When the host is unreachable, commands fail and
  name the host and the switch command. Going local is the owner's choice. A
  silent fallback would create a second, diverging set of databases.
- **The repository does not own the shared stack.** It only points at a host.
  The homelab keeps running its stack, and its dev Mailpit publishes SMTP on
  the Tailscale address. One inbox serves every machine.
- **The services are reachable only on the LAN and the tailnet, never
  publicly.** They keep the default credentials because the data is
  disposable.

## Considered Options

- **SSH tunnels that make the homelab look like `127.0.0.1`:** rejected. It is
  hidden plumbing on each machine, and it holds local ports that clash once the
  machine runs its own stack again.
- **Fall back to local containers when the homelab is down:** rejected for the
  divergence described above.
- **A cross-machine gate lock:** not needed. Each machine keeps its own
  validate slot.
