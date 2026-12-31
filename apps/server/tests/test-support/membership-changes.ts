import { fromDate } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IMinistryMembershipChange } from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type { ExecuteVolunteerTransferInput } from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';
import type { WithdrawnMinistryAssignments } from '@/modules/core/domain/membership-change-facts';
import { DrizzleChurchModuleRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-module.repository';
import { SchedulingMinistryMembershipChange } from '@/modules/scheduling/application/scheduling-ministry-membership-change';
import type { SchedulingNotificationRequestSchemas } from '@/modules/scheduling/domain/scheduling-notification-kinds';
import { DrizzleMembershipSchedulingRepository } from '@/modules/scheduling/infrastructure/repositories/drizzle-membership-scheduling.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';

export interface BuildDrizzleMembershipChangesInput {
  db: AnyDrizzleDb;
  /** Omitted where no answer may enqueue (a join): any enqueue then throws. */
  notifications?: IChurchNotifications<SchedulingNotificationRequestSchemas>;
}

const noNotices: IChurchNotifications<SchedulingNotificationRequestSchemas> = {
  enqueue: () => {
    throw new Error('No membership change answer enqueues here');
  },
};

/** The membership change answers the composition root injects, built the same way for tests. */
export function buildDrizzleMembershipChanges({
  db,
  notifications = noNotices,
}: BuildDrizzleMembershipChangesInput): IMinistryMembershipChange[] {
  return [
    new SchedulingMinistryMembershipChange({
      availabilityOpener: buildDrizzleAvailabilityOpener({ db }),
      notifications,
      repository: new DrizzleMembershipSchedulingRepository({ db }),
      churchModuleRepository: new DrizzleChurchModuleRepository({ db }),
    }),
  ];
}

export interface EndTransferredThroughInput {
  db: AnyDrizzleDb;
  churchId: ChurchId;
  userId: UserId;
  correlationId: string;
  at: Date;
  tx: TransactionContext;
}

/**
 * `executeTransfer`'s step 6 the way the transfer manager runs it: each
 * ended membership through every answer as `transferred`, for suites that
 * call the repository directly.
 */
export function endTransferredThrough({
  db,
  churchId,
  userId,
  correlationId,
  at,
  tx,
}: EndTransferredThroughInput): ExecuteVolunteerTransferInput['endMemberships'] {
  const answers = buildDrizzleMembershipChanges({ db });
  return async ({ volunteerId, memberships }) => {
    const withdrawn: WithdrawnMinistryAssignments[] = [];
    for (const { membershipId, ministryId } of memberships) {
      for (const answer of answers) {
        const facts = await answer.apply({
          churchId,
          membership: { membershipId, ministryId, subjectUserId: userId },
          change: {
            kind: 'ended',
            reason: 'transferred',
            volunteerId,
            correlationId,
          },
          at: fromDate({ date: at }),
          tx,
        });
        withdrawn.push(...(facts.withdrawn ?? []));
      }
    }
    return withdrawn;
  };
}
