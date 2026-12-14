import { SchedulingMinistryMembershipChange } from '@/application/scheduling-ministry-membership-change';
import type { IChurchNotifications } from '@/domain/contracts/application/church-notifications';
import type { IMinistryMembershipChange } from '@/domain/contracts/application/ministry-membership-change';
import type { AnyDrizzleDb } from '@/infrastructure/repositories/drizzle-db.types';
import { DrizzleMembershipSchedulingRepository } from '@/infrastructure/repositories/drizzle-membership-scheduling.repository';
import { buildDrizzleAvailabilityOpener } from '@/tests/test-support/availability-opener';

export interface BuildDrizzleMembershipChangesInput {
  db: AnyDrizzleDb;
  /** Omitted where no answer may enqueue (a join): any enqueue then throws. */
  notifications?: IChurchNotifications;
}

const noNotices: IChurchNotifications = {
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
    }),
  ];
}
