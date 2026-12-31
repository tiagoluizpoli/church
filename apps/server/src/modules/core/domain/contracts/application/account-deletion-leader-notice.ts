import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { WithdrawnMinistryAssignments } from '../../membership-change-facts';
import type { CoreNotificationRequestSchemas } from '../../notification-kinds';
import type { IChurchNotifications } from './church-notifications';
import type { VolunteerTransferRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface TellAccountDeletionInput {
  churchId: ChurchId;
  /** The person whose account goes; never told, never named. */
  userId: UserId;
  correlationId: string;
  /** The Assignments their deletion withdrew in this Church, per Ministry. */
  withdrawn: WithdrawnMinistryAssignments[];
  tx: TransactionContext;
}

/**
 * Tells a Church's leaders which Shifts an Account deletion reopened, and
 * its Admins of a Ministry it left without a leader (spec #1545, section 7).
 */
export interface IAccountDeletionLeaderNotice {
  tell(input: TellAccountDeletionInput): Promise<void>;
}

export interface AccountDeletionLeaderNoticeDependencies {
  volunteerTransferRepository: VolunteerTransferRepository;
  notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
}
