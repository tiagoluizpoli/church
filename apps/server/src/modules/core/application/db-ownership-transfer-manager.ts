import { addMilliseconds, compareInstants, now } from '@lunalabs/time';
import { z } from 'zod';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type {
  CancelForDepartedReceiverInput,
  CancelOwnershipTransferOutcome,
  CancelOwnershipTransferRequest,
  CancelPendingOwnershipTransferInput,
  DbOwnershipTransferManagerDependencies,
  DescribeOwnershipTransferInput,
  IOwnershipTransferManager,
  MayChangeOwnershipInput,
  OwnershipTransferRecipients,
  OwnershipTransferWait,
  ReadOwnershipTransferWaitInput,
  StartOwnershipTransferOutcome,
  StartOwnershipTransferRequest,
  TellOwnershipTransferCancelledInput,
  TellOwnershipTransferInput,
} from '../domain/contracts/application/ownership-transfer-manager';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  DueOwnershipTransfer,
  OwnershipTransferRepository,
} from '../domain/contracts/infrastructure/ownership-transfer.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import type {
  OwnershipTransfer,
  PersonOwnershipTransfer,
} from '../domain/entities/ownership-transfer';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

const HOUR_MS = 60 * 60 * 1000;
const waitHoursSchema = z.number().int().min(1);

/**
 * The Owner hands the Church to another Church Member (#1544). Every change
 * takes the Church lock first and reads everything again under it, so a start,
 * a cancellation, a completion, an Access Role change and the end of a Church
 * Membership run one at a time in one Church.
 */
export class DbOwnershipTransferManager implements IOwnershipTransferManager {
  private readonly authorityManager: IAuthorityManager;
  private readonly churchAccessRepository: ChurchAccessRepository;
  private readonly ownershipTransferRepository: OwnershipTransferRepository;
  private readonly platformSettingsRepository: PlatformSettingsRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  private readonly defaultWaitHours: number;
  private readonly completionLockWaitMs: number;

  constructor({
    authorityManager,
    churchAccessRepository,
    ownershipTransferRepository,
    platformSettingsRepository,
    unitOfWork,
    notifications,
    config,
  }: DbOwnershipTransferManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.ownershipTransferRepository = ownershipTransferRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.unitOfWork = unitOfWork;
    this.notifications = notifications;
    const { defaultWaitHours, completionLockWaitMs } = config.ownershipTransfer;
    this.defaultWaitHours = defaultWaitHours;
    this.completionLockWaitMs = completionLockWaitMs;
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
          `[OwnershipTransfer] ownership_transfer_wait is not a whole number of hours of at least 1; using ${waitHours}`,
        );
      }
      const requestedAt = now();
      const transfer = await this.ownershipTransferRepository.saveStart({
        churchId,
        requestedById: actorId,
        receiverId: target.userId,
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
      await this.ownershipTransferRepository.saveCompletion({
        transfer,
        receiverIsAdmin,
        completedAt,
        tx,
      });
      await this.tell({ transfer, moment: 'completed', tx });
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
      start:
        callerMayTransfer && !isOwner
          ? {
              canStart: !transfer,
              waitHours: (await this.readWait({})).waitHours,
            }
          : null,
    };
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
    await this.tellCancelled({ transfer, actorId, tx });
  }

  /**
   * Queues each person's notice and the email, in the change's transaction:
   * a change that rolls back queues nothing. The email goes to the Owner who
   * asked, whoever owns the Church now; the receiver is never emailed.
   */
  private async tell({
    transfer,
    moment,
    tx,
  }: TellOwnershipTransferInput): Promise<void> {
    const { id: ownershipTransferId } = transfer;
    const { requester, receiver } = partiesOf(transfer);
    const kind = `ownership_transfer_${moment}` as const;
    const data = { ownershipTransferId };
    await this.notifications.enqueue({
      tx,
      kind,
      to: requester,
      data: { ...data, audience: 'requester' },
    });
    await this.notifications.enqueue({
      tx,
      kind,
      to: receiver,
      data: { ...data, audience: 'receiver' },
    });
    await this.notifications.enqueue({
      tx,
      kind: `${kind}_email`,
      to: requester,
      data,
    });
  }

  /** As `tell`, naming who cancelled it. */
  private async tellCancelled({
    transfer,
    actorId,
    tx,
  }: TellOwnershipTransferCancelledInput): Promise<void> {
    const { id: ownershipTransferId } = transfer;
    const { requester, receiver } = partiesOf(transfer);
    const data = { ownershipTransferId, actorId };
    await this.notifications.enqueue({
      tx,
      kind: 'ownership_transfer_cancelled',
      to: requester,
      data: { ...data, audience: 'requester' },
    });
    await this.notifications.enqueue({
      tx,
      kind: 'ownership_transfer_cancelled',
      to: receiver,
      data: { ...data, audience: 'receiver' },
    });
    await this.notifications.enqueue({
      tx,
      kind: 'ownership_transfer_cancelled_email',
      to: requester,
      data,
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

  /** The operator's wait; a missing or wrong one is the default, never "no wait". */
  private async readWait({
    tx,
  }: ReadOwnershipTransferWaitInput): Promise<OwnershipTransferWait> {
    const stored =
      await this.platformSettingsRepository.findOwnershipTransferWait({ tx });
    const parsed = waitHoursSchema.safeParse(stored);
    if (parsed.success) return { waitHours: parsed.data, isInvalid: false };
    return {
      waitHours: this.defaultWaitHours,
      isInvalid: stored !== undefined,
    };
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
