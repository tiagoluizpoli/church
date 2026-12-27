import { addMilliseconds, compareInstants, now } from '@lunalabs/time';
import { UserId } from '../domain/branded-ids/user-id';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type { IOwnershipTransferBilling } from '../domain/contracts/application/ownership-transfer-billing';
import type {
  CancelForDepartedReceiverInput,
  CancelOwnershipTransferOutcome,
  CancelOwnershipTransferRequest,
  CancelPendingOwnershipTransferInput,
  DbOwnershipTransferManagerDependencies,
  DescribeOwnershipTransferInput,
  FinishOwnershipTransferInput,
  IOwnershipTransferManager,
  MayChangeOwnershipInput,
  OwnershipTransferRecipients,
  ReadOwnershipTransferWaitInput,
  ReassignOwnerInput,
  ReassignOwnerOutcome,
  StartOwnershipTransferOutcome,
  StartOwnershipTransferRequest,
  TellOwnershipTransferInput,
} from '../domain/contracts/application/ownership-transfer-manager';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { OperatorActionRepository } from '../domain/contracts/infrastructure/operator-action.repository';
import type {
  DueOwnershipTransfer,
  OwnershipTransferRepository,
} from '../domain/contracts/infrastructure/ownership-transfer.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import type { ChurchSlug } from '../domain/entities/church';
import type {
  OwnershipTransfer,
  PersonOwnershipTransfer,
} from '../domain/entities/ownership-transfer';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';
import {
  HOUR_MS,
  MAX_WAIT_HOURS,
  parseWaitHours,
} from '../domain/services/settings/wait-hours';
import type { WaitHours } from '../domain/services/settings/wait-hours.types';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * The Owner hands the Church to another Church Member (#1544). Every change
 * takes the Church lock first and reads everything again under it, so a start,
 * a cancellation, a completion, an Access Role change and the end of a Church
 * Membership run one at a time in one Church.
 */
export class DbOwnershipTransferManager implements IOwnershipTransferManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchRepository: ChurchRepository;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly ownershipTransferRepository: OwnershipTransferRepository;
  private readonly platformSettingsRepository: PlatformSettingsRepository;
  private readonly operatorActions: OperatorActionRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  private readonly defaultWaitHours: number;
  private readonly completionLockWaitMs: number;
  private readonly ownershipTransferBilling:
    | IOwnershipTransferBilling
    | undefined;

  constructor({
    authorityManager,
    churchRepository,
    churchAccessRepository,
    ownershipTransferRepository,
    platformSettingsRepository,
    operatorActions,
    unitOfWork,
    notifications,
    config,
    ownershipTransferBilling,
  }: DbOwnershipTransferManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchRepository = churchRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.ownershipTransferRepository = ownershipTransferRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.operatorActions = operatorActions;
    this.unitOfWork = unitOfWork;
    this.notifications = notifications;
    const { defaultWaitHours, completionLockWaitMs } = config.ownershipTransfer;
    this.defaultWaitHours = defaultWaitHours;
    this.completionLockWaitMs = completionLockWaitMs;
    this.ownershipTransferBilling = ownershipTransferBilling;
  }

  start({
    churchId,
    actorId,
    memberId,
    logError,
  }: StartOwnershipTransferRequest): Promise<StartOwnershipTransferOutcome> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const target = await this.churchAccessRepository.findTarget({
        churchId,
        memberId,
        tx,
      });
      if (!target) return { kind: 'not-found' };
      if (!(await this.mayChange({ churchId, actorId, tx }))) {
        return { kind: 'forbidden' };
      }
      if (target.isOwner) return { kind: 'receiver-invalid' };
      const pending = await this.ownershipTransferRepository.findPending({
        churchId,
        tx,
      });
      if (pending) return { kind: 'already-pending' };

      const { waitHours, isInvalid } = await this.readWait({ tx });
      if (isInvalid) {
        // Never the value: it is free-form operator input.
        logError(
          `[OwnershipTransfer] ownership_transfer_wait is not a whole number of hours from 1 to ${MAX_WAIT_HOURS}; using ${waitHours}`,
        );
      }
      const requestedAt = now();
      const transfer = await this.ownershipTransferRepository.saveStart({
        churchId,
        requestedById: actorId,
        receiverId: target.userId,
        actorId,
        requestedAt,
        effectiveAt: addMilliseconds({
          instant: requestedAt,
          milliseconds: waitHours * HOUR_MS,
        }),
        tx,
      });
      await this.tell({ transfer, moment: 'started', tx });
      const { id, effectiveAt } = transfer;
      return { kind: 'applied', id, memberId, effectiveAt };
    });
  }

  cancel({
    churchId,
    actorId,
    memberId,
    transferId,
  }: CancelOwnershipTransferRequest): Promise<CancelOwnershipTransferOutcome> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const receiver = await this.churchAccessRepository.findTarget({
        churchId,
        memberId,
        tx,
      });
      const transfer = await this.ownershipTransferRepository.findById({
        churchId,
        transferId,
        tx,
      });
      if (!transfer || transfer.receiverId !== receiver?.userId) {
        return { kind: 'not-found' };
      }
      // Before the permission: an Owner who waited here while the transfer took
      // effect learns that, not that they may no longer ask.
      if (!transfer.isPending) return { kind: 'not-pending' };
      if (!(await this.mayChange({ churchId, actorId, tx }))) {
        return { kind: 'forbidden' };
      }
      const reason = 'by_owner';
      await this.cancelPending({ transfer, actorId, reason, tx });
      return { kind: 'applied' };
    });
  }

  complete({ id, churchId }: DueOwnershipTransfer): Promise<void> {
    return this.unitOfWork.run(async (tx) => {
      // A Church whose lock is held for long fails here instead of holding up
      // every other Church's transfer.
      await this.churchAccessRepository.lockChurch({
        churchId,
        maxWaitMs: this.completionLockWaitMs,
        tx,
      });
      const transfer = await this.ownershipTransferRepository.findById({
        churchId,
        transferId: id,
        tx,
      });
      if (!transfer?.isPending) return;
      const completedAt = now();
      const { effectiveAt } = transfer;
      if (compareInstants({ left: effectiveAt, right: completedAt }) > 0) {
        return;
      }

      const { requesterIsOwner, receiverIsMember, receiverIsAdmin } =
        await this.ownershipTransferRepository.findParties({ transfer, tx });
      if (!requesterIsOwner) {
        return this.cancelPending({ transfer, reason: 'owner_changed', tx });
      }
      if (!receiverIsMember) {
        return this.cancelPending({ transfer, reason: 'receiver_left', tx });
      }
      await this.finish({
        transfer,
        receiverIsAdmin,
        actorId: transfer.requestedById,
        completedAt,
        tx,
      });
    });
  }

  async reassign({
    church,
    email,
    operatorId,
    reason,
    confirm,
  }: ReassignOwnerInput): Promise<ReassignOwnerOutcome> {
    const { id: churchId, name: churchName } =
      await this.churchRepository.getBySlug({ slug: church as ChurchSlug });
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const { owner, receiver } =
        await this.ownershipTransferRepository.findReassignmentPeople({
          churchId,
          email,
          tx,
        });
      if (!receiver) return { kind: 'not-a-member' };
      if (receiver.isOwner) return { kind: 'already-owner' };
      if (!owner) return { kind: 'no-owner' };
      const pending = await this.ownershipTransferRepository.findPending({
        churchId,
        tx,
      });
      const plan = {
        churchName,
        ownerNow: owner,
        ownerAfter: receiver,
        cancelsPending: pending !== undefined,
      };
      if (!confirm) return { kind: 'planned', plan };

      // First: a Church has at most one pending transfer, and this makes one.
      if (pending) {
        await this.cancelPending({
          transfer: pending,
          reason: 'owner_changed',
          tx,
        });
      }
      const at = now();
      const actorId = UserId.from(operatorId);
      const transfer = await this.ownershipTransferRepository.saveStart({
        churchId,
        requestedById: owner.userId,
        receiverId: receiver.userId,
        actorId,
        requestedAt: at,
        effectiveAt: at,
        tx,
      });
      await this.finish({
        transfer,
        receiverIsAdmin: receiver.isAdmin,
        actorId,
        completedAt: at,
        tx,
      });
      // The transfer names both people until they delete their accounts; the log never does.
      await this.operatorActions.record({
        at,
        operatorId,
        church: { id: churchId, name: churchName },
        kind: 'owner_reassigned',
        reason,
        before: pending ? { cancelledOwnershipTransferId: pending.id } : {},
        after: { ownershipTransferId: transfer.id },
        tx,
      });
      return { kind: 'done', plan };
    });
  }

  async cancelForDepartedReceiver({
    churchId,
    userId,
    tx,
  }: CancelForDepartedReceiverInput): Promise<void> {
    const transfer = await this.ownershipTransferRepository.findPending({
      churchId,
      tx,
    });
    if (transfer?.receiverId !== userId) return;
    await this.cancelPending({ transfer, reason: 'receiver_left', tx });
  }

  async describe({
    churchId,
    userId,
    isOwner,
    callerMayTransfer,
  }: DescribeOwnershipTransferInput): Promise<PersonOwnershipTransfer> {
    const transfer = await this.ownershipTransferRepository.findPending({
      churchId,
    });
    const concerns = isOwner || transfer?.receiverId === userId;
    const receiver =
      transfer && concerns
        ? await this.ownershipTransferRepository.findReceiver(transfer)
        : undefined;
    const canBeGiven = callerMayTransfer && !isOwner;
    const wait = canBeGiven ? await this.readWait({}) : undefined;
    return {
      pending:
        transfer && receiver
          ? {
              id: transfer.id,
              receiver,
              effectiveAt: transfer.effectiveAt,
              canCancel: callerMayTransfer,
            }
          : null,
      start: wait ? { canStart: !transfer, waitHours: wait.waitHours } : null,
    };
  }

  /** The one way a transfer takes effect, under the Church lock: both people told, and Billing. */
  private async finish({
    transfer,
    receiverIsAdmin,
    actorId,
    completedAt,
    tx,
  }: FinishOwnershipTransferInput): Promise<void> {
    await this.ownershipTransferRepository.saveCompletion({
      transfer,
      receiverIsAdmin,
      actorId,
      completedAt,
      tx,
    });
    await this.tell({ transfer, moment: 'completed', tx });
    const { churchId, receiverId } = transfer;
    await this.ownershipTransferBilling?.afterOwnershipTransferred({
      churchId,
      ownerId: receiverId,
      tx,
    });
  }

  /** The one way a transfer is cancelled, under the Church lock, and both people told. */
  private async cancelPending({
    transfer,
    actorId = transfer.requestedById,
    reason,
    tx,
  }: CancelPendingOwnershipTransferInput): Promise<void> {
    await this.ownershipTransferRepository.saveCancellation({
      transfer,
      actorId,
      reason,
      cancelledAt: now(),
      tx,
    });
    await this.tell({ transfer, moment: 'cancelled', actorId, tx });
  }

  /**
   * Queues each person's notice and the email, in the change's transaction:
   * a change that rolls back queues nothing. The email goes to the Owner who
   * asked, whoever owns the Church now; the receiver is never emailed.
   * Only a cancellation stores `actorId`, who cancelled it.
   */
  private async tell({
    transfer,
    moment,
    actorId,
    tx,
  }: TellOwnershipTransferInput): Promise<void> {
    const { id: ownershipTransferId } = transfer;
    const { requester, receiver } = partiesOf(transfer);
    const kind = `ownership_transfer_${moment}` as const;
    const data = { ownershipTransferId, actorId };
    // Who each one names, so an account deletion can clean it (spec #1545).
    const named = {
      requester: transfer.requestedById,
      receiver: transfer.receiverId,
      ...(moment === 'cancelled' && { actor: actorId }),
    };
    await this.notifications.enqueue({
      tx,
      kind,
      to: requester,
      data: { ...data, audience: 'requester' },
      named,
    });
    await this.notifications.enqueue({
      tx,
      kind,
      to: receiver,
      data: { ...data, audience: 'receiver' },
      named,
    });
    await this.notifications.enqueue({
      tx,
      kind: `${kind}_email`,
      to: requester,
      data,
      named,
    });
  }

  private async mayChange({
    churchId,
    actorId,
    tx,
  }: MayChangeOwnershipInput): Promise<boolean> {
    const decision = await this.authorityManager.decidePermission({
      churchId,
      userId: actorId,
      question: { permission: 'core:ownership.change', record: { churchId } },
      tx,
    });
    return decision.allowed;
  }

  private async readWait({
    tx,
  }: ReadOwnershipTransferWaitInput): Promise<WaitHours> {
    const stored =
      await this.platformSettingsRepository.findOwnershipTransferWait({ tx });
    return parseWaitHours({ stored, defaultHours: this.defaultWaitHours });
  }
}

/** The Owner who asked and the receiver, each as a recipient in the transfer's Church. */
function partiesOf({
  churchId,
  requestedById,
  receiverId,
}: OwnershipTransfer): OwnershipTransferRecipients {
  return {
    requester: [{ userId: requestedById, churchId }],
    receiver: [{ userId: receiverId, churchId }],
  };
}
