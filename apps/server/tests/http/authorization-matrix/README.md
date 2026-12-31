# Authorization matrix

Records, for every persona and every server operation, what the API answers
today: allowed or denied, with the exact status and error code (spec #1536).
It calls the real composition root over HTTP with real Better Auth sessions,
so it survives the Access Roles switch replacing the inside of
`AuthorityService`. A row changes only in a child whose spec names the change.

## Files

| File | Holds |
| --- | --- |
| `personas.ts` | The eleven personas and how each signs in |
| `world.ts` | The seeded graph and the app every group runs against |
| `rolled-back-case.ts` | The isolation each case runs inside |
| `matrix.ts` | The row format, `allowed`/`denied` and the runner |
| `seeded-targets.ts` | Lookups for targets by natural key (email, name) |
| `rows/<area>.rows.ts` | One row group per area |
| `coverage.ts` | The check that every OpenAPI operation has rows |
| `declared-operations.ts` | The check that every operation has one declaration |
| `asked-permissions.ts` | What each request asked, against its declaration |
| `<area>.matrix.http.test.ts` | Runs that group: `describeRowGroup(<area>Rows)` |

## Personas

`signedOut`, `noChurch`, `churchOwner`, `churchAdmin`, `ministryAdmin`,
`leader`, `member` and `volunteer` are the comparison harness's eight
(`comparison/inventory/personas.yaml` on `prototype/modules-comparison`),
signed in as the `development` recipe's Users with their Active Church
selected. `secondChurchAdmin` is Igreja Colheita's ChurchAdmin, calling from
her own Active Church. `staleMembership` is built by the matrix on top of the
seed: a ChurchAdmin of Igreja Semente who selected it and then lost the Church
Membership, so the session still names it. `financeOnly` is built the same
way: a plain Church Member of Igreja Semente who holds Financeiro and nothing
else (spec #1544). The recipe itself is unchanged.

## Row format

A row group lists operations; each operation lists one expectation per
persona, and the type refuses a missing persona:

```ts
{
  method: 'POST',
  route: '/api/v1/invitations/church/{invitationId}/revoke', // the OpenAPI path
  operationId: 'revokeChurchInvitation', // null for Better Auth's /api/auth/{*}
  variant: undefined, // tells apart operations on one route (Better Auth's path)
  target: "Renata Alves's pending admin invitation", // the fixed seeded target
  request: ({ invitationId }) => ({ params: { invitationId } }),
  expected: {
    signedOut: denied(401, 'UNAUTHORIZED'),
    churchOwner: allowed(204),
    // … every other persona
  },
}
```

- `allowed(status)` is a 2xx. `denied(status, code)` is anything else; `code`
  is the body's `error` (the API), else its `code` (Better Auth), else null.
- `request` returns `params` for the route's `{name}`s (`*` for Better Auth's),
  and `query`, a JSON `body` or a one-file multipart `file`.
- `arrange`, optional, writes rows through `@church/db`'s `db` inside the case's
  own transaction, for a call that needs something the seed doesn't have (a
  pending Ownership Transfer to cancel).
- The group's `targets(world)` finds the fixed targets once, after seeding,
  by natural key. Pick targets an allowed persona can act on without a
  business-rule refusal (for example a Volunteer on no schedule), so an
  allowed row records the success, not a 409.

## Isolation

Each file seeds its own copy of the graph `bun run db:reseed:dev` loads
(truncate, the `development` recipe and its upcoming Cycle, anchored on today
in the Church Timezone) and signs the personas in once. Every case then runs
inside one Postgres transaction that is rolled back afterwards: the app's own
transactions become savepoints, and its writes outside a transaction run under
a savepoint of their own (`rolled-back-case.ts`). Each case calls from its own
client address, so per-IP rate limits never carry over. Cases run in random
order (`describe` with `shuffle: true`), so a leak between cases fails the run.

## Scheduling off

Every case runs a second time with Igreja Semente's Volunteer Scheduling off
(spec #1549), written in the case's own rolled-back transaction
(`scheduling-off.ts`); the rows themselves are not repeated. A Scheduling
operation (one `scheduling-operations.ts` declares) then answers 403
`MODULE_OFF` to the seven members of Igreja Semente, whatever their role:
`churchOwner`, `churchAdmin`, `ministryAdmin`, `leader`, `member`, `volunteer`
and `financeOnly`. `signedOut`, `noChurch`, `staleMembership` and
`secondChurchAdmin`, whose Church has it on, answer as the row says, and so
does every Core row for everyone. A parked route, which answers even the
signed out with Fastify's own 404, is not served and answers as its row. A
Module that is off refuses before its permission is asked, so those cases skip
the declared-permission check.

## Scheduling locked

Every case runs a third time with Igreja Semente's Volunteer Scheduling locked
(spec #1552): on, and read-only, written in the case's own rolled-back
transaction (`scheduling-locked.ts`). A Scheduling operation whose declared
permission is a `change` then answers 403 `MODULE_LOCKED` to the same seven
members; a `read`, and every Core row, answers as its row says, and so do the
four personas outside Igreja Semente and a parked route. A locked Module's
change refuses before its permission is asked, so those cases skip the
declared-permission check. `LOCKED_EXCEPTIONS` names each operation that
answers otherwise, with why: `openCycle`, which Scheduling's `guardOpen`
refuses with 403 `MODULE_LOCKED` to whoever may open; `archiveMinistryRole`
and `archiveSector`, whose held Role and Sector sit in a Configuração padrão,
so their in-use 409 answers `SCHEDULING_READ_ONLY`.

## Coverage

`coverage.test.ts` builds the OpenAPI document as `export:openapi` does
(`src/scripts/openapi-app.ts`, parked routes included), loads every
`rows/*.rows.ts` group and fails naming each operation without a full set of
persona rows, each row missing a persona, and each row naming no operation of
the document or another operationId. Better Auth's paths are rows on the
document's one `/api/auth/{*}` operation per method, told apart by `variant`:
any of them may have rows, none is required. A new operation therefore fails
the check until its row group lists it.

## Declared permissions

Each Module declares, per `operationId`, the permission an operation asks for or
why it needs none (`<module>/domain/permissions/<module>-operations.ts`).
`declared-operations.test.ts` compares the declarations with the whole OpenAPI
document: one line per operation, none for an operation that is gone, and no
permission left unused. A permission that waits for its first operation is named
in the test's `NOT_YET_USED` with the reason, and fails there once one uses it.

The declaration must also be true. The runner watches the catalog the
composition root injects and checks every row:

- an operation with a permission asks it for each of the seven personas with an
  Active Church, so none passes because no request reached the check;
- `signedOut`, `noChurch` and `staleMembership` are refused before anything is
  asked, so they ask nothing;
- an operation declared to need no permission asks nothing;
- an operation nobody declared fails.

## Adding a row group

1. Add `rows/<area>.rows.ts` exporting `defineRowGroup({ name, targets,
   operations })`. Import shared code as `@/tests/http/authorization-matrix/…`.
2. Add `<area>.matrix.http.test.ts` calling `describeRowGroup(<area>Rows)`.
3. Fill `expected` with today's answers. To see them, run the package script
   with a record file; the assertions still run, and each observed result is
   appended as a JSON line:

   ```sh
   cd apps/server
   AUTHORIZATION_MATRIX_RECORD=/tmp/matrix.jsonl \
     bun run test:integration -- tests/http/authorization-matrix/<area>.matrix.http.test.ts
   ```

4. Run it from the root as usual:
   `bunx turbo -F @church/server test:integration --only -- tests/http/authorization-matrix/`.
