import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindOwnershipTransferWaitInput {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** Settings the Platform Operator edits in `runtime_configuration`; never cached. */
export interface PlatformSettingsRepository {
  /**
   * The raw `ownership_transfer_wait` value, or undefined when unset.
   * Untrusted: the caller validates it.
   */
  findOwnershipTransferWait(
    input: FindOwnershipTransferWaitInput,
  ): Promise<unknown>;
}
