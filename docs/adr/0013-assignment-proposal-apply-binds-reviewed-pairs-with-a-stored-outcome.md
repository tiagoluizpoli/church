# Assignment proposal Apply binds the reviewed pairs and stores its outcome

## Status

accepted ([#873](https://github.com/tiagoluizpoli/church/issues/873)); builds on [ADR 0012](0012-assignment-proposals-are-stateless-previews-of-explicit-additions.md) and follows the token pattern of [ADR 0011](0011-signed-in-acceptance-binds-to-the-reviewed-bundle.md)

## Context

[#855](https://github.com/tiagoluizpoli/church/issues/855) requires Apply to create exactly the reviewed additions once and atomically. A stale preview writes nothing and needs a fresh review. A double click, a replay, or a retry after a lost response must return the committed outcome and never add Assignments a second time. ADR 0012 keeps the preview stateless and leaves the binding and the recovery mechanism to this ticket.

## Decision

- **Review token.** The preview response carries a `reviewToken`: a SHA-256 fingerprint (`proposalReviewTokenFor`) of the Cycle, the Ministry and the sorted `(shiftRequirementId, volunteerId)` pairs. Apply sends the pairs and the token back. When the token does not match the submitted pairs and scope, Apply refuses with `ASSIGNMENT_PROPOSAL_CHANGED` and writes nothing. Like ADR 0011, the token is a fingerprint and not a signature. It catches added, dropped or edited pairs. Anyone who forges one still needs manual-assignment authority, and every pair still has to pass eligibility.
- **Application key.** The web creates one random `applicationKey` (a UUID) for each preview it shows, and resends it on every retry of that preview. `assignment_proposal_application` stores one row per committed Apply under the primary key `(church_id, application_key)`. The row holds the Cycle, the Ministry, the review token, the actor, `applied_at` and the outcome: each created Assignment id with its pair.
- **Order inside one transaction.** Apply first checks the token against the submitted pairs, on every attempt including replays. It then takes the Church lock, the same lock manual Assignment creation takes, and:
  1. Reads the key. If a row exists for the same token, Cycle and Ministry, Apply returns the stored outcome with `replayed: true` and runs no other check. If the row holds anything else, Apply refuses with `ASSIGNMENT_PROPOSAL_CHANGED`.
  2. Takes the Schedule lock order (`lockSchedule`), then re-reads the Ministry `FOR SHARE` and refuses an archived one as not found. An addition whose Event or EventTimeBlock is cancelled refuses the whole Apply with `EVENT_CANCELLED` or `EVENT_TIME_BLOCK_CANCELLED`, as manual assignment does. It then requires availability requested or assigning (`SCHEDULE_ALREADY_PUBLISHED` or `ILLEGAL_STATE_TRANSITION`). The Ministry and Cycle reads before the transaction only short-circuit a missing one with 404.
  3. Reloads the preview facts and runs `findStaleAdditions`, which applies the proposal's mandatory eligibility rules in submission order: open Shift, remaining headcount, confirmed availability, Role, not unavailable, no same-Shift or overlapping booking in any Ministry, and no conflict with earlier pairs. Ranking is not rechecked. Any stale pair refuses the whole Apply with `ASSIGNMENT_PROPOSAL_STALE`.
  4. Creates `pending` Assignments with `created` audits whose `correlationId` is the application key. It moves availability requested to assigning, as manual creation does. It stores the outcome row.
- **Concurrency.** A double click or an early retry waits on the Church lock. It then finds the committed row and returns its outcome. If the first attempt rolled back, no row exists and the retry is validated again. Two Applies with different keys, and Apply against a manual Assignment, serialize on the Church lock. The later writer sees the committed Assignments and goes stale or refuses. The Cycle writers (create, edit, delete, Send) and the Event and EventTimeBlock writers (generate, create, edit, delete, edit confirm, move confirm, cancellation confirm, block create, edit and delete) take the same Church lock. A move confirmed first can make Apply stale, and one confirmed after withdraws the Assignments Apply double-booked. A cancellation confirmed first makes Apply answer `EVENT_CANCELLED` or `EVENT_TIME_BLOCK_CANCELLED`, and one confirmed after cancels Apply's Assignments. `assignment-locks.http.test.ts` proves both orders against move confirm and cancellation confirm ([#946](https://github.com/tiagoluizpoli/church/issues/946)). No Cycle writer has an order to prove: Apply needs a Sent Cycle, edit, delete and Send each refuse anything but a Draft, and create never touches the reviewed Cycle, so neither order changes Apply's outcome.
- **Writers outside the Church lock.** These writers still serialize with Apply through row locks, each taken before Apply reads the facts it guards:
  - The availability answer, preparation Save and Publish lock the Schedule's participation rows, which Apply's `lockSchedule` also takes.
  - Ending a Ministry Membership and changing its Roles lock the membership row. Apply reads active memberships `FOR SHARE`, which conflicts with that lock.
  - Ministry archive locks the Ministry row `FOR UPDATE`, which conflicts with Apply's `FOR SHARE` re-read. When archive goes first, Apply finds the Ministry archived and refuses as not found. When Apply goes first, archive waits and then refuses through its un-ended participation guard. That guard alone is not enough: it reads Event end times and holds no lock, so once every Event has ended only the Ministry lock keeps Apply from adding to an archived Ministry ([#946](https://github.com/tiagoluizpoli/church/issues/946)).
  - When the writer goes first, Apply waits and then goes stale or finds the Schedule published. When Apply goes first, the writer waits and then sees the new Assignments. The membership writers then refuse with `UPCOMING_ASSIGNMENTS`, and a lower headcount refuses with `HEADCOUNT_BELOW_ASSIGNED`.
  - `assignment-locks.http.test.ts` proves both orders for each writer with PostgreSQL barriers ([#874](https://github.com/tiagoluizpoli/church/issues/874)). The barriers cover only these named writers, not every possible writer.
- **Authority and tenancy.** Every request, including a recovery retry, needs the builder's `scheduling:schedules.change` authority. Keys are scoped by Church, so a key from another Church is never found or recovered.
- **No side effects beyond Assignments.** Apply does not publish and does not notify. Existing Assignments are kept. Later edits go through the builder, and a new proposal fills the remaining gaps.

## Considered Options

- **Store every preview and apply it by id.** Rejected: it gives each preview a lifecycle and needs cleanup, although the pairs plus the token already identify what was reviewed.
- **Keep the outcome only in audit `correlationId`.** Rejected: an Assignment that is deleted later loses its pair, and the scope and token needed to reject an altered replay would be gone.
- **A signed (HMAC) token.** Rejected: the actor already holds manual-assignment authority, so a signature adds a secret to manage and guards no extra permission.

## Consequences

- A retry always gets the original outcome, even after the Schedule has been published or the pairs have gone stale.
- A reloaded page loses its key. The builder already shows the committed Assignments, and a new preview leaves out the needs they fill.
- Outcome rows are kept with the Church and are never pruned.

## Amendment: excluding reviewed pairs

The review surface lets the leader drop individual picks before Apply. Apply accepts an optional `excludedAdditions` list next to the full `additions` and `reviewToken`.

- **Token over the full set.** The token is still checked against the whole submitted `additions`, so the guarantee is unchanged: no added, dropped or edited pair passes. Exclusion is the only way to write fewer pairs.
- **Exclusions refuse, never edit.** Every excluded pair must be one of `additions`, and at least one pair must remain. Otherwise Apply refuses with `ASSIGNMENT_PROPOSAL_EXCLUSION_INVALID` (422) before touching the Church lock. Excluding everything is refused because there is nothing to apply.
- **Only the remainder is checked and written.** `findStaleAdditions` and the Assignment writes run over `additions` less the exclusions.
- **The key binds the exclusions.** No new column: the stored outcome already lists the pairs written. A replay under the same key returns the stored outcome only when its pairs equal the submitted remainder. A different exclusion set under that key is `ASSIGNMENT_PROPOSAL_CHANGED`.
