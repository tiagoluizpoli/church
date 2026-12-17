# Code is filed by Module first, and moved only after it is untangled

To enforce the boundaries of ADR-0022, the server and the web file their code by **Module** first, with the layers inside each one. Decided in [Order of the reorganisation into Module boundaries](https://github.com/tiagoluizpoli/church/issues/1337) and built in [reorganisation step 5](https://github.com/tiagoluizpoli/church/issues/1542), which moved every file with one script and changed no behaviour. The move came last, after the earlier steps had removed every import across a Module boundary.

## The layout

| Server (`apps/server/src/`) | Holds |
| --- | --- |
| `modules/core/`, `modules/scheduling/`, one folder per Module | `api/`, `application/`, `domain/`, `infrastructure/` |
| `shared/` | server plumbing that every Module uses, with the same layers |
| `main/`, `scripts/` | wiring and entry points, the only places that see every Module |

| Web (`apps/web/src/`) | Holds |
| --- | --- |
| `features/core/<area>/` | calendar, church-settings, home, invitations, ministries, notifications, people, public-church, volunteer-transfer |
| `features/scheduling/` | Scheduling's screens |
| `features/scheduling/volunteers/` | the volunteer's own phone-first screens, kept as a folder because a button-size test recognises them by it |
| `components/`, `hooks/`, `infrastructure/`, `lib/`, `shared/`, `utils/` | what two or more features use |
| `routes/`, `main.tsx`, the app shell (`components/app-shell*`) | the web's wiring |

- **No feature or Core area imports another**, not even a paid Module importing Core. Anything two or more of them need moves up to a shared folder. A screen that gathers pieces from several, such as Home or the Ministry page, is put together in its route.
- **No barrels.** The server has no index file that re-exports several Modules: an import names the file that declares the thing.
- **Tests** live in each app's `tests/`, mirroring `src/modules/…`, `src/shared/…` and `src/features/…`, never next to the source. The HTTP, behaviour, integration, tenancy and E2E suites keep their own folders.
- **Tables** stay in `packages/db`, on one migration timeline, in a schema folder per Module.

## The folder rules

A file's folder alone decides what it may import. `bun run validate:boundaries` holds a short list of folder rules ([tooling](../agents/tooling.md#boundary-guard)): paid Module → Core → shared code and libraries, never a paid Module to another, and shared code to no Module. A file outside the known folders fails. The only standing allowance is a foreign key from one schema file to another. While the code was being untangled, a file-to-Module map and a shrinking baseline of the crossings left did this job. Both were deleted, with the script, once the move landed.

**There is no `boundary/` folder yet.** It waits for the first time one paid Module enhances another ([#1542](https://github.com/tiagoluizpoli/church/issues/1542), and the amendment in [ADR-0022](0022-modules-depend-one-way.md)).

## Considered options

- **Keep the layers on top and add a Module folder inside each one** (`application/scheduling/`, `infrastructure/scheduling/`, …). Rejected: one Module would be spread over four trees, and what a Module may import could not be checked by its folder.
- **Move the files first, then untangle.** Rejected: every untangling diff would become a rename plus a change, and every open branch would break at the start of the effort instead of once at the end.
- **On the web, let a paid Module import Core, as on the server.** Rejected: the web has no domain logic to reuse. The generated API client is the boundary, so shared pieces belong above the features.

## Consequences

- `validate:server-types` no longer keeps a list of the folders allowed under `domain/services/`. The folders stay, grouping a Module's rules by concept, and a new one needs no tooling change.
- A new Module takes a folder under `modules/` and `features/`, and one under `packages/db/src/schema/` if it owns tables. The boundary guard keeps one list of the paid Modules (`PAID_MODULES`) and one of Core's Modules with a folder of their own (`SEPARATE_CORE_MODULES`), both read for all three places, and one of Core's web areas. A new Module or area is one line there, added on purpose: a folder in none of the lists fails, so a misspelled one is caught.
- drizzle-kit reads only the top level of a schema folder, so its config is `./src/schema/**/*.ts`. Moving a table definition changes no SQL, and `validate:no-migration` proves it.
- A piece that knows the domain but serves two web features (a Ministry picker, for example) lives in `components/`, or in a folder of `shared/` named by subject (`shared/people/`, `shared/ministry-membership/`).
