# Account deletion by the Platform Operator

A person deletes their own account from the account page. The Platform
Operator deletes one with `operator delete-account` when the request comes by
email, and for the one case the page cannot do: an Owner who is their Church's
only member, whose Church is deleted with them (spec #1545, W8). The command
runs the same deletion as the page, with the same refusals and the same final
email. Run it inside the environment's running `server`, as the other operator
commands ([deployment/README.md](../../deployment/README.md#platform-operator-and-first-church)).

```sh
# Preview: shows what goes and what refuses, and changes nothing.
docker compose exec server bun run operator delete-account --environment production \
  --email maria@example.com

# Delete: --confirm repeats the User ID the preview printed.
docker compose exec server bun run operator delete-account --environment production \
  --user-id <User ID> --confirm <User ID>

# A sole member's Church goes too only when named, exactly as the preview listed it.
docker compose exec server bun run operator delete-account --environment production \
  --user-id <User ID> --confirm <User ID> --delete-churches <Church ID>[,<Church ID>]
```

`--environment` must be the environment the server is connected to, as for
every operator command. Without `--confirm`, or with one that is not the User
ID, nothing changes. A Church whose only member is the person is deleted only
when `--delete-churches` names it. A Church named there that has another member
by the time the deletion runs (someone accepted an invitation in between) is
refused, and nothing changes: preview again.

## Answering a request by email

1. Make sure the request comes from the account's own email address. Reply to
   that address, never to another one the message names, and ask the person to
   confirm. Do not go on without their answer.
2. Run the preview with `--email`. It prints the User ID, the Churches deleted
   whole, the Ministries in each other Church left without a leader, how many
   future Assignments are withdrawn, and any refusal.
3. A refusal tells the person what to do first, as the account page does:
   - `church-owner`: they own a Church with other members, and must pass it on
     ([ownership-transfer.md](ownership-transfer.md)) before the account can go.
   - `platform-operator`: the Platform Operator's own User is never deleted.
   - Any Module's refusal names the Church and what to settle in it.
4. Send the person the preview's consequences in plain words and wait for their
   go-ahead. For a sole member's Church, say that the Church and everything in
   it go, for all its former members too.
5. Run the command with `--confirm` (and `--delete-churches` where the preview
   listed a Church). It prints `Account <User ID> deleted.` The person gets the
   final email; reply that it is done.
6. Copy the `[AccountDeletion] deleted {…}` line it printed, with the
   environment, into the deletion register: a note kept with the request in the
   privacy mailbox, never in a public issue. The command runs in your `docker compose exec`
   session, so that line is printed to your terminal and never reaches the
   server's logs. A restore needs it ([after a restore](#after-a-restore)). The
   line holds only IDs and a date, never a name or an address.

## Deleting a sole-member Owner's Church

The Church is deleted whole, in the same transaction as the account: its row
and everything that belongs to it, former members' retired profiles and past
service there included. Nobody else's account goes.

**Bills stay.** The Church's Bills with an amount are kept, hidden and only for
the books, until the accountant says how long (owner, 2026-12-22). The Church's
name and its payer's data (name, CPF or CNPJ, email, address) remain on those
kept Bills. No row carries the deleted Church's ID any more, but those Bills
still name it. The preview says so every time. Say so to the person when they
ask what is left. (#1551 builds the kept Bills; until then this command
touches no Billing table.)

The Church's logo files are removed from storage after the commit, replaced
ones too. If that fails, the deletion stands and the command says so, as below.

Every deletion, the page's and the command's, also removes the person's
Account photo files after the commit: everything under
`public/users/<User ID>/`. If that fails, the deletion stands and the command
says so, as below.

## Removing logo files a failed removal left

The command prints, and the server logs at warning level:

```text
[AccountDeletion] logo files left in storage {"userId":"…","churchId":"<Church ID>","errorName":"…"}
Logo files of Church <Church ID> could not all be removed; the deletion stands. …
```

The Church is already gone; only its files are left. With the environment's
app key on its RustFS bucket (`church-<environment>`), list and delete what is
under the Church's logo prefix, for example with the MinIO client:

```sh
mc ls   church/church-production/public/churches/<Church ID>/logo/
mc rm --recursive --force church/church-production/public/churches/<Church ID>/logo/
mc ls   church/church-production/public/churches/<Church ID>/   # nothing left
```

Delete nothing outside that one Church's prefix. The daily volume backup keeps
the files for up to 7 days more ([backups.md](backups.md#app-files-vps-rustfs)).

## Removing photo files a failed removal left

**After an account deletion.** The command prints, and the server logs at
warning level for a deletion from the page too:

```text
[AccountDeletion] photo files left in storage {"userId":"<User ID>","errorName":"…"}
Account photo files of <User ID> could not all be removed; the deletion stands. …
```

The account is already gone. Delete everything under that User's prefix,
always with its ending slash and never with an empty User ID, so no other
User's files are reached (`…/users/ab/` is not `…/users/abc/`):

```sh
mc ls   church/church-production/public/users/<User ID>/
mc rm --recursive --force church/church-production/public/users/<User ID>/
mc ls   church/church-production/public/users/<User ID>/   # nothing left
```

**After an upload or a removal.** The server logs:

```text
[AccountPhoto] photo file left in storage {"userId":"<User ID>","after":"<when>","errorName":"…"}
```

Its `after` says which clean-up it needs:

| `after` | What happened | Clean-up |
| --- | --- | --- |
| `replaced` | A new photo was saved; the old file stayed | the living account's, below |
| `removed` | The photo was removed; its file stayed | the living account's, below |
| `save-failed` | The save failed; the file just written stayed | the living account's, below |
| `user-gone` | The account was deleted during the upload; the file just written stayed | the whole prefix, as after an account deletion above |

For `user-gone` first check that the account is gone (no `user` row with that
ID), then delete everything under `public/users/<User ID>/` as above.

The living account's clean-up: the person still has their account, so keep
their current photo, whose key is the User's `image`. Delete every file under
`public/users/<User ID>/photo/` except that one key; when `image` is empty,
every file there goes. Their next upload or removal deletes only the file
their `image` names, so nothing else ever removes a file left this way while
the account lives.

## Removing an inappropriate photo

On a complaint, the Platform Operator removes a person's photo (there is no
moderation screen; spec #1773, Out of Scope). Two steps, in this order:

1. Delete the file under the person's prefix, as above:
   `mc rm --recursive --force church/church-production/public/users/<User ID>/photo/`.
   Everyone sees their initials from then on: a missing photo shows the
   initials, and a browser that already showed it keeps its own copy for at
   most a day (`private, max-age=86400`).
2. Clear the key, so the server stops handing out the address, in the
   environment's database:
   `UPDATE "user" SET image = NULL WHERE id = '<User ID>';`

Tell the person, and keep the complaint and the date on its issue. They can set
another photo; repeat if needed.

## After a restore

Backups are never edited, so a restore brings back every account deleted after
that backup was taken. Each deletion left one log line, with only the User ID,
the date, who deleted it and the Churches deleted with it:

```text
[AccountDeletion] deleted {"userId":"<User ID>","deletedAt":"2026-11-15T12:00:00.000Z","by":"person","deletedChurchIds":[]}
```

1. Find every `[AccountDeletion] deleted` line whose `deletedAt` is later than
   **one hour before** the restored backup's timestamp: in the server's logs
   ([observability.md](observability.md)) and the deletion register for the
   deletions people made themselves, and in the deletion register for the
   Platform Operator's. `deletedAt` is the time the deletion committed. The hour
   of overlap covers a backup whose dump began before the time in its file name
   and a deletion that committed while the dump ran. A line from that hour whose
   deletion the backup already holds finds no account: nothing to repeat.
2. For each, oldest first, run the preview with `--user-id`, then the deletion
   with `--confirm <User ID>`, and `--delete-churches` with the line's
   `deletedChurchIds` when it has any. An account that is not found was
   already deleted: nothing to repeat.
3. A repeated deletion that refuses `church-owner` belongs to someone who handed
   their Church on after that backup: the restore lost the handover and made
   them its Owner again. Settle it by hand with the Church's new Owner, whom the
   person had named, until the Church has its Owner again
   ([ownership-transfer.md](ownership-transfer.md)); then repeat the deletion.
   The person asked once already: do not ask them again.
4. When the app files were restored too (the RustFS volume), remove the logo
   prefix of every Church ID in those lines' `deletedChurchIds` from the
   restored volume
   ([removing logo files](#removing-logo-files-a-failed-removal-left)),
   **before access is reopened**. Do it for every such line, also when step 2
   found no account, and also when only the files were restored: the volume
   then brings back logos of Churches whose rows stay deleted, public under
   `public/*` while they are there. A prefix that holds nothing was already
   clean.
5. Each repeated deletion removes the person's photo files again too, as any
   deletion does. If the app files were restored as well, check that
   `public/users/<User ID>/` is empty for every repeated deletion, an account
   that was not found included, and remove what is left as above.
6. Keep the list of repeated deletions and of removed logo prefixes on the
   restore's incident issue.

**Keep every line 32 days.** A pre-deployment backup can be restored until it
is 31 days old
([backups.md](backups.md#thirty-days-for-pre-deployment-and-reset-backups-w7)),
and the replay reaches one hour further back. So each `[AccountDeletion]
deleted` line must be kept at least **32 days**, in every environment. Loki
keeps logs only 30 days in production and staging and 7 days in development
([observability.md](observability.md#retention)), so the deletion register keeps
them:

- The Platform Operator's lines go into the register when the command runs
  (step 6 above).
- The lines of people who deleted their own account are exported from Loki into
  the register **at least every 5 days**, in every environment, with the
  environment's name. Development keeps 7 days of logs, so a copy up to 2 days
  late still finds every line. Search
  `{environment="<environment>", service="server"} |= "[AccountDeletion] deleted"`
  over the last 7 days; a line copied twice is harmless.
- Lines older than the oldest backup that can still be restored, 32 days, may
  be removed from the register.

Until Loki itself keeps the server's logs 32 days in every environment, the
export is what keeps the promise on the account page that a restored
account is deleted again. Restore production from its daily pool where you can
(5 days).

The final email goes again with each repeated deletion. The person has already
had one; say so on the incident issue.
