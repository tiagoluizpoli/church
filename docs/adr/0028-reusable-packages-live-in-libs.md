# Reusable packages live in `libs/`

Code that another project could use unchanged lives in `libs/`, one workspace package per piece, scoped `@lunalabs/*`. `packages/` keeps the packages that belong to Church (`@church/db`, env, i18n, auth, app-config, domain-rules, config). A `libs/` package follows four rules:

- **Copyable unchanged.** Copying its folder into another repository is enough to use it there, and swapping the local copy for a published `@lunalabs/*` package later changes no import. Its `package.json` and `tsconfig.json` stand alone.
- **Never imports `@church/*`.** Its source imports only other `libs/` packages, npm packages and Node built-ins. Its `package.json` names no `@church/*` package in any dependency list, devDependencies included.
- **Database code stays in the app.** The package holds its logic and the interfaces it needs (a repository, a runtime configuration reader). The code that reads and writes Church's database implements those interfaces in the server. Tables, foreign keys and migrations stay in `@church/db`.
- **Configuration arrives through constructors.** The package never reads Church's environment. The composition root (`main/di`) reads it and passes the values in.

The boundary guard enforces the import rules with the `reusable` kind: it may import only `reusable` (and `@lunalabs/building-blocks`, which imports nothing at all), it never imports `@church/*`, even a package the map does not cover, and anything may import it. The guard also checks every `libs/*/package.json`. `@lunalabs/time` and `@lunalabs/building-blocks` are the first two; the Supporting Modules (file storage, document rendering, email, notifications) follow. Decided in [Reorganisation step 1](https://github.com/tiagoluizpoli/church/issues/1537) under [#1534](https://github.com/tiagoluizpoli/church/issues/1534), narrowing [#1303](https://github.com/tiagoluizpoli/church/issues/1303), which put the Supporting Modules under `packages/`.

## Considered options

- **Supporting Modules as `@church/*` packages under `packages/`, free to import `@church/db`.** Rejected: such a package cannot be copied into another project, and its tables would tie it to Church's schema.
- **A reusable package that owns its tables and migrations.** Rejected for now: it would split the migration timeline and need a migration to move the existing tables. The package's interfaces leave that open for later.
- **The `@church/*` scope for reusable packages too.** Rejected: the scope would have to change when a package is shared, touching every import.

## Consequences

- Each Supporting Module is split: its mechanism moves to `libs/`, and what it means for Church (payload kinds, templates, wording, repositories) stays in the server, owned by Core or the Module that uses it.
- Generic names replace Church ones inside a package (`scopeId` for a Church, `tags` for Ministries), while the table columns keep theirs, so no migration is needed.
- A Supporting Module takes the `reusable` kind in the boundary map once its code imports only what that kind allows, so the switch adds no baseline entry. File storage and document rendering already do; email ([#1658](https://github.com/tiagoluizpoli/church/issues/1658)) and notifications ([#1663](https://github.com/tiagoluizpoli/church/issues/1663)) keep the `supporting` kind until their code moves.
- Later specs (payments, NFS-e, the permission engine, Broadcast) put their reusable parts in `libs/` under these rules.
