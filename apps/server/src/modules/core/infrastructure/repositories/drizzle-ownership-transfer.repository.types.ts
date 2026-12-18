import type { OwnershipTransferDetails, ownershipTransfer } from '@church/db';
import type { UserId } from '../../domain/branded-ids/user-id';
import type { OwnershipTransfer } from '../../domain/entities/ownership-transfer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleOwnershipTransferRepositoryInput {
  db: AnyDrizzleDb;
}

export type OwnershipTransferRow = typeof ownershipTransfer.$inferSelect;

export interface WriteOwnershipTransferAuditInput {
  db: AnyDrizzleDb;
  transfer: OwnershipTransfer;
  actorId: UserId;
  action:
    | 'ownership_transfer_started'
    | 'ownership_transfer_completed'
    | 'ownership_transfer_cancelled';
  at: Date;
  /** Facts of this step beside the transfer's own. */
  facts?: Pick<OwnershipTransferDetails, 'cancelReason' | 'receiverLostAdmin'>;
}
