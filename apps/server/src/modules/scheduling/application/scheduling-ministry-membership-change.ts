import { toDate } from '@lunalabs/time';
import type { IAvailabilityOpener } from '../domain/contracts/application/availability-opener';
import type {
  SchedulingMinistryMembershipChangeDependencies,
  TransferredEndInput,
} from '../domain/contracts/application/scheduling-ministry-membership-change';
import type {
  MembershipSchedulingRepository,
  ReopenedCheck,
} from '../domain/contracts/infrastructure/membership-scheduling.repository';
import { UpcomingAssignmentsError } from '../domain/errors/upcoming-assignments';
import { SCHEDULING_MODULE } from '../domain/scheduling-module';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type {
  ApplyMembershipChangeInput,
  GuardMembershipChangeInput,
  IMinistryMembershipChange,
  LockMembershipChangeInput,
  MembershipChangeFacts,
  PreviewTransferredEndInput,
  UndoMembershipStartInput,
} from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type {
  MembershipAuditFacts,
  TransferredEndPreviewAssignment,
} from '@/modules/core/domain/membership-change-facts';

/**
 * Scheduling's answer to a Ministry Membership change: its Schedule locks,
 * the upcoming-Assignment guard, and the membership's Availability Checks.
 */
export class SchedulingMinistryMembershipChange
  implements IMinistryMembershipChange
{
  readonly module = SCHEDULING_MODULE;
  private readonly availabilityOpener: IAvailabilityOpener;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly repository: MembershipSchedulingRepository;
  private readonly churchModuleRepository: SchedulingMinistryMembershipChangeDependencies['churchModuleRepository'];

  constructor({
    availabilityOpener,
    notifications,
    repository,
    churchModuleRepository,
  }: SchedulingMinistryMembershipChangeDependencies) {
    this.availabilityOpener = availabilityOpener;
    this.notifications = notifications;
    this.repository = repository;
    this.churchModuleRepository = churchModuleRepository;
  }

  lock(input: LockMembershipChangeInput): Promise<void> {
    return this.availabilityOpener.lockMinistrySchedules(input);
  }

  /** No lost Role, or ended membership, may still be needed by an upcoming Assignment. */
  async guard(
    input: GuardMembershipChangeInput,
  ): Promise<UpcomingAssignmentsError | undefined> {
    const assignments =
      await this.repository.listUpcomingMembershipAssignments(input);
    return assignments.length > 0
      ? new UpcomingAssignmentsError({ assignments })
      : undefined;
  }

  apply(input: ApplyMembershipChangeInput): Promise<MembershipChangeFacts> {
    const { change } = input;
    if (change.kind === 'started') return this.start(input);
    if (change.kind === 'rolesChanged') return this.settle(input);
    if (change.reason === 'left') return this.end(input);
    return this.transfer({ ...input, change });
  }

  previewTransferredEnd({
    volunteerId,
    at,
  }: PreviewTransferredEndInput): Promise<TransferredEndPreviewAssignment[]> {
    return this.repository.listTransferredEndPreview({
      volunteerId,
      cut: 'time-block-start',
      at: toDate({ instant: at }),
    });
  }

  async undo({
    churchId,
    membershipId,
    facts,
    at,
    tx,
  }: UndoMembershipStartInput): Promise<MembershipAuditFacts> {
    // A rejoin's earlier checks go back where they were; the rest cascade.
    const restored = await this.repository.restoreReopenedChecks({
      churchId,
      membershipId,
      checks: (facts.reopenedAvailabilityChecks ?? []) as ReopenedCheck[],
      changedAt: toDate({ instant: at }),
      tx,
    });
    return { restoredAvailabilityCheckIds: restored };
  }

  /** A join opens or reopens the check but never sends availability_opened. */
  private async start({
    churchId,
    membership,
    tx,
  }: ApplyMembershipChangeInput): Promise<MembershipChangeFacts> {
    const { ministryId, membershipId } = membership;
    const { schedules } = await this.availabilityOpener.open({
      churchId,
      ministryId,
      ministryMembershipIds: [membershipId],
      path: 'settle',
      tx,
    });
    // Under the Lock the check still opens, but the notice asks for no answer it would refuse.
    const modules = await this.churchModuleRepository.list({ churchId, tx });
    const isLocked = modules.some(
      ({ module, lockedSince }) => module === this.module && lockedSince,
    );
    // What's open is resolved now, under the Schedule locks, not at delivery.
    const openChecks = schedules.flatMap(
      ({ cycleId, cycleName, created, reopened }) =>
        [...created, ...reopened].map(({ checkId }) => ({
          cycleId,
          cycleName,
          checkId,
        })),
    );
    const publishedSchedules =
      await this.availabilityOpener.listPublishedSchedules({
        churchId,
        ministryId,
        tx,
      });
    return {
      audit: {
        // The undo puts these back on the membership they came from.
        reopenedAvailabilityChecks: // list-order: audit facts, ids sorted so the row reads the same every time
          schedules
            .flatMap(({ reopened }) =>
              reopened.flatMap(({ checkId, fromMinistryMembershipId }) =>
                fromMinistryMembershipId
                  ? [{ checkId, fromMinistryMembershipId }]
                  : [],
              ),
            )
            .sort((a, b) => a.checkId.localeCompare(b.checkId)),
      },
      notice: {
        ...(!isLocked && openChecks.length > 0 && { openChecks }),
        ...(publishedSchedules.length > 0 && { publishedSchedules }),
      },
    };
  }

  /**
   * Opens, reopens or withdraws the changed membership's checks to match its
   * Roles. An opened or reopened check is told to that person alone; one that
   * only grew or was withdrawn tells nobody.
   */
  private async settle({
    churchId,
    membership,
    tx,
  }: ApplyMembershipChangeInput): Promise<MembershipChangeFacts> {
    const { ministryId, membershipId, subjectUserId } = membership;
    const { schedules } = await this.availabilityOpener.open({
      churchId,
      ministryId,
      ministryMembershipIds: [membershipId],
      path: 'settle',
      // Losing a Role reaches every unended Cycle, as leaving does.
      withdrawOnPublished: true,
      tx,
    });
    const withdrawnCheckIds: string[] = [];
    const reopenedCheckIds: string[] = [];
    for (const { cycleId, created, reopened, withdrawn } of schedules) {
      withdrawnCheckIds.push(...withdrawn.map(({ checkId }) => checkId));
      reopenedCheckIds.push(...reopened.map(({ checkId }) => checkId));
      for (const { checkId } of [...created, ...reopened]) {
        await this.notifications.enqueue({
          tx,
          kind: 'availability_opened',
          to: [{ userId: subjectUserId, churchId }],
          data: { cycleId, ministryId, checkId },
        });
      }
    }
    // list-order: audit facts, ids sorted so the row reads the same every time
    withdrawnCheckIds.sort();
    // list-order: audit facts, ids sorted so the row reads the same every time
    reopenedCheckIds.sort();
    return {
      audit: {
        withdrawnAvailabilityCheckIds: withdrawnCheckIds,
        reopenedAvailabilityCheckIds: reopenedCheckIds,
      },
      notice: {},
    };
  }

  /** Leaving withdraws every actionable check in a non-past Cycle. */
  private async end({
    churchId,
    membership,
    at,
    tx,
  }: ApplyMembershipChangeInput): Promise<MembershipChangeFacts> {
    const withdrawn = await this.repository.withdrawMembershipChecks({
      churchId,
      membershipId: membership.membershipId,
      withdrawnAt: toDate({ instant: at }),
      tx,
    });
    // list-order: audit facts, ids sorted so the row reads the same every time
    withdrawn.sort();
    return {
      audit: { withdrawnAvailabilityCheckIds: withdrawn },
      notice: {},
    };
  }

  /**
   * A transfer withdraws the Volunteer's Assignments whose event time block
   * starts after the commit, in every Ministry at once: the first ended
   * membership does it, so a later one finds nothing left to withdraw.
   */
  private async transfer({
    churchId,
    membership,
    change,
    at,
    tx,
  }: TransferredEndInput): Promise<MembershipChangeFacts> {
    const withdrawn = await this.repository.withdrawTransferredAssignments({
      churchId,
      volunteerId: change.volunteerId,
      actorId: membership.subjectUserId,
      correlationId: change.correlationId,
      reason: `Volunteer Transfer ${change.correlationId}`,
      // The event time block's start, not the Shift's or the event date (§8.4).
      cut: 'time-block-start',
      withdrawnAt: toDate({ instant: at }),
      tx,
    });
    return { audit: {}, notice: {}, withdrawn };
  }
}
