import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  OwnershipTransfer,
  OwnershipTransferCancelReason,
  PersonOwnershipTransfer,
} from '../../entities/ownership-transfer';
import type { CoreNotificationRequestSchemas } from '../../notification-kinds';
import type { IAuthorityManager } from './authority-manager';
import type {
  ChurchRecipient,
  IChurchNotifications,
} from './church-notifications';
import type { IOwnershipTransferBilling } from './ownership-transfer-billing';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { OperatorActionRepository } from '@/modules/core/domain/contracts/infrastructure/operator-action.repository';
import type {
  DueOwnershipTransfer,
  OwnershipTransferRepository,
  ReassignmentPerson,
} from '@/modules/core/domain/contracts/infrastructure/ownership-transfer.repository';
import type { PlatformSettingsRepository } from '@/modules/core/domain/contracts/infrastructure/platform-settings.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

interface OwnershipTransferRequest {
  /** Both from the authenticated Active Church context, never the payload. */
  churchId: ChurchId;
  actorId: UserId;
  /** Church Membership id of the receiver. */
  memberId: string;
}

export interface StartOwnershipTransferRequest
  extends OwnershipTransferRequest {
  /** The server's logger, told of a wait the operator set wrong. */
  logError: (message: string) => void;
}

export interface CancelOwnershipTransferRequest
  extends OwnershipTransferRequest {
  transferId: string;
}

export type StartOwnershipTransferOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'receiver-invalid' }
  | { kind: 'already-pending' }
  | { kind: 'applied'; id: string; memberId: string; effectiveAt: Instant };

export type CancelOwnershipTransferOutcome =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'not-pending' }
  | { kind: 'applied' };

export interface CancelForDepartedReceiverInput {
  churchId: ChurchId;
  /** Whose Church Membership ends. */
  userId: UserId;
  /** The caller's transaction, which already holds the Church lock. */
  tx: TransactionContext;
}

export interface DescribeOwnershipTransferInput {
  churchId: ChurchId;
  /** The person whose page it is. */
  userId: UserId;
  isOwner: boolean;
  /** The caller holds `core:ownership.change`. */
  callerMayTransfer: boolean;
}

export interface MayChangeOwnershipInput {
  churchId: ChurchId;
  actorId: UserId;
  tx: TransactionContext;
}

export interface ReadOwnershipTransferWaitInput {
  tx?: TransactionContext;
}

export interface CancelPendingOwnershipTransferInput {
  transfer: OwnershipTransfer;
  /** Who cancels it; whoever asked for it when nobody does, as for the job. */
  actorId?: UserId;
  reason: OwnershipTransferCancelReason;
  tx: TransactionContext;
}

export interface FinishOwnershipTransferInput {
  transfer: OwnershipTransfer;
  receiverIsAdmin: boolean;
  /** Who asked: the Owner, or the Platform Operator. */
  actorId: UserId;
  completedAt: Instant;
  tx: TransactionContext;
}

export interface ReassignOwnerInput {
  /** The Church's slug. */
  church: string;
  /** The new Owner's address; they must be a Church Member. */
  email: string;
  /** The Platform Operator's User. */
  operatorId: string;
  /** Already checked by the operator script. */
  reason: string;
  /** Without it nothing is written. */
  confirm: boolean;
}

export interface ReassignOwnerPlan {
  churchName: string;
  ownerNow: ReassignmentPerson;
  ownerAfter: ReassignmentPerson;
  /** A pending Ownership Transfer is cancelled with it. */
  cancelsPending: boolean;
}

export type ReassignOwnerOutcome =
  | { kind: 'not-a-member' }
  | { kind: 'already-owner' }
  | { kind: 'no-owner' }
  | { kind: 'planned'; plan: ReassignOwnerPlan }
  | { kind: 'done'; plan: ReassignOwnerPlan };

/** `operator reassign-owner`'s side of the manager. */
export type IOwnerReassigner = Pick<IOwnershipTransferManager, 'reassign'>;

export interface IOwnershipTransferManager {
  start(
    input: StartOwnershipTransferRequest,
  ): Promise<StartOwnershipTransferOutcome>;
  cancel(
    input: CancelOwnershipTransferRequest,
  ): Promise<CancelOwnershipTransferOutcome>;
  /**
   * Completes one due transfer in its own transaction, or cancels it when the
   * person who asked is no longer the Owner or the receiver left. Does nothing
   * for one no longer pending or not yet due.
   */
  complete(input: DueOwnershipTransfer): Promise<void>;
  /**
   * The Platform Operator gives a Church whose Owner is gone for good a new one
   * (#2015): a transfer in the Owner's name that takes effect at once, with its
   * Operator Action. A pending one is cancelled first. Throws for an unknown Church.
   */
  reassign(input: ReassignOwnerInput): Promise<ReassignOwnerOutcome>;
  /**
   * Cancels the Church's pending transfer if this person would receive it.
   * Whoever ends a Church Membership calls it in that same transaction, under
   * the Church lock they already hold.
   */
  cancelForDepartedReceiver(
    input: CancelForDepartedReceiverInput,
  ): Promise<void>;
  /** What a person's page says of an Ownership Transfer. */
  describe(
    input: DescribeOwnershipTransferInput,
  ): Promise<PersonOwnershipTransfer>;
}

export interface DbOwnershipTransferManagerDependencies {
  authorityManager: IAuthorityManager;
  churchRepository: ChurchRepository;
  churchAccessRepository: ChurchAccessRepository;
  ownershipTransferRepository: OwnershipTransferRepository;
  platformSettingsRepository: PlatformSettingsRepository;
  operatorActions: OperatorActionRepository;
  unitOfWork: UnitOfWork;
  /** Queues the notices and the Owner's email in the change's own transaction. */
  notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  config: Pick<AppConfig, 'ownershipTransfer'>;
  /** Billing's side of a completed transfer; absent with no payment provider. */
  ownershipTransferBilling?: IOwnershipTransferBilling;
}

interface TellOwnershipTransferChangeInput {
  transfer: OwnershipTransfer;
  tx: TransactionContext;
}

interface TellOwnershipTransferProgressInput
  extends TellOwnershipTransferChangeInput {
  moment: 'started' | 'completed';
  actorId?: undefined;
}

interface TellOwnershipTransferCancelledInput
  extends TellOwnershipTransferChangeInput {
  moment: 'cancelled';
  /** The Owner who cancelled it, or who asked for it when the job did. */
  actorId: UserId;
}

/** One moment of a transfer both people are told of. */
export type TellOwnershipTransferInput =
  | TellOwnershipTransferProgressInput
  | TellOwnershipTransferCancelledInput;

/** The two people of a transfer, each as a recipient in its Church. */
export interface OwnershipTransferRecipients {
  requester: ChurchRecipient[];
  receiver: ChurchRecipient[];
}
