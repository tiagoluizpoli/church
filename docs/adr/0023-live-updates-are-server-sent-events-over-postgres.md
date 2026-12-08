# Live updates are Server-Sent Events over Postgres, not NATS

Pages that must be fresher than polling (Kids Room lists and Calls, Broadcast Destinations) get **live updates** through one seam. The server holds a Server-Sent Events stream for each open page, and server instances tell each other that something changed through Postgres `LISTEN/NOTIFY`, which fires only when the transaction commits. A live message names only a topic and an id ("Room 3 changed"). The page then refetches through its normal endpoint, so the visibility rules (ADR-0020) stay in that one place and the stream never carries data. Polling stays on as the fallback when the stream drops. Decided in [Service-day plumbing](https://github.com/tiagoluizpoli/church/issues/1370).

## Considered options

- **NATS, with key-value watches for live items** (the owner's suggestion). Rejected for now. Its hardware cost is small, but browsers should not hold NATS credentials (that would need per-user auth tied to church permissions), so the SSE layer stays anyway and NATS would only replace `LISTEN/NOTIFY`. It would also be a second source of truth that has to be published after commit by hand, and another service in every environment: tests, CI, homelab and VPS. NATS remains the named replacement behind the seam if the scale ever calls for it.
- **Pushing the data itself through the stream.** Rejected: it needs a second authorization path beside the GET endpoints.
- **WebSockets.** Rejected: the updates only flow from server to browser, and SSE gets reconnection for free.

## Consequences

- No new service: the existing Fastify server and Postgres carry live updates.
- Each Module names its own topics and decides which pages listen to them; the seam knows nothing about churches.
