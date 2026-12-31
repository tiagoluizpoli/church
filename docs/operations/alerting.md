# Alerting

Where alerts go and what watches the deployed environments from outside.
Decisions: [ADR 0015](../adr/0015-self-hosted-observability-on-the-homelab.md).
Every alert reaches the maintainer's phone twice: through Telegram and
through ntfy. Only production alerts. Staging is watched for downtime only.

Everything here runs on the VPS, in the Dokploy compose **observability**
(Products project), built from
[deployment/observability/compose.yml](../../deployment/observability/compose.yml).
The error tracker, logs and Grafana live on the homelab
([observability.md](observability.md)). Their alert
rules are [#923](https://github.com/tiagoluizpoli/church/issues/923).

| Piece | Where | Reached from |
| --- | --- | --- |
| ntfy | `https://ntfy.lunalabs.com.br` | public, login required |
| Uptime Kuma | `http://100.119.105.21:3002` | tailnet only |
| GlitchTip → Telegram relay | n8n workflow *Church alerts: GlitchTip to Telegram* | public webhook with a secret path |
| Telegram bot | `@lunalabs_n8n_bot`, posting to the group *church-updates* | Telegram |

Secrets (the ntfy logins and token, the Telegram bot token, the webhook path)
are kept in the password manager, in Dokploy and in n8n credentials. They never
go in this repository.

## ntfy

- Default access is `deny-all`. Users, ACL and tokens are declared in the
  Dokploy environment (`NTFY_AUTH_USERS`, `NTFY_AUTH_ACCESS`,
  `NTFY_AUTH_TOKENS`) and applied at every start. Values are single-quoted:
  bcrypt hashes contain `$`, and `$$` escaping crash-loops the container.
- Users: `tiago` (admin; the phone and web app log in with it) and `alerts`
  (write-only on `alerts-*`). Alert sources publish with the `alerts`
  user's token, never with a password.
- Topics, one per severity: `alerts-critical` (down, new error, spike) and
  `alerts-warning`.
- Phone: the ntfy Android app, server `https://ntfy.lunalabs.com.br`, logged in
  as `tiago`, subscribed to both topics. It gets messages straight from our
  server (no `upstream-base-url`, no ntfy.sh relay).

Rotate a password: `docker run --rm -it binwiederhier/ntfy user hash`, replace
the hash in `NTFY_AUTH_USERS`, redeploy. Rotate the token: generate a new
`tk_` + 29 lowercase alphanumerics (`ntfy token generate`), replace it in
`NTFY_AUTH_TOKENS`, redeploy, and update every publisher (Uptime Kuma,
GlitchTip, Grafana).

Test:

```sh
curl -H "Authorization: Bearer $NTFY_TOKEN" -H "Title: test" -d "hello" \
  https://ntfy.lunalabs.com.br/alerts-critical
```

## Telegram and the n8n relay

GlitchTip has no Telegram integration. Its *webhook* alert recipient posts a
Slack-style payload (`text` plus `attachments` with title, link and fields) to
the n8n workflow, which sends one Telegram message per alert. The webhook URL
must be the public `https://n8n.lunalabs.com.br/webhook/<secret path>`:
GlitchTip refuses webhook URLs that resolve to private addresses.

The bot token is the n8n credential *Church alerts bot*. The chat id of
*church-updates* is in the workflow's Telegram node. To find a chat id, send a
message in the chat and read `https://api.telegram.org/bot<token>/getUpdates`. Uptime Kuma (and later Grafana) talk to Telegram
directly with the same bot token and chat id.

Test the relay:

```sh
curl -H 'content-type: application/json' \
  -d '{"text":"GlitchTip Alert","attachments":[{"title":"Test issue","text":"relay test","title_link":"https://example.invalid","fields":[{"title":"Environment","value":"production"}]}]}' \
  https://n8n.lunalabs.com.br/webhook/<secret path>
```

## Uptime Kuma

The outside watchdog. It keeps reporting downtime when the homelab, and with
it the rest of the observability stack, is offline.

- UI over the tailnet only, port `3002`. Kuma uses host networking and listens
  on the VPS tailnet address only (`UPTIME_KUMA_HOST`). A published Docker port
  would not work: on the VPS, iptables `FORWARD` drops tailnet traffic to new
  compose networks (ufw is inactive there, so ufw rules change nothing).
- Admin login: user `tiago`, password in the password manager. Storage is SQLite
  in the `uptime-kuma-data` volume.
- Notifications: *Telegram* (bot token, chat id) and *ntfy*
  (`https://ntfy.lunalabs.com.br`, topic `alerts-critical`, the `alerts`
  token), both applied to every monitor.

| Monitor | Check | Notes |
| --- | --- | --- |
| church staging | `https://church-staging.lunalabs.com.br/api/health`, keyword `"status":"ok"` | |
| church production | `https://church.lunalabs.com.br/api/health`, keyword `"status":"ok"` | paused until production is deployed |
| n8n | `https://n8n.lunalabs.com.br/healthz` | the Telegram relay |
| ntfy | `https://ntfy.lunalabs.com.br/v1/health` | |
| homelab Grafana | `http://100.82.30.95:3300/api/health`, keyword `"database":"ok"` | the observability stack ([observability.md](observability.md)) |

Checks run every 60 s and alert after 3 failures, then repeat at most every
hour while down, so an outage sends one alert per monitor, not one per check.

Test: stop the staging compose in Dokploy. A *down* alert arrives on both
channels within about 3 minutes. Start it again, and an *up* alert follows.

## Alert rules

Only production raises alerts. Each alert reaches Telegram and the ntfy topic
`alerts-critical`.

### Error tracker (GlitchTip)

The rules live in the `church-production` project under Alerts, and are
filtered to the `production` environment. Each rule has two recipients:

- the built-in *ntfy* recipient, with
  `https://ntfy.lunalabs.com.br/alerts-critical?auth=<token param>`;
- a *webhook* recipient pointing at the n8n relay.

The `auth` parameter is the `alerts` token written as
`base64("Bearer <token>")` with the `=` padding removed. GlitchTip's ntfy
recipient can't send an `Authorization` header.

| Rule | Fires when |
| --- | --- |
| New production error | an issue gets its first event (1 event in 1 minute) |
| Production error spike | one issue gets 25 events within 5 minutes |

GlitchTip notifies each rule at most once per issue, ever. A new error type
sends one alert, a spike on it sends one more, and further events send
nothing. A recurring problem therefore shows up as a new alert only when it
creates a new issue. Watch the issue list for the rest.

### Logs (Grafana)

These rules are provisioned from
[homelab.compose.yml](../../deployment/observability/homelab.compose.yml)
(`grafana-alerting`), in the Grafana folder *Church*. They send to the contact
point `church-alerts`, which has two integrations:

- *Telegram*, using the bot token and chat id from the Dokploy environment;
- a *webhook* to ntfy with `?template=grafana` and the same `auth` parameter.

| Rule | Fires when |
| --- | --- |
| Production error-log spike | more than 10 server lines at level `error` or above (pino `level >= 50`) in 5 minutes |
| Production outbox drain failing | any server line at level `error` (pino `level >= 50`) saying `[OutboxPoller] drain tick failed` in 10 minutes |
| Production timed work failing | any server line at level `error` (pino `level >= 50`) containing `[TimedWork]` in 75 minutes |

The poller writes that line through the server's pino logger, so it also
counts toward the error-log spike.

The Timed work rule matches two lines. A job writes
`[TimedWork] job <name> failed <n> times in a row: <error name>` at its 5th
failure in a row and at each later one, until a success. The loop writes
`[TimedWork] tick failed: <error name>` when a tick fails. Both carry the
error's name, never its message. The window is 75 minutes because a failing
job waits up to 60 minutes between tries and a try runs up to 10, so a shorter
window would fire and clear between two failures. For the same reason its
*resolved* message comes up to 75 minutes after the last failure. Merging the rule doesn't make it live: the
owner pastes `homelab.compose.yml` into the Dokploy compose **observability**
(homelab, products project) and deploys it, at the landing.

Undeliverable outbox messages reach GlitchTip as `OutboxDeliveryFailedError`
and alert there. A Timed work job's 5th failure in a row reaches it once as
`TimedJobFailedError`, tagged `timed_job` (the job's name) and
`timed_job_error` (the error's name). GlitchTip alerts once per issue, ever,
so the Grafana rule above is what tells the owner again months later.

Service Invoice reports (`InvoiceReportError`, from `billing.issue-invoices` and
`billing.check-invoices`) are the exception: each run's report is an issue of
its own, so each one alerts. What the daily check repeats until solved (late
invoices, unknown ones, Bills with two live ones) has one issue a day for each
kind: it alerts every day, and a retry on the same São Paulo day adds to that
day's issue without a new alert. The issue's `billing_invoices` context names
the Bills.

Alerts are grouped by rule name and repeat at most every 4 hours while they
fire, so an outage sends one alert and one *resolved* message per rule.

Test (2026-11-30): the alert test sent synthetic production events and log
lines.

- One new issue sent one alert, then 30 events sent one spike alert, on both
  channels.
- 15 error lines sent one Grafana alert on each channel.

The test issue (`AlertPipelineTestError`) and the test lines (revision
`alert-test`) are left in place. Delete the issue in GlitchTip when you like.
