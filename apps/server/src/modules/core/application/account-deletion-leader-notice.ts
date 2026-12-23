import type { MinistryId } from '../domain/branded-ids/ministry-id';
import type {
  AccountDeletionLeaderNoticeDependencies,
  IAccountDeletionLeaderNotice,
  TellAccountDeletionInput,
} from '../domain/contracts/application/account-deletion-leader-notice';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type { VolunteerTransferRepository } from '../domain/contracts/infrastructure/volunteer-transfer.repository';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';

/**
 * Volunteer Transfer's leader notice, sent for an Account deletion: it says
 * an account was deleted, names nobody, and goes only where a Shift
 * reopened or the person was the last leader (spec #1545, section 7).
 */
export class AccountDeletionLeaderNotice
  implements IAccountDeletionLeaderNotice
{
  private readonly volunteerTransferRepository: VolunteerTransferRepository;
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;

  constructor({
    volunteerTransferRepository,
    notifications,
  }: AccountDeletionLeaderNoticeDependencies) {
    this.volunteerTransferRepository = volunteerTransferRepository;
    this.notifications = notifications;
  }

  async tell({
    churchId,
    userId,
    correlationId,
    withdrawn,
    tx,
  }: TellAccountDeletionInput): Promise<void> {
    const reopened = withdrawn.filter(({ assignments }) => assignments.length);
    const reopenedMinistryIds = reopened.map(({ ministryId }) => ministryId);
    const digests = await this.volunteerTransferRepository.listDeletionDigests({
      churchId,
      userId,
      reopenedMinistryIds,
      tx,
    });
    const linesOf = (ministryId: MinistryId) =>
      reopened
        .filter((entry) => entry.ministryId === ministryId)
        .flatMap(({ assignments }) => assignments);
    for (const digest of digests) {
      if (digest.recipientUserIds.length === 0) continue;
      await this.notifications.enqueue({
        tx,
        kind: digest.kind,
        to: digest.recipientUserIds.map((recipientUserId) => ({
          userId: recipientUserId,
          churchId,
        })),
        data: {
          ministryId: digest.ministryId,
          volunteerId: null,
          accountDeleted: true,
          transferCorrelationId: correlationId,
          withdrawnAssignments: linesOf(digest.ministryId),
        },
      });
    }
  }
}
