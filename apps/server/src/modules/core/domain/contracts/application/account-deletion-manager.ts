import type { AppConfig } from '@church/app-config';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransferredEndPreviewAssignment } from '../../membership-change-facts';
import type {
  AccountDeletionRefusal,
  IAccountDeletionShare,
} from './account-deletion-share';
import type { IOwnershipTransferManager } from './ownership-transfer-manager';
import type { AccountDeletionRepository } from '@/modules/core/domain/contracts/infrastructure/account-deletion.repository';
import type { AccountDeletionLog } from '@/modules/core/domain/contracts/infrastructure/account-deletion-log';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { EmailSender } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface DescribeAccountDeletionInput {
  userId: UserId;
  now?: Date;
}

export interface DeleteAccountInput {
  userId: UserId;
  password: string;
  now?: Date;
}

/** A refusal with the Church it names; null for the platform's own. */
export interface NamedAccountDeletionRefusal extends AccountDeletionRefusal {
  churchName: string | null;
}

/** What the deletion does in one Church, every Module's part together. */
export interface AccountDeletionChurchConsequences {
  churchId: ChurchId;
  churchName: string;
  endedMinistries: string[];
  leaderlessMinistries: string[];
  withdrawnAssignments: TransferredEndPreviewAssignment[];
}

/** The screen's read: what would happen, and what stops it now. */
export interface AccountDeletionConsequences {
  refusals: NamedAccountDeletionRefusal[];
  churches: AccountDeletionChurchConsequences[];
  privacyEmail: string;
}

export type DeleteAccountOutcome =
  | { kind: 'deleted' }
  | { kind: 'password-mismatch' }
  | { kind: 'refused'; refusals: NamedAccountDeletionRefusal[] }
  /** Their Churches kept changing under the deletion: three tries, none held. */
  | { kind: 'try-again' }
  /** Their User was already gone, deleted by another of their sessions. */
  | { kind: 'gone' };

/** The caller's own Account deletion (spec #1545, sections 4 and 10). */
export interface IAccountDeletionManager {
  describe(
    input: DescribeAccountDeletionInput,
  ): Promise<AccountDeletionConsequences>;
  deleteAccount(input: DeleteAccountInput): Promise<DeleteAccountOutcome>;
}

export interface DbAccountDeletionManagerDependencies {
  unitOfWork: UnitOfWork;
  repository: AccountDeletionRepository;
  /** Holds the Church locks. */
  churchAccessRepository: ChurchAccessRepository;
  ownershipTransferManager: Pick<
    IOwnershipTransferManager,
    'cancelForDepartedReceiver'
  >;
  /** Every Module's share, then the Supporting Modules', then Core's. */
  shares: IAccountDeletionShare[];
  identityGateway: Pick<RedemptionIdentityGateway, 'verifyPassword'>;
  emailSender: Pick<EmailSender, 'send'>;
  deletionLog: AccountDeletionLog;
  config: Pick<AppConfig, 'privacyEmail' | 'defaultLocale'>;
}

export interface AccountDeletionAttemptInput {
  userId: UserId;
  name: string;
  at: Date;
  correlationId: string;
}

export interface NameRefusalsInput {
  refusals: AccountDeletionRefusal[];
  tx?: TransactionContext;
}

export interface AfterDeletionInput {
  userId: UserId;
  email: string;
  at: Date;
}
