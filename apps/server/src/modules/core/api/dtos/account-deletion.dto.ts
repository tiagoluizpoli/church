import { fromDate, instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import type {
  AccountDeletionConsequences,
  NamedAccountDeletionRefusal,
} from '../../domain/contracts/application/account-deletion-manager';

/** Why the account can't be deleted now, and the Church it names (null for the platform's own). */
export const accountDeletionRefusalSchema = z.object({
  module: z.string(),
  reason: z.string(),
  churchId: z.string().nullable(),
  churchName: z.string().nullable(),
});

export const accountDeletionResponseSchema = z.object({
  refusals: z.array(accountDeletionRefusalSchema),
  churches: z.array(
    z.object({
      churchId: z.string(),
      churchName: z.string(),
      timezone: z.string(),
      endedMinistries: z.array(z.string()),
      leaderlessMinistries: z.array(z.string()),
      withdrawnAssignments: z.array(
        z.object({
          assignmentId: z.string(),
          eventName: z.string(),
          /** When the Shift itself starts, not its time block. */
          shiftStart: instantSchema,
          roleName: z.string(),
        }),
      ),
    }),
  ),
  privacyEmail: z.string(),
});

/** Checked as Volunteer Transfer checks it. */
export const deleteAccountBodySchema = z.object({
  password: z.string().min(8),
});

export const deleteAccountOutcomeResponseSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('deleted') }),
  z.object({ kind: z.literal('password-mismatch') }),
]);

export const accountDeletionConflictResponseSchema = z.union([
  z.object({
    error: z.literal('ACCOUNT_DELETION_REFUSED'),
    message: z.string(),
    refusals: z.array(accountDeletionRefusalSchema),
  }),
  z.object({
    error: z.literal('ACCOUNT_DELETION_TRY_AGAIN'),
    message: z.string(),
  }),
]);

export const accountDeletionMapper = {
  consequencesToResponse(
    consequences: AccountDeletionConsequences,
  ): z.infer<typeof accountDeletionResponseSchema> {
    return {
      refusals: consequences.refusals.map(accountDeletionMapper.refusal),
      churches: consequences.churches.map((church) => ({
        ...church,
        withdrawnAssignments: church.withdrawnAssignments.map(
          ({ assignmentId, eventName, shiftStart, roleName }) => ({
            assignmentId,
            eventName,
            shiftStart: fromDate({ date: shiftStart }),
            roleName,
          }),
        ),
      })),
      privacyEmail: consequences.privacyEmail,
    };
  },
  refusal(
    refusal: NamedAccountDeletionRefusal,
  ): z.infer<typeof accountDeletionRefusalSchema> {
    return {
      module: refusal.module,
      reason: refusal.reason,
      churchId: refusal.churchId,
      churchName: refusal.churchName,
    };
  },
};
