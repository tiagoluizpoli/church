import { type TenancyWriter, user } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { asc, eq, sql } from 'drizzle-orm';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type {
  NamedAccountDeletionRefusal,
  OperatorAccountDeletion,
  OperatorAccountDeletionPreview,
} from '@/modules/core/domain/contracts/application/account-deletion-manager';

export interface DeleteAccountCommandInput {
  db: TenancyWriter;
  accountDeletion: OperatorAccountDeletion;
  /** The account, by one of these two. */
  email: string | undefined;
  userId: string | undefined;
  /** The User ID again: without it, the command only shows the preview. */
  confirm: string | undefined;
  /** The IDs, comma-separated, of the Churches the preview says are deleted whole. */
  deleteChurches: string | undefined;
}

interface FindAccountInput {
  db: TenancyWriter;
  email: string | undefined;
  userId: string | undefined;
}

interface FoundAccount {
  id: UserId;
  name: string;
  email: string;
}

/** Fixed: the command never reads Billing, and a Church deleted whole keeps its Bills. */
export const BILLS_STAY_LINE =
  'Bills: a Church deleted whole keeps its Bills, hidden and only for the books, with the ' +
  "Church's name and its payer's data on them (owner, 2026-12-22).";

const RUNBOOK = 'docs/operations/account-deletion.md';

async function findAccount({
  db,
  email,
  userId,
}: FindAccountInput): Promise<FoundAccount> {
  if ((email === undefined) === (userId === undefined)) {
    throw new Error('Give exactly one of --email or --user-id.');
  }
  const where =
    email === undefined
      ? eq(user.id, userId ?? '')
      : sql`lower(${user.email}) = lower(${email})`;
  const [found] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(where)
    .orderBy(asc(user.id))
    .limit(1);
  if (!found) {
    throw new NotFoundError(
      `No account with ${email === undefined ? `User ID ${userId}` : `email ${email}`}.`,
    );
  }
  return { ...found, id: UserId.from(found.id) };
}

interface PrintPreviewInput {
  account: FoundAccount;
  preview: OperatorAccountDeletionPreview;
}

function describeRefusal(refusal: NamedAccountDeletionRefusal): string {
  const church = refusal.churchId
    ? ` in ${refusal.churchName ?? 'a Church'} (${refusal.churchId})`
    : '';
  return `${refusal.module}: ${refusal.reason}${church}`;
}

function printPreview({ account, preview }: PrintPreviewInput): void {
  const lines = [
    `Account ${account.id}: ${account.name} <${account.email}>`,
    'Deleted with it, as when the person deletes it themselves. See the runbook:',
    `  ${RUNBOOK}`,
  ];
  if (preview.deletedChurches.length > 0) {
    lines.push(
      'Churches deleted whole, because this person is their only member (W8): the Church and',
      "everything in it, former members' retired profiles and past service included, and",
      'every logo file it uploaded:',
      ...preview.deletedChurches.map(
        ({ churchId, name }) => `  - ${name} (${churchId})`,
      ),
    );
  } else {
    lines.push('No Church is deleted whole.');
  }
  lines.push(BILLS_STAY_LINE);
  for (const church of preview.churches) {
    lines.push(
      `In ${church.churchName} (${church.churchId}):`,
      `  Ministries left: ${church.endedMinistries.join(', ') || 'none'}`,
      `  Left without a leader: ${church.leaderlessMinistries.join(', ') || 'none'}`,
      `  Future Assignments withdrawn: ${church.withdrawnAssignments.length}`,
    );
  }
  if (preview.refusals.length > 0) {
    lines.push(
      'Refused, nothing can be deleted now:',
      ...preview.refusals.map((refusal) => `  - ${describeRefusal(refusal)}`),
    );
  }
  console.log(lines.join('\n'));
}

interface ParseChurchIdsInput {
  value: string | undefined;
}

function parseChurchIds({ value }: ParseChurchIdsInput): ChurchId[] {
  if (value === undefined) return [];
  return value
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0)
    .map((id) => ChurchId.from(id));
}

/**
 * `operator delete-account` (spec #1545, section 11): an Account deletion the
 * Platform Operator runs for a request that came by email. It shows the
 * consequences, and deletes only when run again with `--confirm <User ID>`
 * and, for a Church whose only member is this person, its ID in
 * `--delete-churches`. The deletion is the server's own, with its refusals.
 */
export async function deleteAccountCommand({
  db,
  accountDeletion,
  email,
  userId,
  confirm,
  deleteChurches,
}: DeleteAccountCommandInput): Promise<void> {
  const account = await findAccount({ db, email, userId });
  const preview = await accountDeletion.describeForOperator({
    userId: account.id,
  });
  printPreview({ account, preview });
  if (confirm === undefined && preview.refusals.length > 0) {
    throw new Error(
      `Nothing changed. Solve each refusal above first, then preview again: ${RUNBOOK}`,
    );
  }
  if (confirm === undefined) {
    const churches = preview.deletedChurches
      .map(({ churchId }) => churchId)
      .join(',');
    const deleteFlag = churches ? ` --delete-churches ${churches}` : '';
    console.log(
      `Nothing changed. To delete, run again with: --confirm ${account.id}${deleteFlag}`,
    );
    return;
  }
  if (confirm !== account.id) {
    throw new Error(
      `Refusing: --confirm must be the User ID ${account.id}. Nothing changed.`,
    );
  }

  const outcome = await accountDeletion.deleteAccountByOperator({
    userId: account.id,
    deletedChurchIds: parseChurchIds({ value: deleteChurches }),
  });
  if (outcome.kind === 'refused') {
    throw new Error(
      [
        'Refused, nothing changed:',
        ...outcome.refusals.map((refusal) => `  - ${describeRefusal(refusal)}`),
      ].join('\n'),
    );
  }
  if (outcome.kind === 'try-again') {
    throw new Error(
      "The account's Churches kept changing during the deletion. Nothing changed: try again.",
    );
  }
  if (outcome.kind === 'gone') {
    throw new Error(`Account ${account.id} is already deleted.`);
  }
  const deletedWhole = outcome.deletedChurchIds.join(', ') || 'none';
  console.log(
    `Account ${account.id} deleted. Churches deleted whole: ${deletedWhole}.`,
  );
  for (const churchId of outcome.logoRemovalFailures) {
    console.warn(
      `Logo files of Church ${churchId} could not all be removed; the deletion stands. ` +
        `Remove them by hand: ${RUNBOOK}`,
    );
  }
  if (outcome.photoRemovalFailed) {
    console.warn(
      `Account photo files of ${account.id} could not all be removed; the deletion stands. ` +
        `Remove them by hand: ${RUNBOOK}`,
    );
  }
}
