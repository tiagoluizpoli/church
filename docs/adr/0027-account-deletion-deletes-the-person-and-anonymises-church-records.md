# Account deletion deletes the Person and anonymises Church records

When a Person deletes their account (LGPD art. 18 VI), everything that belongs to them is **deleted**, and everything that is a Church's record is **anonymised** and kept. Deleted: their User, sessions, profile, Church Memberships and Access Role grants, Volunteer profiles, availability, open swap requests, Notifications, push subscriptions and Consents. Anonymised: past Assignments, Arrivals, Check-ins they started, Calls they answered and content they wrote for a Church; the link to the Person is cleared and the screen shows "Conta excluída". Audit, security and Child-access log entries keep a frozen copy of the name until they are 1 year old, then are anonymised (LGPD art. 16). Decided in [Account deletion: a Person deletes their whole account](https://github.com/tiagoluizpoli/church/issues/1373).

Every Module, Core and Supporting Modules included and every Module added later, declares its share through one Core extension point: for each piece of data it holds that refers to a Person, delete or anonymise. A schema test fails on any table that refers to a Person and that no Module has claimed.

## Considered options

- **Cascading from the user row** (what the database does today). Rejected: it would wipe past service, audit history and the security log, which belong to the Church or to the platform's legal obligations.
- **An anonymous stand-in per deleted Person**, keeping "how many different people served" exact. Rejected: one stand-in still ties together all of one person's records, which sits close to pseudonymisation, and the counting error of clearing the link is negligible.
- **A grace period where signing in cancels the deletion.** Rejected: a pending state and a timed job for little gain, and it confuses other Guardians and leaders meanwhile. Deletion is immediate after a consequences screen, the "Meus dados" offer, signing in again and a typed confirmation.
- **A central list of tables to wipe.** Rejected: Modules come and go, so each Module owns its share, and the schema test keeps a new one from forgetting.

## Consequences

- Foreign keys to the user that cascade today must become cleared links (or be claimed for deletion) before account deletion ships.
- A Retired Volunteer Profile stops being "never deleted" for a Person who deletes their account: it is **deleted**, as every Volunteer profile of theirs is, with its Ministry Memberships and leaders' notes. Each past Assignment stays on its own, with the link cleared (W1 of [#1545](https://github.com/tiagoluizpoli/church/issues/1545), correcting the earlier "anonymised").
- What blocks deletion: being an Owner (hand ownership on first) and having started a Check-in that is still open, besides the Platform Operator's own User and any Module's refusal. An Owner who is the Church's only member is the one exception, and only through the Platform Operator's command, which deletes that Church with them (W8).
- The Platform Operator runs the same deletion from an operator CLI command for requests sent to the privacy email.

## The answers of #1545 (owner, 2026-12-22)

The spec [Account deletion](https://github.com/tiagoluizpoli/church/issues/1545) settled what #1373 left open:

- **W1, Volunteer profiles:** every profile is deleted, retired ones included (above).
- **W2, their name in other people's Notifications:** the Notification stays, the name becomes "Conta excluída", and their own words go. Stored emails are cleaned the same way.
- **W3, invitations sent to their email:** pending ones are cancelled, and the email is erased from all of them.
- **W4, text other people typed:** it stays, since names cannot be found reliably in free text. The deletion screen says so.
- **W5, Volunteer Transfer and Ownership Transfer records:** the audit keeps the name for a year; the Volunteer Transfer row is deleted, and the Ownership Transfer row loses its links at once.
- **W6, swap requests:** every request they raised is deleted, open or closed.
- **W7, backups:** backups are never edited. Each deletion leaves one log line with only the User ID, the date, who deleted it and any Church deleted with it, and the restore runbook ([account-deletion.md](../operations/account-deletion.md#after-a-restore)) repeats those deletions. Pre-deployment and reset backups older than 30 days are removed ([backups.md](../operations/backups.md)).
- **W8, an Owner who is the Church's only member:** the Platform Operator's command deletes the whole Church in the same transaction, and its logo files after the commit. Its preview names the Church, and the log line carries its ID. Former members' retired profiles and past service there go with it. The Church's Bills with an amount stay, hidden and only for the books, with the Church's name and payer's data on them (owner, 2026-12-22); #1551 builds that. The account page never offers this case: it shows the privacy email.
- **W9, who is told:** leaders with a reopened Shift, Admins when a Ministry loses its last leader, and the Owner when the person was about to receive the Church. No notice carries the name.
- **W10, the "Meus dados" download:** left out; Kids adds it.
- **W11, the way in:** a "Minha conta" page for everyone, opened from the user menu, with name and email read only and the delete section. The "sem acesso" screen keeps its way in.
- **The Shift rule:** a "future" Assignment, the one withdrawn, is one whose Shift has not started, whatever the state of its Cycle.
- **Log names:** a daily Timed work job clears the name from audit and security log entries once they are a year old, for every Church; an entry already a year old when the account goes never gets it.
