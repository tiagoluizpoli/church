import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindPlatformSettingInput {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

/** Both raw retention values, each undefined when unset (#1555). */
export interface StoredRetentionSettings {
  months: unknown;
  paused: unknown;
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
  /**
   * `module_retention_months` and `module_retention_paused` in one statement:
   * values the operator committed together, never one from before a change.
   */
  findModuleRetentionSettings(
    input: FindPlatformSettingInput,
  ): Promise<StoredRetentionSettings>;
}
