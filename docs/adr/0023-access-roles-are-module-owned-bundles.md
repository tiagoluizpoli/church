# Access Roles are Module-owned bundles in one grant store

Every permission belongs to a **Module**, and people are only ever granted **Access Roles**: bundles of permissions defined in code by the platform. Churches assign Access Roles and never invent them. Each Access Role is owned by one Module, which decides that it exists, its scope (the Church or one Ministry) and who may grant it. Other Modules may add their own permissions to it from their own folder, so the dependency still points paid → Core: Volunteer Scheduling adds "build this Ministry's schedule" to Core's Ministry Leader, and Kids will own Check-in Operator, which is granted directly. A Module's own roles and what it added to other roles count only while it is on; when it is off, the grants are kept. Grants add up. Automatic roles (Member, Volunteer, later Guardian) follow a fact and are derived on each request, never stored, while granted roles live in one grant table in the permission Supporting Module. Some permissions are **own** (own profile, own availability, own children), and a fact decides what "own" covers. The **Owner** is an Access Role with exactly one holder per Church. It holds every management permission of every Module that is on, while serving and own permissions come only with the automatic roles, and it changes hands only by transfer, after which the previous Owner becomes an Admin. A grant's only prerequisite is the Scoped Membership of its scope. CASL 7 expresses and evaluates the conditions in the gatekeeper, in the browser and as Drizzle filters, and `AuthorityService` stays the single, rules-only gatekeeper. Decided in [Owner, church roles and platform capabilities](https://github.com/tiagoluizpoli/church/issues/1304).

This supersedes two bullets of ADR-0009. "Church access is `member.role`": `member.role` is now a plain membership. "Leading stays on Ministry Membership": leading is now a Ministry-scope grant that still requires that Ministry Membership. The rest of ADR-0009 holds.

## Giving yourself a role and dropping your own

Amended by [Granting Access Roles and Ownership Transfer](https://github.com/tiagoluizpoli/church/issues/1544), on the owner's decision of 2026-12-18. It amends "Nobody changes their own roles except to drop them" in [#1304](https://github.com/tiagoluizpoli/church/issues/1304) and "you can't add roles to yourself" in [#1497](https://github.com/tiagoluizpoli/church/issues/1497), for Ministry Leader only.

- **Giving and taking away from someone else are one permission**, `core:access-roles.change`. Its record says whether the person is the caller (`isSelf`). The Owner and an Admin hold it for Administrador when the person isn't the caller, and for Ministry Leader always: making yourself Ministry Leader gives nothing an Owner or Admin doesn't already hold. Billing adds Financeiro for the Owner, when the person isn't the caller. Nobody gives themselves Administrador or Financeiro.
- **The conditions stay positive** (equality and `in`), so a role nobody lists for yourself is refused. That is the default for every role a later Module adds.
- **Dropping your own is a separate permission**, `core:own-access-roles.change`, held by the automatic Member role, where the person is the caller and the role is in a list of droppable roles. It is never accepted for giving a role. Holding it never lets a Member past the first 403 on somebody else's page.
- **Each Module lists its droppable roles from its own folder.** Core lists Administrador and Ministry Leader, Billing lists Financeiro, and Kids will list Check-in Operator. Owner is in no list: it changes hands only by transfer.

## Why CASL

For the server's checks alone, a hand-written check is as short and needs no
dependency. Written both ways, the leader's invitation limit and the own-record
rule agreed with the old `AuthorityService` on all 42,330 questions asked. CASL
is kept because the checks, the lists and the browser use the same rules: a list
turns them into SQL with `@ucast/sql`, and the browser reads them, finished, in
the capabilities answer.

## Considered options

- **Keep `admin` in Better Auth `member.role` and `leader` in `ministry_access_level`, and store only the new roles in a table.** Rejected: there would be two sources for "which roles does this person hold".
- **Better Auth access control.** Rejected: no conditions, nothing below the Church, multiple roles are not combined, and custom roles are stored per church.
- **Cerbos, Casbin, OpenFGA/SpiceDB.** Rejected: a separate service, no SQL filters, or copies of our facts ([comparison](https://github.com/tiagoluizpoli/church/blob/research/authz-library/docs/research/authz-library-comparison.md)).
- **A fully hand-written engine.** Kept as the fallback if CASL's Drizzle filter fails its first proof. The cost is writing every "own" rule twice.
- **Platform capabilities as rules outside the role catalog.** Rejected: one mechanism covers both, through automatic roles.
- **Roles that require other roles.** Deferred: no case needs one yet.
- **Bundles editable at runtime by the Platform Operator.** Deferred: one wrong edit would change every Church at once.

## Consequences

- The switch keeps intent. An authorization matrix test is written against today's `AuthorityService` first, and it must pass unchanged after the switch. The only intended differences are Owner, Finance, Admin no longer seeing bills, and no last-admin guard. Each one is its own change with its own test.
- Five migrations, run together, turn each `admin` into an Admin grant and each `leader` into a Ministry Leader grant, make each Church's earliest admin its Owner, and drop `ministry_access_level`. Admin and leader counts are checked before and after.
- A conditional permission is always checked against the actual record (`subject('Type', row)`), never against a bare type: CASL answers "at least one" for a bare type. A guard enforces this on write paths.
- Owner is expanded to the management permissions of the Modules that are on, never to CASL's `manage all`.
- `AuthorityService` reads each Module's state as a fact of the caller, read with the Church Membership, and a Module with no record for the Church is off: its permissions leave everyone's access, and its operations answer 403 `MODULE_OFF` ([#1549](https://github.com/tiagoluizpoli/church/issues/1549)).
