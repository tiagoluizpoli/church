# Authorization library comparison for the Church permission model

Researched 2026-12-02. Sources are primary: npm registry (`npm view`, api.npmjs.org weekly downloads), the projects' GitHub repos and docs sources, and the installed Better Auth 1.7.7 source in this repo. Bundle sizes were measured locally (`bun build --minify --target browser`, then gzip).

## Context in this repo

- An `AuthorityService` already exists as the single gatekeeper (`apps/server/src/domain/authority/authority-service.ts`, ~400 lines with types). ADR-0009 (`docs/adr/0009-authorization-rules-only-gatekeeper-over-module-facts.md`) fixes "rules only, facts stay with their owners, no central grant table". The new model adds a catalog, role bundles and stored grants. Any engine has to read facts from their owning modules at check time and must not copy them.
- Better Auth is pinned at `1.7.7` in the root catalog. The org plugin is configured with roles `member | admin` (`packages/auth/src/organization/roles.ts`). Drizzle is at `^0.45.1`, so it is **not** Drizzle 1.0. That rules out some adapters (below).

## Requirement-by-candidate matrix

Y = native, G = with glue code in our package, N = no / fights the tool.

| Requirement | CASL 7 | Better Auth AC | Casbin | Cerbos | OpenFGA/SpiceDB | Hand-rolled |
|---|---|---|---|---|---|---|
| Catalog that Modules register into (incl. contributing to others' roles) | G | G (statements object assembled before `createAccessControl`) | G (policy lines) | G (generate YAML) | G (model DSL) | G |
| Roles = bundles of permissions, in code | G (bundle → `can()` calls) | Y | Y (`g`/`p`) | Y (resource policies) | Y | G |
| Grant at Church or one Ministry | G (conditions `{churchId}` / `{ministryId: {$in}}`) | N (org-wide only; teams carry no role) | Y (domains; path-prefix for nesting) | Y-ish (scoped policies / attributes) | Y | G |
| Deny by default, additive union | Y | Partial (see gotcha) | Y (with `some(allow)` effect) | Y | Y | G |
| Automatic roles from facts at check time | G (compute in our code, emit rules) | N | G (inject `g` lines per request) | Y (derived roles) | G (contextual tuples) or stored tuples | G |
| "own" conditions on the target | Y (conditions) | N | G (ABAC matcher with functions) | Y (CEL conditions) | Y (relations) | G (write both predicate and SQL) |
| Owner = every church permission | G (expand, see gotcha) | Y (`allowCreatorAllPermissions`) | Y (wildcard) | Y | Y | G |
| Module off → its permissions inert | G (skip its rules) | N | G | G (pass flag as attribute) | G | G |
| Server gatekeeper | Y | Y | Y | Y (PDP call) | Y (network call) | Y |
| Same rules on the client | Y (`packRules`/`unpackRules`, `@casl/react`) | Partial (`checkRolePermission`, static roles only) | Possible (40 KB gz) | Only via embedded WASM + Cerbos Hub | N | G (ship a capability list) |
| Rules → Drizzle filter | Y (official `@ucast/sql/drizzle-orm/v0.x`) | N | N (no query planner) | Y (`@cerbos/orm-drizzle`) | N (ListObjects id list) | G (hand-written per permission) |
| No extra network service | Y | Y | Y | N (PDP), or Hub account for embedded | N | Y |

## Candidates

### CASL (`@casl/ability` 7.1.4)

- **Activity**: 7.1.4 released 2026-12-01. Weekly downloads 2.50M; repo has 7.1k stars and was pushed 2026-12-02. **7.0.0 (2026-05-21) was breaking**: `PureAbility` became `Ability`, `createMongoAbility`/`MongoAbility` now carry the old defaults, and `rulesToQuery` became `rulesToCondition` ([CHANGELOG](https://github.com/stalniy/casl/blob/master/packages/casl-ability/CHANGELOG.md)). Most blog posts and the owner's linked `/v6/` page predate this, so read the v7 API.
- **Size**: `createMongoAbility` + `packRules`/`unpackRules` = 17.7 KB min, **6.5 KB gzip** (measured). Its only runtime dependency is `@ucast/mongo2js`.
- **Conditions / "own"**: conditions are a Mongo-query subset (`$eq $ne $lt $lte $gt $gte $in $nin $all $size $regex $exists $elemMatch`), and fields in one object are ANDed. There is no `$or`. You get OR by adding more `can` rules for the same action/subject, and NOT/AND through `cannot` ([conditions-in-depth source](https://github.com/stalniy/casl/blob/main/docs-src/src/content/pages/guide/conditions-in-depth/en.md)). "Own profile" is `can('update','Profile',{personId: me})`. "Own children" is either `{personId: {$in: childIds}}` with the fact resolved up front, or a relation condition.
- **Scoped grants**: CASL has no notion of a scope. A Ministry-level grant becomes a condition `{ministryId: X}` (or `$in`), and a Church grant becomes `{churchId: C}`. So every subject type needs `churchId`/`ministryId` fields on the object you check. That is a schema discipline, not a blocker.
- **Drizzle**: an **official** path exists. The CASL docs page "Ability to database query" uses `rulesToAST` from `@casl/ability/extra` plus `createDrizzleInterpreter` from `@ucast/sql/drizzle-orm/v0.x` (supports `>=0.36.2 <1.0.0` and `^1.0.0-rc.1`, PostgreSQL included), and returns a native Drizzle `SQL` predicate. Relation operators `some`/`none`/`every` compile to correlated `EXISTS` subqueries from Drizzle `relations()` ([CASL doc source](https://github.com/stalniy/casl/blob/main/docs-src/src/content/pages/advanced/ability-to-database-query/en.md), [@ucast/sql README](https://github.com/stalniy/ucast/tree/main/packages/sql)). `@ucast/sql` 0.3.0 was released 2026-10-23 and has 27k weekly downloads. The community `@noxify/casl-drizzle` 0.3.2 (226 downloads/week, 25 stars, personal account) **requires drizzle-orm >=1.0.0-rc.4**, so it does not fit 0.45.
- **Client**: rules are JSON. `packRules` sends them and `unpackRules` + `createMongoAbility` evaluate them on the web, and `@casl/react` 7.1.1 provides `<Can>`.
- **Typing**: `MongoAbility<[Action, Subject]>` gives typed actions and subjects. Conditions are typed against the subject's row type when you use `ForcedSubject`.
- **Gotchas**:
  - Checking a *type* (`can('read','Article')`) means "can I read SOME article". It is true whenever any conditional rule exists ([intro guide](https://github.com/stalniy/casl/blob/main/docs-src/src/content/pages/guide/intro/en.md)). The gatekeeper must check instances for conditional permissions.
  - Subject type detection on plain objects needs `subject('Type', obj)`. 7.1.1 and 7.1.3 were **security fixes** in this area: a request body's `constructor` property could steer the type. Tag rows with trusted types only.
  - `rulesToAST` returns `null` when nothing matches (deny: return `[]`) and an empty `and` when access is unrestricted. Mishandling either leaks or hides all rows. SQL NULL semantics make negated conditions skip NULL rows (stated in the CASL doc).
  - `manage`/`all` are reserved wildcards. Owner as `can('manage','all')` would ignore the "Module must be on" rule, so expand Owner into the enabled Modules' permissions instead.
- **Lock-in**: moderate. Rules are plain JSON objects. Leaving CASL means rewriting the evaluation and SQL translation, but the catalog and grants stay yours.

### Better Auth access control (installed 1.7.7; latest 1.7.29, 2026-11-28; 19.3M/week)

- `createAccessControl(statements)` → `ac.newRole({resource: [actions]})`. A permission is a resource-to-action list, with no conditions or attributes ([org plugin docs](https://www.better-auth.com/docs/plugins/organization); source `better-auth/dist/plugins/access/access.mjs`).
- **Multiple roles**: supported, stored as a comma-separated `member.role`. Installed source `organization/permission.mjs` splits on `,` and returns true **if any single role authorizes the whole request**. A request whose permissions come from two different roles is denied. That is not a true union.
- **Dynamic AC**: `dynamicAccessControl: {enabled: true}` stores per-organization custom roles in an `organizationRole` table. The model forbids exactly this (no per-church custom roles).
- **Scopes below organization**: teams exist, but team members carry no role. ADR-0009 already rejected this. `checkRolePermission` is synchronous on the client but "will not include any dynamic roles".
- **Fit**: it cannot express Ministry scope, "own", derived roles, module gating or SQL filters. It stays useful only as a **fact source** (`member.role` admin/member), as today. Using it as the engine would put half the model inside and half outside.

### Casbin (`casbin` 5.51.1, 2026-06-25; 259k/week; 2.9k stars)

- RBAC with domains (`g = _, _, _`) gives per-tenant roles natively, and the Nested Organizations recipe gives Church→Ministry inheritance through path-prefix domains (`/church/ministry`) with a custom `isDescendant` matcher ([rbac-with-domains](https://casbin.apache.org/docs/rbac-with-domains/), [nested-organizations](https://casbin.apache.org/docs/nested-organizations/)).
- **No SQL translation**, by its own docs: "Casbin cannot turn an arbitrary matcher into a SQL WHERE clause", and "the filter has to be built by the application" ([list-filtering](https://casbin.apache.org/docs/list-filtering/)). The docs point to Cerbos or SpiceDB/OpenFGA for that.
- Models and matchers are strings, so there is no TypeScript checking of permissions or conditions. The browser bundle is 40.8 KB gzip (measured, 6x CASL). The official `drizzle-adapter` (1.4.0) only stores policy lines, which we do not need because bundles live in code.
- **Verdict**: it can model the grants but gives nothing for "own" or list filtering, and its typing is weak. Dominated by CASL.

### Cerbos (`@cerbos/http` 0.30.3 / `@cerbos/grpc` 0.29.4, 2026-11-13; `@cerbos/orm-drizzle` 0.6.1, 2026-11-24)

- The strongest policy model on paper. It has **derived roles** (automatic roles from facts), CEL conditions for "own", hierarchical scoped policies (`church.ministry`) ([scoped policies](https://docs.cerbos.dev/cerbos/latest/policies/scoped_policies)), and `planResources` → `@cerbos/orm-drizzle` → Drizzle `SQL` (peer `drizzle-orm ^0.44 || ^0.45 || ^1.0.0-rc.5`, PostgreSQL executed in CI) ([adapter README](https://github.com/cerbos/query-plan-adapters/tree/main/drizzle)).
- **Cost**: you run a PDP (a Go service, extra container, network hop per check) or use `@cerbos/embedded-client`. Its README says policy bundles "are loaded from Cerbos Hub" and lists "A Cerbos Hub account" as a prerequisite ([README](https://github.com/cerbos/cerbos-sdk-javascript/tree/main/packages/embedded-client)). The embedded client has 656 downloads/week.
- Policies are YAML, so "Modules declare permissions in TypeScript" means generating YAML or keeping two sources. The derived-role inputs (memberships, guardianships) still have to be fetched by us and passed as attributes on every call.
- **Gotcha**: the adapter warns that turning `ALWAYS_DENIED` into `undefined` inside `and()` makes Drizzle drop it and return denied rows.
- **Verdict**: it fits, but an extra service or a SaaS dependency plus a YAML DSL is not justified for one tenant type, a code-defined catalog and a solo developer.

### OpenFGA / SpiceDB (`@openfga/sdk` 0.9.8, 1.09M/week; `@authzed/authzed-node` 1.6.1, last release 2025-10-06)

**Dropped.** Both need a separate server, and relationships live as stored tuples. That copies the membership facts ADR-0009 keeps with their owning modules (contextual tuples avoid storage but then every check ships the facts anyway). List filtering is `ListObjects`, which is capped by default at 1000 results and a 3 s deadline and is described as "access-aware filtering on small object collections" ([OpenFGA relationship queries](https://openfga.dev/docs/interacting/relationship-queries)). It produces an id list, not a SQL predicate.

### Hand-rolled engine

- The existing `AuthorityService` is already this. Extending it to a catalog, bundles, grants, derived roles and module gating is plain TypeScript: maps plus a union. It fits every requirement with the strongest typing (literal permission keys via `as const`) and no dependency.
- **Where it costs**: every conditional permission ("own availability", "own children", "ministry-scoped list") needs **two implementations**, an in-memory predicate for single checks and a Drizzle `where` builder for lists. A third, client-side, form is needed if the UI must hide per-record actions. Keeping those in sync is the drift risk CASL removes. If client sharing is limited to "capability list per scope" (which `caller-capabilities-controller` already does), the client side is cheap.
- **Verdict**: a close second. It is the right choice if list filters stay at "rows in the scopes where I hold permission X" plus a handful of "own" cases.

## Ranking

1. **Hand-rolled catalog/grant layer + CASL 7 as the condition evaluator.** CASL is the only candidate that gives one declarative condition evaluated on the server, on the client (6.5 KB gzip) and as an official Drizzle 0.x predicate, with no extra service. Its gaps (scopes, derived roles, module gating, catalog) are exactly the parts the package owns anyway, and every library would need that glue.
2. **Pure hand-rolled.** It is fully adequate and adds no dependency. Pick it if you accept writing each "own" rule twice (predicate + SQL), or if the CASL v7 subject-tagging discipline feels heavier than that.
3. **Cerbos.** It has the best model features and an official Drizzle adapter, but needs a PDP or a Cerbos Hub account plus YAML policies. Reconsider only if policies must ever be edited outside code or audited independently.
4. **Casbin.** It handles scoped grants but has no SQL planner, string-typed models and a 40 KB client.
5. **Better Auth AC.** It has no scopes or conditions, and its multi-role check is not a union. Keep it as the `member.role` fact source only.
6. **OpenFGA/SpiceDB.** Dropped: a network service, duplicated facts, and id-list filtering.

## Sketch: how the winner fits the model

The `packages/` authorization module exports `definePermissions(module, {...})` and `defineRole(module, name, permissions)`, plus `contributeToRole(role, permissions)`. Each Module calls these at startup, and the package builds a frozen catalog in which each permission records its Module, subject type and an optional CASL condition template (e.g. `own: ({personId}) => ({personId})`). For a request, `AuthorityService` gathers facts from their owners: stored grants (role, scope = church | ministryId), Church Membership (→ Member), Ministry Memberships (→ Volunteer per ministry), later Guardian links (→ child ids), and the Church's enabled Modules. It derives the automatic roles, unions every grant's bundle, drops permissions of disabled Modules, expands Owner to "all enabled permissions", and emits CASL rules: `can(action, Subject, {churchId})` for Church grants, `{ministryId: {$in: ids}}` for Ministry grants, and the template merged with the scope condition for "own" permissions. Rules are built per request and never stored. Checks use `ability.can(action, subject('Type', row))`. List endpoints call `rulesToAST` + `createDrizzleInterpreter({schema})` and handle `null` → empty result. The same rules go to the web via `packRules`, where `@casl/react` hides actions. Permission and subject names stay typed `as const` literal unions owned by the package, and CASL never sees an untrusted object type.
