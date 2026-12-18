import { addMilliseconds, compareInstants, now } from '@lunalabs/time';
import { z } from 'zod';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type {
  CancelForDepartedReceiverInput,
  CancelOwnershipTransferOutcome,
  CancelOwnershipTransferRequest,
  CancelPendingOwnershipTransferInput,
  DbOwnershipTransferManagerDependencies,
  DescribeOwnershipTransferInput,
  IOwnershipTransferManager,
  MayChangeOwnershipInput,
  ReadOwnershipTransferWaitInput,
  StartOwnershipTransferOutcome,
  StartOwnershipTransferRequest,
} from '../domain/contracts/application/ownership-transfer-manager';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type {
  DueOwnershipTransfer,
  OwnershipTransferRepository,
} from '../domain/contracts/infrastructure/ownership-transfer.repository';
import type { PlatformSettingsRepository } from '../domain/contracts/infrastructure/platform-settings.repository';
import type { PersonOwnershipTransfer } from '../domain/entities/ownership-transfer';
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
  private readonly defaultWaitHours: number;

  constructor({
    authorityManager,
    churchAccessRepository,
    ownershipTransferRepository,
    platformSettingsRepository,
    unitOfWork,
    config,
  }: DbOwnershipTransferManagerDependencies) {
    this.authorityManager = authorityManager;
    this.churchAccessRepository = churchAccessRepository;
    this.ownershipTransferRepository = ownershipTransferRepository;
    this.platformSettingsRepository = platformSettingsRepository;
    this.unitOfWork = unitOfWork;
    this.defaultWaitHours = config.ownershipTransfer.defaultWaitHours;
  }

  start({
    churchId,
    actorId,
    memberId,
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

      const waitHours = await this.readWaitHours({ tx });
      const requestedAt = now();
      const { id, effectiveAt } =
        await this.ownershipTransferRepository.saveStart({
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
      await this.cancelPending({ transfer, reason: 'by_owner', tx });
      return { kind: 'applied' };
    });
  }

  complete({ id, churchId }: DueOwnershipTransfer): Promise<void> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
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
          ? { canStart: !transfer, waitHours: await this.readWaitHours({}) }
          : null,
    };
  }

  /** The one way a transfer is cancelled, under the Church lock. */
  private cancelPending({
    transfer,
    reason,
    tx,
  }: CancelPendingOwnershipTransferInput): Promise<void> {
    return this.ownershipTransferRepository.saveCancellation({
      transfer,
      reason,
      cancelledAt: now(),
      tx,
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
  private async readWaitHours({
    tx,
  }: ReadOwnershipTransferWaitInput): Promise<number> {
    const stored =
      await this.platformSettingsRepository.findOwnershipTransferWait({ tx });
    if (stored === undefined) return this.defaultWaitHours;
    const parsed = waitHoursSchema.safeParse(stored);
    if (parsed.success) return parsed.data;
    // Never echo the value: it is free-form operator input.
    console.error(
      `[OwnershipTransfer] ownership_transfer_wait is not a whole number of hours of at least 1; using ${this.defaultWaitHours}`,
    );
    return this.defaultWaitHours;
  }
}
