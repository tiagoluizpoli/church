import type { Instant } from '@lunalabs/time';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface FindPlatformSettingInput {
  /** Omitted for a read outside any change. */
  tx?: TransactionContext;
}

export interface SaveBillingBackOnInput {
  at: Instant;
}

/** Both raw retention values, each undefined when unset (#1555). */
export interface StoredRetentionSettings {
  months: unknown;
  paused: unknown;
}

/** Both raw Service Invoice values, each undefined when unset (#1553). */
export interface StoredInvoiceSettings {
  /** `billing_invoices_from`. */
  opensOn: unknown;
  /** `billing_invoice_tax_values`. */
  taxValues: unknown;
}

/**
 * Settings in `runtime_configuration`, never cached. The Platform Operator edits
 * them, but `billing_switch`: the server writes it as it starts (#1912).
 */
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
  /** The raw `billing_switch` value, in the same way (#1912). */
  findBillingSwitch(input: FindPlatformSettingInput): Promise<unknown>;
  /** Billing is off. */
  saveBillingOff(): Promise<void>;
  /** Billing is on since `at`, only when it was recorded off: else nothing changes. */
  saveBillingBackOn(input: SaveBillingBackOnInput): Promise<void>;
  /** The raw `module_retention_months` value, in the same way (#1555). */
  findModuleRetentionMonths(input: FindPlatformSettingInput): Promise<unknown>;
  /**
   * `module_retention_months` and `module_retention_paused` in one statement:
   * values the operator committed together, never one from before a change.
   */
  findModuleRetentionSettings(
    input: FindPlatformSettingInput,
  ): Promise<StoredRetentionSettings>;
  /**
   * `billing_invoices_from` and `billing_invoice_tax_values` in one statement,
   * in the same way (#1553).
   */
  findInvoiceSettings(
    input: FindPlatformSettingInput,
  ): Promise<StoredInvoiceSettings>;
}
