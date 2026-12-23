import type { AppConfig } from '@church/app-config';
import type { ObjectStorage } from '@lunalabs/file-storage';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { TransferredEndPreviewAssignment } from '../../membership-change-facts';
import type {
  AccountDeletionRefusal,
  IAccountDeletionShare,
} from './account-deletion-share';
import type { IChurchDeletionBilling } from './church-deletion-billing';
import type { IOwnershipTransferManager } from './ownership-transfer-manager';
import type {
  AccountDeletionChurchName,
  AccountDeletionRepository,
} from '@/modules/core/domain/contracts/infrastructure/account-deletion.repository';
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
  timezone: string;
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

export interface OperatorDeleteAccountInput {
  userId: UserId;
  /**
   * The Churches whose only member is this person, as the operator confirmed
   * them from the preview: each is deleted whole (W8). The deletion refuses
   * when, under its locks, they are not exactly those.
   */
  deletedChurchIds: ChurchId[];
  now?: Date;
}

/** The operator command's preview (spec #1545, section 11). */
export interface OperatorAccountDeletionPreview {
  /** What stops it, the sole-member Churches left out: the command deletes those whole. */
  refusals: NamedAccountDeletionRefusal[];
  /** Each Church whose only member is this person: deleted whole, with its logo files. */
  deletedChurches: AccountDeletionChurchName[];
  /** What happens in every other Church. */
  churches: AccountDeletionChurchConsequences[];
}

export type OperatorDeleteAccountOutcome =
  | {
      kind: 'deleted';
      deletedChurchIds: ChurchId[];
      /** Deleted Churches whose logo files could not all be removed: the runbook removes them. */
      logoRemovalFailures: ChurchId[];
      /** The person's Account photo files could not all be removed: the runbook removes them. */
      photoRemovalFailed: boolean;
    }
  | { kind: 'refused'; refusals: NamedAccountDeletionRefusal[] }
  | { kind: 'try-again' }
  | { kind: 'gone' };

/** The caller's own Account deletion (spec #1545, sections 4 and 10), and the operator's (11). */
export interface IAccountDeletionManager {
  describe(
    input: DescribeAccountDeletionInput,
  ): Promise<AccountDeletionConsequences>;
  deleteAccount(input: DeleteAccountInput): Promise<DeleteAccountOutcome>;
  /** The same read for the Platform Operator: it names each Church deleted whole. */
  describeForOperator(
    input: DescribeAccountDeletionInput,
  ): Promise<OperatorAccountDeletionPreview>;
  /** The same deletion without the password, a sole member's Churches deleted whole (W8). */
  deleteAccountByOperator(
    input: OperatorDeleteAccountInput,
  ): Promise<OperatorDeleteAccountOutcome>;
}

/** What the Platform Operator's command asks of the deletion. */
export type OperatorAccountDeletion = Pick<
  IAccountDeletionManager,
  'describeForOperator' | 'deleteAccountByOperator'
>;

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
  /** Asked first for each Church deleted whole, in the deletion's transaction (W8, Q24). */
  churchDeletionBilling: IChurchDeletionBilling;
  identityGateway: Pick<RedemptionIdentityGateway, 'verifyPassword'>;
  emailSender: Pick<EmailSender, 'send'>;
  deletionLog: AccountDeletionLog;
  /** Removes a Church's logo files after it is deleted whole, and the person's Account photo files. */
  objectStorage: Pick<ObjectStorage, 'list' | 'delete'>;
  config: Pick<AppConfig, 'privacyEmail' | 'defaultLocale'>;
}

/** Who deletes: the person, or the Platform Operator with the Churches it confirmed. */
export type AccountDeletionBy =
  | { by: 'person' }
  | { by: 'operator'; deletedChurchIds: ChurchId[] };

export type AccountDeletionRunInput = AccountDeletionBy & {
  userId: UserId;
  name: string;
  at: Date;
};

export type AccountDeletionAttemptInput = AccountDeletionRunInput & {
  correlationId: string;
};

/** One try of the deletion: done, refused or gone, or to start over. */
export type AccountDeletionAttemptOutcome =
  | { kind: 'deleted'; deletedChurchIds: ChurchId[] }
  | { kind: 'refused'; refusals: NamedAccountDeletionRefusal[] }
  | { kind: 'try-again' }
  | { kind: 'gone' }
  | { kind: 'churches-changed' };

/** A deletion that held, or gave up after its tries. */
export type AccountDeletionRunOutcome = Exclude<
  AccountDeletionAttemptOutcome,
  { kind: 'churches-changed' }
>;

export interface DeleteUnderInput {
  prefix: string;
}

export interface RemoveAccountPhotosInput {
  userId: UserId;
}

export interface RemoveChurchFilesInput {
  userId: UserId;
  deletedChurchIds: ChurchId[];
}

export interface NameRefusalsInput {
  refusals: AccountDeletionRefusal[];
  tx?: TransactionContext;
}

export interface AfterDeletionInput {
  userId: UserId;
  email: string;
  by: AccountDeletionBy['by'];
  deletedChurchIds: ChurchId[];
}
