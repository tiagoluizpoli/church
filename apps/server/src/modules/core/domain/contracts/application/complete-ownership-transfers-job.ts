import type { AppConfig } from '@church/app-config';
import type { IOwnershipTransferManager } from './ownership-transfer-manager';
import type { OwnershipTransferRepository } from '@/modules/core/domain/contracts/infrastructure/ownership-transfer.repository';

/** The one change the job makes. */
export type CompletesOwnershipTransfers = Pick<
  IOwnershipTransferManager,
  'complete'
>;

export interface CompleteOwnershipTransfersJobDependencies {
  ownershipTransferRepository: OwnershipTransferRepository;
  ownershipTransferManager: CompletesOwnershipTransfers;
  policy: AppConfig['ownershipTransfer'];
}
