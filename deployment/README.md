# Deployed application

Church runs in three deployed environments: development on the homelab,
staging and production on the VPS. Each one is a Dokploy Compose application
built from [compose.yml](compose.yml) and the same two images. Local and
worktree development does not use anything here. It keeps the root
`docker-compose.yml`, `bun run dev` and the generated `.env.local` URLs and
ports.

## Images

| Image | Dockerfile | Contents |
| --- | --- | --- |
| server | [server.Dockerfile](server.Dockerfile) | the API (`start:deployment`), the migration command and the operator database command |
| web | [web.Dockerfile](web.Dockerfile) | the static frontend on Caddy, port 8080, which proxies `/api/` to `server:3000` ([Caddyfile](Caddyfile)) |

Build both from the repository root at the commit being deployed:

```sh
docker build -f deployment/server.Dockerfile --build-arg APP_REVISION="$(git rev-parse HEAD)" -t <registry>/church-server .
docker build -f deployment/web.Dockerfile --build-arg APP_REVISION="$(git rev-parse HEAD)" \
  --secret id=SENTRY_URL,env=SENTRY_URL --secret id=SENTRY_ORG,env=SENTRY_ORG \
  --secret id=SENTRY_PROJECT,env=SENTRY_PROJECT --secret id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN \
  -t <registry>/church-web .
```

The deployment workflows build and push them for you; see
[docs/operations/deployments.md](../docs/operations/deployments.md) for the
develop pipeline, its checks and the deployment runbook.

`APP_REVISION` is the only required build argument, and the build fails without it. The web image also takes three optional Google Maps build arguments per environment: `GOOGLE_MAPS_BROWSER_KEY` (referrer-restricted; the address search and pin map in Church Settings), `GOOGLE_MAPS_MAP_ID` (the Map ID the pin map's Advanced Markers need; set it whenever the browser key is set) and `GOOGLE_MAPS_EMBED_KEY` (Maps Embed API only; the Public Church Profile map). Without them those are hidden: CEP lookup and manual entry still work, and the public page shows its addresses and directions links without a map.
The web build takes the error tracker settings as optional build secrets
(`tooling/deployment/.env.schema`): it uploads the web source maps under the
revision and deletes them before the served stage, so no `.map` is ever
served, and it fails if the upload fails (#929). Without any of them it
skips the upload with a warning (crash stacks stay minified); with only some
of them it fails. Repository variables
`SENTRY_URL`, `SENTRY_ORG`, `SENTRY_PROJECT` and the secret
`SENTRY_AUTH_TOKEN` supply them in the workflows.
`bun install --frozen-lockfile` pins the dependencies, and the base images
are pinned to versions. `.dockerignore` keeps every `.env*` value file out of
the build context. Only the Varlock `.env.schema` contracts go in. Each
deployment selects images by immutable digest (`image@sha256:…`). Staging and
production run the same digests.

## Runtime inputs

Each environment's Dokploy Compose environment supplies these values. Compose
refuses to start when a required one is missing. The server validates them
again at startup through Varlock (`CHURCH_EXEC_PURPOSE=deployment`) and the Zod
contract in `packages/env/src/server.ts`.

| Variable | Required | Meaning |
| --- | --- | --- |
| `SERVER_IMAGE` | yes | server image digest |
| `WEB_IMAGE` | yes | web image digest |
| `CHURCH_ENVIRONMENT` | yes | `development`, `staging` or `production`; selects email delivery |
| `DATABASE_URL` | yes, secret | `postgresql://church_<environment>:<password>@<host>:5432/church_<environment>` |
| `BETTER_AUTH_SECRET` | yes, secret | at least 32 characters, different in every environment |
| `PUBLIC_ORIGIN` | yes | the environment's public origin, e.g. `https://staging.example.org`; it becomes `BETTER_AUTH_URL` and `CORS_ORIGIN` |
| `RESEND_API_KEY` | yes, secret | Resend key for outgoing email |
| `RESEND_FROM_EMAIL` | yes | sender, e.g. `Church <noreply@example.org>` |
| `S3_ENDPOINT` | yes | the VPS RustFS S3 endpoint (#976); copied with the next four from Dokploy `Shared/rustfs` `CHURCH_<ENV>_S3_*`, never the homelab backup RustFS |
| `S3_REGION` | no | default `us-east-1` |
| `S3_BUCKET` | yes | `church-<environment>` |
| `S3_ACCESS_KEY_ID` | yes, secret | key scoped to the environment's bucket |
| `S3_SECRET_ACCESS_KEY` | yes, secret | its secret |
| `STORAGE_PUBLIC_URL` | yes | anonymous base of the bucket's `public/` objects, e.g. `https://storage.lunalabs.com.br/church-production`; the database stores keys, never URLs |
| `LOG_LEVEL` | no | `fatal`, `error`, `warn`, `info` (default), `debug` or `trace` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | no | OTLP/HTTP base URL of the tracing backend, e.g. `http://<tempo>:4318`; unset, no traces are exported |
| `TRACE_SAMPLE_RATE` | no | share of new traces kept, `0` to `1` (default `1`); an incoming `traceparent`'s decision wins |
| `SENTRY_DSN` | no | error tracker (GlitchTip) DSN, reachable over the tailnet; unset, no error is reported and the browser tunnel `/api/error-reports` answers 204 |
| `ERROR_REPORTING_ENABLED` | no | `false` turns error reporting off even with `SENTRY_DSN` set (default `true`) |
| `UNDO_WINDOW_SECONDS` | no | the undo window ("Desfazer") in whole seconds (default `10`): how long a reversible change can be taken back while its Notifications wait; a malformed value fails startup, and a restart applies a change |
| `BILLING_PROVIDER` | yes | who takes payments: `fake` on development, modules and staging, `off` on production; `asaas` arrives at the launch gate. Never inferred from a key; the server refuses to start without it, and production refuses `fake`. Before changing it, read [billing-switch.md](../docs/operations/billing-switch.md): one start with `off` opens every Lock |
| `ASAAS_API_KEY` | no | Asaas's API key, required at startup only with `BILLING_PROVIDER=asaas`; only in Dokploy, never in the repo. Asaas keys start with `$aact_hmlg_` and Compose expands `$`, so the value goes in single quotes: `ASAAS_API_KEY='$aact_hmlg_…'` |
| `ASAAS_WEBHOOK_TOKEN` | no | the token Asaas sends back as `asaas-access-token` on every webhook, required at startup only with `BILLING_PROVIDER=asaas`; only in Dokploy, never in the repo. Put it in single quotes like `ASAAS_API_KEY` if it holds a `$` |
| `DATABASE_NETWORK` | no | Docker network that reaches the host's PostgreSQL (default `dokploy-network`) |

The images set `NODE_ENV=production` for every environment, so debug
endpoints stay off and API docs are not served. `CHURCH_ENVIRONMENT`, not
`NODE_ENV`, tells the environments apart. Production always sends through
Resend. Development and staging deploy with
`-f compose.yml -f compose.mailpit.yml` and route email by the database
setting described in
[docs/deployment/email-delivery.md](../docs/deployment/email-delivery.md).

## Tracing

`start:deployment` runs the server from source with
`bun --preload ./src/main/instrumentation.ts`, which starts OpenTelemetry
before `pg` and `fastify` load ([ADR 0015](../docs/adr/0015-self-hosted-observability-on-the-homelab.md)).
`tests/http/tracing.http.test.ts` fails if request or SQL spans stop appearing
under Bun.

- If production ever runs the bundle (`build`/`compile`) instead, `pg` and
  `fastify` must stay external to it, or their instrumentation sees no module
  load and records nothing.
- If a Bun upgrade breaks the spans and pinning Bun is not enough, the
  fallback is running the server on Node with the same preload
  (`node --import tsx/esm --import ./src/main/instrumentation.ts src/main/server.ts`).

## Local versus deployed

| Concern | Local / worktree / tests | Deployed |
| --- | --- | --- |
| API URL in the browser | explicit `VITE_SERVER_URL` (absolute, per worktree port) | `VITE_SERVER_URL=/`: same origin, relative `/api` |
| Auth client | `baseURL` = `VITE_SERVER_URL` | no `baseURL`: Better Auth uses the page origin plus `/api/auth` |
| CORS / auth origin | web origin and server URL from `.env.local` | both `PUBLIC_ORIGIN`; requests arrive same-origin through Caddy |
| Cookies | `SameSite=Lax`, not `Secure`, over plain HTTP | `Secure` with `SameSite=None` when `PUBLIC_ORIGIN` is `https://` |
| Configuration | Varlock schemas plus generated `.env.local` | Varlock schemas plus the process environment; no value files |
| Database | `church_<worktree>_*` on the shared local instance | `church_<environment>` on the host's shared instance |
| Unit and E2E email | capture | not applicable |

## Topology

- `migrate` runs the read-only migration preflights, then the pending
  migrations once, and exits. `server` starts only
  after it succeeds. Compose has replaced the previous containers by then. When
  a migration fails and it is certain that nothing was applied, the rollout
  puts the previous version back; otherwise the site stays down
  ([what to do](../docs/operations/deployments.md#after-a-failed-migration)).
- `server` is not routed publicly. Its healthcheck calls `/api/health`.
- `web` routes a slug-shaped single root segment that is not an app route
  (`/{slug}`, see [Caddyfile](Caddyfile)) to the server, which reads
  `index.html` back from `web` through its `church-web` alias
  (`WEB_INTERNAL_URL`, default `http://church-web:8080`) and answers it with
  the Church's meta tags, a 301 for an old slug or a 404.
- `server` trusts two proxy hops in `X-Forwarded-For` (`TRUST_PROXY_HOPS: 2`:
  Dokploy's Traefik, then the web's Caddy), so `request.ip`, which keys the
  public and redemption rate limits, is the visitor and not a proxy. Change it
  only when the proxy chain changes; a higher number lets visitors spoof it.
- `web` is the only public service. Its healthcheck reads `/revision.txt`, and
  it starts once `server` is healthy.
- `migrate` and `server` join `DATABASE_NETWORK` to reach PostgreSQL. `web`
  joins only the project's own network. Dokploy must therefore run the
  application with **Isolated Deployment** enabled, so that Traefik can reach
  `web`, and the domain must route to service `web`, port `8080`. Do not
  attach `web` to the shared network: staging and production both have a
  `server` service on the VPS, and on a shared network that name could resolve
  to the other environment.
- Before infrastructure setup, confirm on the installed Dokploy version that
  Isolated Deployment and the external network behave as described.

Startup never seeds, provisions a Church or creates users. It keeps all data.
Migrations only change the schema. A migration with its own preflight, such as
`0028` in `docs/agents/backend.md`, has it run by `migrate` while that
migration is pending (`packages/db/src/deployment-preflight.ts`). A failed
preflight stops the deployment before any migration runs, and the rollout puts
the previous version back.
While the Access Roles migrations run, nothing of the previous version may run;
a deployment takes care of that
([deployments](../docs/operations/deployments.md#the-access-roles-migrations-0104-to-0108)).

## Readiness

| Check | Healthy | Unhealthy |
| --- | --- | --- |
| `GET <origin>/revision.txt` | the frontend's `APP_REVISION` | a different revision means the frontend is stale |
| `GET <origin>/api/health` | `200 {"status":"ok","database":"ok","revision":"<sha>"}` | `503 {"status":"unavailable","database":"unavailable","revision":"<sha>"}` when the database does not answer; a different `revision` means the API is stale; `502` when the server is down |

The responses contain no hostnames, users or error details. The server log
has the cause.

## Environment databases

Each host runs one PostgreSQL instance: the homelab for development, the VPS
for staging and production. Each environment has its own role and database,
both named `church_<environment>`. The role owns only its database and has no
superuser, `CREATEDB`, `CREATEROLE`, replication or role memberships. Its
database revokes `CONNECT` from `PUBLIC`, so no other environment's role can
connect to it.

Run this once per environment on that environment's host, and again to rotate
the password. Reruns keep the data:

```sh
docker run --rm --network <database network> \
  -e POSTGRES_ADMIN_URL='postgresql://<admin>:<password>@<postgres host>:5432/postgres' \
  -e ENVIRONMENT_DATABASE_PASSWORD='<new environment password>' \
  <server image> bun run --cwd /app/packages/db db:provision:environment staging
```

Then set that environment's `DATABASE_URL` in Dokploy to the role and
password. The administrator URL is used only for this command and is never
stored in an application environment.

## Platform Operator and first Church

Nothing in a deployment creates users, a Platform Operator or a Church. An
operator runs two explicit commands inside the environment's running `server`
container (it already has that environment's `DATABASE_URL` and
`CHURCH_ENVIRONMENT`):

```sh
docker compose exec server bun run operator setup-identity --environment staging
docker compose exec server bun run operator provision-church --environment staging \
  --name '<Church name>' --slug '<slug>' --admin-email '<admin email>' \
  --base-url 'https://<environment origin>' --reason '<why>'
```

- `--environment` is required and must be `development`, `modules`,
  `staging` or `production` **and** equal the container's
  `CHURCH_ENVIRONMENT`, and the live connection must be database and role
  `church_<environment>`. `modules` runs as `development` on `church_modules`
  ([the modules target](../docs/operations/environment-reset.md#the-modules-target)).
  Any other value, including `local`, or a `DATABASE_URL` reaching another
  environment, is refused before a write.
- `--timezone '<IANA name>'` sets the Church Timezone, which decides the days
  its events, months and Bills start on. Left out, it is `America/Sao_Paulo`; a
  name that doesn't exist is refused. Check it: no screen or command changes it
  later.
- Every command refuses a flag it doesn't know, naming it, and changes nothing.
- `setup-identity` is idempotent. It creates the Platform Operator User with
  no credentials, password or Church Membership. `provision-church`,
  `set-price`, `announce-terms`, `grant-courtesy`, `end-courtesy`, `waive`,
  `issue-invoice`, `cancel-invoice` and `reassign-owner` refuse until it has run.
- `--reason` is required on every changing command (`provision-church`,
  `set-price`, `announce-terms`, `grant-courtesy`, `end-courtesy`, `waive`,
  `issue-invoice`, `cancel-invoice`, `reassign-owner`): at most 500 characters,
  kept for good in the Operator Action log with who, when and what. Never write
  a name, CPF, CNPJ or contact in it ([runbook](../docs/operations/billing-operator.md)).
- `operator billing-status --environment <env>` prints one row per Church and
  writes nothing ([runbook](../docs/operations/billing-operator.md#billing-status)).
- `operator issue-invoice` and `operator cancel-invoice` ask for a Bill's
  Service Invoice or its cancellation; their flags are in the
  [runbook](../docs/operations/billing-operator.md#the-two-commands).
- `operator reassign-owner` gives a Church a new Owner when its Owner is gone
  for good ([runbook](../docs/operations/ownership-transfer.md#when-the-owner-is-gone-for-good)).
- `provision-church` reuses Church provisioning: one Church and one pending
  ChurchAdmin invitation. Nobody is created with a password; the invited admin
  redeems the printed `/invitations/church/<id>` link through normal
  onboarding (email verification code, own password) and can then invite
  others.
- The printed redemption link is a bearer secret for that admin: send it only
  to the admin's address or channel, never to a ticket or chat, and do not keep
  command output in shared logs. A wrong admin email is fixed by repairing the
  invitation, not by editing the database.

### After a clean reset

Development and staging can be reset to a clean installation or to demo data
with `bun run environment:reset`; see
[docs/operations/environment-reset.md](../docs/operations/environment-reset.md).
A clean-installation reset removes users, Churches, sessions, pending emails
and captured messages, and keeps operator configuration
(`runtime_configuration`, e.g. `email_delivery_mode`). Run both commands again
afterwards: `setup-identity`, then `provision-church` for each Church. The
only operator configuration they need is the environment's existing
`DATABASE_URL`, `CHURCH_ENVIRONMENT` and the public origin for `--base-url`.
