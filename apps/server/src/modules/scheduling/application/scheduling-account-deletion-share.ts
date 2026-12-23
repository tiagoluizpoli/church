import { toDate } from '@lunalabs/time';
import type { SchedulingAccountDeletionShareDependencies } from '../domain/contracts/application/scheduling-account-deletion-share';
import type { MembershipSchedulingRepository } from '../domain/contracts/infrastructure/membership-scheduling.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { SchedulingAccountDeletionRepository } from '../domain/contracts/infrastructure/scheduling-account-deletion.repository';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import type { IAccountDeletionLeaderNotice } from '@/modules/core/domain/contracts/application/account-deletion-leader-notice';
import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  DeleteAccountShareInput,
  DeleteWholeChurchShareInput,
  DescribeAccountDeletionShareInput,
  IAccountDeletionShare,
  LockAccountDeletionShareInput,
} from '@/modules/core/domain/contracts/application/account-deletion-share';
import type { CycleRepository } from '@/modules/core/domain/contracts/infrastructure/cycle.repository';
import type {
  TransferredEndPreviewAssignment,
  WithdrawnMinistryAssignments,
} from '@/modules/core/domain/membership-change-facts';

/**
 * Scheduling's share of an Account deletion: the future Assignments are
 * withdrawn by Volunteer Transfer's withdrawal, cut at the Shift's own start
 * whatever its Cycle's state, then every link left is cleared (spec #1545,
 * sections 2 and 4). It runs whether Scheduling is on, off or locked.
 */
export class SchedulingAccountDeletionShare implements IAccountDeletionShare {
  readonly module = SCHEDULING_MODULE;
  private readonly cycleRepository: CycleRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly membershipScheduling: MembershipSchedulingRepository;
  private readonly repository: SchedulingAccountDeletionRepository;
  private readonly leaderNotice: IAccountDeletionLeaderNotice;

  constructor({
    cycleRepository,
    participationRepository,
    membershipScheduling,
    repository,
    leaderNotice,
  }: SchedulingAccountDeletionShareDependencies) {
    this.cycleRepository = cycleRepository;
    this.participationRepository = participationRepository;
    this.membershipScheduling = membershipScheduling;
    this.repository = repository;
    this.leaderNotice = leaderNotice;
  }

  /** The calendar lock of each Church, then the Schedules of each of their Ministries. */
  async lock({
    userId,
    churchIds,
    tx,
  }: LockAccountDeletionShareInput): Promise<void> {
    for (const churchId of churchIds) {
      await this.cycleRepository.acquireChurchLock({ churchId, tx });
    }
    const ministries = await this.repository.listMinistries({
      userId,
      churchIds,
      tx,
    });
    for (const { churchId, ministryId } of ministries) {
      await this.participationRepository.lockMinistrySchedules({
        churchId,
        ministryId,
        tx,
      });
    }
  }

  async refuse(): Promise<AccountDeletionRefusal[]> {
    return [];
  }

  async describe({
    userId,
    churchIds,
    at,
  }: DescribeAccountDeletionShareInput): Promise<AccountDeletionChurchPart[]> {
    const volunteers = await this.repository.listVolunteers({
      userId,
      churchIds,
    });
    const parts: AccountDeletionChurchPart[] = [];
    for (const churchId of churchIds) {
      const withdrawnAssignments: TransferredEndPreviewAssignment[] = [];
      for (const profile of volunteers) {
        if (profile.churchId !== churchId) continue;
        withdrawnAssignments.push(
          ...(await this.membershipScheduling.listTransferredEndPreview({
            volunteerId: profile.volunteerId,
            cut: 'shift-start',
            at: toDate({ instant: at }),
          })),
        );
      }
      parts.push({ churchId, module: this.module, withdrawnAssignments });
    }
    return parts;
  }

  async delete({
    userId,
    churchIds,
    name,
    at,
    correlationId,
    tx,
  }: DeleteAccountShareInput): Promise<void> {
    const withdrawnAt = toDate({ instant: at });
    const volunteers = await this.repository.listVolunteers({
      userId,
      churchIds,
      tx,
    });
    for (const churchId of new Set(
      volunteers.map((profile) => profile.churchId),
    )) {
      // A person who came back to a Church has a retired profile there too:
      // every profile's withdrawals, told once (W9).
      const withdrawn: WithdrawnMinistryAssignments[] = [];
      for (const profile of volunteers) {
        if (profile.churchId !== churchId) continue;
        withdrawn.push(
          ...(await this.membershipScheduling.withdrawTransferredAssignments({
            churchId,
            volunteerId: profile.volunteerId,
            actorId: userId,
            correlationId,
            reason: 'Account deletion',
            cut: 'shift-start',
            withdrawnAt,
            tx,
          })),
        );
      }
      // Read before Core's share ends their Memberships: they are still a leader here.
      await this.leaderNotice.tell({
        churchId,
        userId,
        correlationId,
        withdrawn,
        tx,
      });
    }
    await this.repository.eraseLinks({
      userId,
      name,
      at,
      tx,
    });
  }

  /** W8: the Church's Assignments, before the cascade takes their Volunteers. */
  async deleteChurch({
    churchId,
    tx,
  }: DeleteWholeChurchShareInput): Promise<void> {
    await this.repository.deleteChurchAssignments({ churchId, tx });
  }
}
