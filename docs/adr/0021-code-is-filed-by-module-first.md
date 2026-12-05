# Code is filed by Module first, and moved only after it is untangled

To enforce the boundaries of ADR-0019, the server files its code by **Module** first, with the layers inside each one: `apps/server/src/modules/<module>/{api,application,domain,infrastructure,boundary}`. The composition root (`main/di/`) is the one place that sees every Module. Tests keep the existing rule: they live in `apps/server/tests/`, mirroring `src/modules/…`, never next to the source. Tables stay in `packages/db`, on one migration timeline, in a schema folder per Module. The web follows the Bulletproof React layout: one feature per Module (`src/features/scheduling/`, `src/features/core/<area>/`). **No feature imports another**, not even a paid Module importing Core. Anything two or more features need moves up to `components/`, `hooks/`, `lib/` or `shared/`. A screen that gathers pieces from several Modules, such as Home or the Ministry page, is put together in its route (`src/routes/`), the web's only composition point. The move happens last. A file-to-Module map lets a lint guard know each file's Module before anything moves. The guard keeps a baseline of today's crossings, which only shrinks. The untangling steps empty that baseline on today's paths. Then one scripted, behaviour-free move puts every file in its Module folder, and the guard switches to plain path rules. Decided in [Order of the reorganisation into Module boundaries](https://github.com/tiagoluizpoli/church/issues/1337).

## Considered options

- **Keep the layers on top and add a Module folder inside each one** (`application/scheduling/`, `infrastructure/scheduling/`, …). Rejected: one Module would be spread over four trees, and "one boundary folder per Module" could not be checked as a single path rule.
- **Move the files first, then untangle.** Rejected: every untangling diff would become a rename plus a change, and every open branch would break at the start of the effort instead of once at the end.
- **On the web, let a paid Module import Core, as on the server.** Rejected: the web has no domain logic to reuse. The generated API client is the boundary, so shared pieces belong above the features.

## Consequences

- `domain/services/` concept folders and the `validate:server-types` concept list give way to Module folders when the move lands.
- drizzle-kit reads only the top level of a schema folder, so its config becomes `./src/schema/**/*.ts`. Moving a table definition changes no SQL, and `db:generate` must come back empty to prove it.
- A piece that knows the domain but serves two web features (a Ministry picker, for example) lives in top-level `components/`, next to the generic UI.
