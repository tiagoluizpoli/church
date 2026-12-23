import { operatorAction } from '@church/db';
import { toDate } from '@lunalabs/time';
import type {
  OperatorActionRepository,
  RecordOperatorActionInput,
} from '../../domain/contracts/infrastructure/operator-action.repository';
import { DrizzleTransactionContext } from '@/shared/infrastructure/repositories/drizzle-transaction-context';

/**
 * The only writer of `operator_action`; the append-only guard test fails on
 * any other. It needs no database of its own: it writes only in the change's
 * transaction.
 */
export class DrizzleOperatorActionRepository
  implements OperatorActionRepository
{
  async record({
    id,
    at,
    operatorId,
    church,
    kind,
    reason,
    before,
    after,
    tx,
  }: RecordOperatorActionInput): Promise<void> {
    if (!(tx instanceof DrizzleTransactionContext)) {
      throw new Error(
        "An Operator Action is written only in its change's transaction.",
      );
    }
    await tx.tx
      .insert(operatorAction)
      .values({
        id,
        at: toDate({ instant: at }),
        operatorId,
        churchId: church?.id ?? null,
        churchName: church?.name ?? null,
        kind,
        reason,
        before,
        after,
      })
      // A seed reload re-provisions the same derived ids, and the log outlives the Church (P3).
      .onConflictDoNothing({ target: operatorAction.id });
  }
}
