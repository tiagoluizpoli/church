# Observability stack

Where errors, logs and traces go, and how to find them.
Decisions: [ADR 0015](../adr/0015-self-hosted-observability-on-the-homelab.md)
(stack), [ADR 0014](../adr/0014-observability-sends-ids-never-personal-data.md)
(privacy). Alert channels and the outside watchdog are in
[alerting.md](alerting.md).

The stack runs on the homelab in the Dokploy compose **observability**
(products project), pasted raw from
[deployment/observability/homelab.compose.yml](../../deployment/observability/homelab.compose.yml).
Every config file is inline in that compose. The VPS runs only the log
shipper, in its own **observability** compose
([deployment/observability/compose.yml](../../deployment/observability/compose.yml)).
After changing either file, paste it into its Dokploy compose and deploy.

| Piece | URL (tailnet only) | What it holds |
| --- | --- | --- |
| Grafana | `http://100.82.30.95:3300` | searches logs (Loki) and traces (Tempo), runs alert rules |
| GlitchTip | `http://100.82.30.95:8300` | error events grouped into issues, organization `church` |
| Loki | `http://100.82.30.95:3100` | log push and query API, no UI |
| Tempo | `http://100.82.30.95:4318` | OTLP/HTTP trace intake, queried through Grafana |
| Alloy (homelab) | none | ships the homelab's church containers to Loki |
| Alloy (VPS) | `http://100.119.105.21:12345` | ships staging and production to Loki; its UI shows component health |

Every port binds the homelab's tailnet address (`TAILNET_IP`) and nothing
else, so the LAN and the internet can't reach the stack. Loki and Tempo have
no login. Only tailnet devices can reach them.

## Secrets

All of these live in the homelab compose's Dokploy environment. Copy the
logins to the password manager. None of them go in this repository.

- `GRAFANA_ADMIN_PASSWORD`: Grafana user `admin`.
- `GLITCHTIP_ADMIN_PASSWORD`: the GlitchTip superuser, whose login is the
  maintainer's email.
- `GLITCHTIP_SECRET_KEY` and `GLITCHTIP_DATABASE_URL`: the database is
  `glitchtip` on `pg-shared-db`, with its own role `glitchtip`.
- `OBSERVABILITY_S3_*`: the homelab RustFS user `observability-…`. Its policy
  `observability-rw` covers only the buckets `observability-loki` and
  `observability-tempo`.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `NTFY_ALERTS_AUTH`: Grafana's
  alert contact point ([alerting.md](alerting.md#alert-rules)).

There is also a GlitchTip API token labelled *church-ops*, owned by the
superuser. Use it for scripted setup such as alert rules
(`Authorization: Bearer <token>`). Revoke and remint it in GlitchTip under
Profile → Auth Tokens.

## Error tracking (GlitchTip)

- GlitchTip 7 runs as one process (`SERVER_ROLE=all_in_one`). Postgres is its
  queue and cache, so it needs no Valkey. Sign-up and creating new
  organizations are off.
- There is one project per environment: `church-development`,
  `church-staging` and `church-production`. The server reads its project's DSN
  from `SENTRY_DSN` in the environment's Dokploy compose, together with
  `OTEL_EXPORTER_OTLP_ENDPOINT=http://100.82.30.95:4318`
  ([deployment/README.md](../../deployment/README.md#runtime-inputs)). Read a
  DSN in GlitchTip under Project → Settings → Client Keys.
  - Development and staging are set.
  - Production gets its DSN when its compose is created.
- Each event carries `environment`, `release` (the revision) and `trace_id`.
  The trace id is the request id and the user's reference code.
- `pg-shared-db` runs with `max_locks_per_transaction=64`. GlitchTip's sample
  setup uses 512 for its partitioned tables. If GlitchTip logs
  `out of shared memory`, raise it on `pg-shared-db` and restart the database.

## Logs (Loki, through Alloy)

- Alloy ships only containers labelled `church.environment`.
  [deployment/compose.yml](../../deployment/compose.yml) puts that label on
  `migrate` and `server`. `web` and Mailpit are never shipped.
- Each stream has the labels `environment`, `service` and `revision`. The
  revision comes from the server image's `church.revision` label, which
  `deployment/server.Dockerfile` sets from `APP_REVISION`.
- Each line also carries `reqId` (the trace id) as structured metadata.
- Alloy keeps a disk WAL. It holds lines while Loki is unreachable and
  delivers them once Loki is back. This was tested by stopping Loki for
  45 seconds. The WAL is an experimental Alloy feature, so Alloy runs with
  `--stability.level=experimental`.
- Staging and production reach Loki and Tempo over Tailscale. Shipping and
  traces work from the VPS without any extra ACL grant (verified on
  2026-11-30).

Search in Grafana → Explore → Loki:

```logql
{environment="production"} | reqId="<32-hex request id>"
{environment="staging", service="server"} |= "<first 8 characters of a reference code>"
{environment="development"} | json | level >= 50
```

A request-id match shows a **View trace** link that opens the trace in Tempo.
From a trace span, *Logs for this span* searches Loki for the same id.

## Retention

| Data | Production, staging | Development | Where it is set |
| --- | --- | --- | --- |
| Logs (Loki) | 30 days | 7 days | `limits_config.retention_period` and `retention_stream` |
| Error events (GlitchTip) | 30 days | 30 days | `GLITCHTIP_RETENTION_DAYS` |
| Traces (Tempo) | 7 days | 7 days | `block_retention` |

GlitchTip retention applies to the whole instance, so it can't keep
development for 30 days and the other environments for 90. ADR 0014 says a
tool that can't match a number is set lower, never higher, so every
environment keeps 30 days. To keep 90 days in production and staging, run a
second GlitchTip for development. Tempo also has a single retention setting.
Traces hold the same data as logs, so they keep the shortest log retention.

## Capacity

Each service has a memory limit: GlitchTip 768 MB, Loki 512 MB, Tempo
512 MB, Grafana 512 MB and Alloy 256 MB. Measured on the homelab (8 cores,
14.85 GiB):

| When | Load (1 min) | Memory in use | Disk free |
| --- | --- | --- | --- |
| 2026-11-30, before the stack | 0.38 | 34% (10.0 GiB available) | 130 GB |
| 2026-11-30, stack and alert rules running | 0.77 (CPU 92% idle) | 38% (9.3 GiB available) | 126 GB |

Keep both under 80%. When the stack moves to its own VPS (ADR 0015), budget
about 0.7 GB of memory at idle (the five services together) and 2.5 GB at the limits.

## After a homelab reboot or outage

- The ports bind the tailnet address, so Docker can start the containers only
  after Tailscale is up. If a service isn't listening (`ss -ltn | grep
  100.82.30.95`), redeploy the compose in Dokploy.
- While the homelab is down, the VPS Alloy buffers logs in its WAL and
  delivers them later. Error events and traces sent during the outage are
  lost. Uptime Kuma still reports downtime.

## Check it works

```sh
curl -s http://100.82.30.95:3100/ready                 # Loki: ready
curl -s http://100.82.30.95:3300/api/health            # Grafana: database ok
curl -s http://100.119.105.21:12345/-/ready            # VPS Alloy: ready
rid=$(curl -sD - -o /dev/null https://church-staging.lunalabs.com.br/api/health \
  | awk 'tolower($1)=="x-request-id:"{print $2}' | tr -d '\r')
curl -sG http://100.82.30.95:3100/loki/api/v1/query_range \
  --data-urlencode "query={environment=\"staging\"} | reqId=\"$rid\"" \
  --data-urlencode since=10m | jq '.data.result | length'   # 1 once shipped
```
