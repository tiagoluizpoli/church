import type { IAccountDeletionLeaderNotice } from '@/modules/core/domain/contracts/application/account-deletion-leader-notice';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type { MembershipSchedulingRepository } from '@/modules/scheduling/domain/contracts/infrastructure/membership-scheduling.repository';
import type { MinistryParticipationRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-participation.repository';
import type { SchedulingAccountDeletionRepository } from '@/modules/scheduling/domain/contracts/infrastructure/scheduling-account-deletion.repository';

export interface SchedulingAccountDeletionShareDependencies {
  /** Holds the calendar lock. */
  cycleRepository: CycleRepository;
  participationRepository: MinistryParticipationRepository;
  /** Volunteer Transfer's withdrawal, reused with the Shift's own start as the cut. */
  membershipScheduling: MembershipSchedulingRepository;
  repository: SchedulingAccountDeletionRepository;
  /** Tells leaders, or Admins, which Shifts reopened (spec #1545, section 7). */
  leaderNotice: IAccountDeletionLeaderNotice;
}
