import { printable } from './printable';
import type {
  IOwnerReassigner,
  ReassignOwnerInput,
} from '@/modules/core/domain/contracts/application/ownership-transfer-manager';
import type { ReassignmentPerson } from '@/modules/core/domain/contracts/infrastructure/ownership-transfer.repository';

export interface ReassignOwnerCommandInput extends ReassignOwnerInput {
  reassigner: IOwnerReassigner;
}

const nameOf = ({ name, email }: ReassignmentPerson) =>
  printable(`${name} <${email}>`);

/**
 * `operator reassign-owner` (#2015): the answer's lines, or an error (exit 1)
 * for a refusal. Without `confirm` it only previews.
 */
export async function reassignOwnerCommand({
  reassigner,
  ...input
}: ReassignOwnerCommandInput): Promise<string[]> {
  const outcome = await reassigner.reassign(input);
  switch (outcome.kind) {
    case 'not-a-member':
      throw new Error(
        'Nobody with that email is a member of this Church. Nothing changed.',
      );
    case 'already-owner':
      throw new Error('That person is the Owner already. Nothing changed.');
    case 'no-owner':
      throw new Error(
        'This Church has no Owner yet: its first ChurchAdmin becomes the Owner. Nothing changed.',
      );
    case 'planned':
    case 'done': {
      const { churchName, ownerNow, ownerAfter, cancelsPending } = outcome.plan;
      const isDone = outcome.kind === 'done';
      const cancelled = isDone ? 'was cancelled' : 'will be cancelled';
      return [
        isDone
          ? 'Owner changed.'
          : 'Preview: nothing changed. Run again with --confirm to change the Owner.',
        `Church: ${printable(churchName)} (${input.church}).`,
        `Owner ${isDone ? 'before' : 'now'}: ${nameOf(ownerNow)}, then a ChurchAdmin.`,
        `Owner ${isDone ? 'now' : 'after'}: ${nameOf(ownerAfter)}.`,
        ...(cancelsPending
          ? [`The pending Ownership Transfer ${cancelled}.`]
          : []),
      ];
    }
  }
}
