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
- A Retired Volunteer Profile stops being "never deleted" for a Person who deletes their account; it is a Church record and is anonymised.
- Only two things block deletion: being an Owner (hand ownership on first) and having started a Check-in that is still open.
- The Platform Operator runs the same deletion from an operator CLI command for requests sent to the privacy email.
