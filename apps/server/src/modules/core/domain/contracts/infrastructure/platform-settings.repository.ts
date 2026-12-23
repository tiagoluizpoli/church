import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindPlatformSettingInput {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** Settings the Platform Operator edits in `runtime_configuration`; never cached. */
export interface PlatformSettingsRepository {
  /**
   * The raw `ownership_transfer_wait` value, or undefined when unset.
   * Untrusted: the caller validates it.
   */
  findOwnershipTransferWait(input: FindPlatformSettingInput): Promise<unknown>;
  /** The raw `module_turn_off_max_wait` value, in the same way. */
  findModuleTurnOffMaxWait(input: FindPlatformSettingInput): Promise<unknown>;
  /** The raw `billing_grace_period_days` value, in the same way (#1552). */
  findBillingGracePeriodDays(input: FindPlatformSettingInput): Promise<unknown>;
  /** The raw `module_retention_months` value, in the same way (#1555). */
  findModuleRetentionMonths(input: FindPlatformSettingInput): Promise<unknown>;
  /** The raw `module_retention_paused` value, in the same way (#1555). */
  findModuleRetentionPaused(input: FindPlatformSettingInput): Promise<unknown>;
}
